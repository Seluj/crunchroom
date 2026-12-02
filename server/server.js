// CrunchRoom — réservation de salles de l'UTBM Innovation Crunch Lab
// Serveur HTTP sans dépendance : Node.js >= 22.13 (node:http + node:sqlite).

import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Configuration (variables d'environnement)
// ---------------------------------------------------------------------------
const env = process.env;
const CONFIG = {
  port: Number(env.PORT || 8080),
  host: env.HOST || '0.0.0.0',
  dataDir: path.resolve(env.DATA_DIR || path.join(__dirname, '..', 'data')),
  publicDir: path.resolve(env.PUBLIC_DIR || path.join(__dirname, '..', 'public')),
  serveStatic: env.SERVE_STATIC !== 'false',
  adminPassword: env.ADMIN_PASSWORD || '',
  sessionSecret: env.SESSION_SECRET || '',
  sessionHours: Number(env.SESSION_HOURS || 12),
  timezone: env.TIMEZONE || 'Europe/Paris',
  advanceMonths: Number(env.PUBLIC_ADVANCE_MONTHS || 1),
  maxDurationMin: Number(env.PUBLIC_MAX_DURATION_MIN || 480),
  openTime: env.OPEN_TIME || '08:00',
  closeTime: env.CLOSE_TIME || '20:00',
  maxUpcomingPerEmail: Number(env.PUBLIC_MAX_UPCOMING_PER_EMAIL || 5),
  trustProxy: env.TRUST_PROXY === 'true' || env.TRUST_PROXY === '1',
  baseUrl: (env.BASE_URL || '').replace(/\/+$/, ''),
};

if (!CONFIG.adminPassword) {
  CONFIG.adminPassword = crypto.randomBytes(9).toString('base64url');
  console.warn(`[crunchroom] ADMIN_PASSWORD non défini. Mot de passe temporaire : ${CONFIG.adminPassword}`);
}
if (!CONFIG.sessionSecret) {
  CONFIG.sessionSecret = crypto.randomBytes(32).toString('hex');
  console.warn('[crunchroom] SESSION_SECRET non défini : les sessions admin seront perdues au redémarrage.');
}

const toMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
};
const OPEN_MIN = toMinutes(CONFIG.openTime) ?? 480;
const CLOSE_MIN = toMinutes(CONFIG.closeTime) ?? 1200;

// ---------------------------------------------------------------------------
// Base de données
// ---------------------------------------------------------------------------
fs.mkdirSync(CONFIG.dataDir, { recursive: true });
const db = new DatabaseSync(path.join(CONFIG.dataDir, 'crunchroom.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS rooms (
    id          INTEGER PRIMARY KEY,
    slug        TEXT UNIQUE NOT NULL,
    name        TEXT NOT NULL,
    capacity    INTEGER NOT NULL DEFAULT 1,
    description TEXT NOT NULL DEFAULT '',
    equipment   TEXT NOT NULL DEFAULT '',
    color       TEXT NOT NULL DEFAULT '#2f5aae',
    admin_only  INTEGER NOT NULL DEFAULT 0,
    active      INTEGER NOT NULL DEFAULT 1,
    position    INTEGER NOT NULL DEFAULT 0,
    created_at  INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id             INTEGER PRIMARY KEY,
    room_id        INTEGER NOT NULL REFERENCES rooms(id),
    start_at       INTEGER NOT NULL,
    end_at         INTEGER NOT NULL,
    name           TEXT NOT NULL,
    company        TEXT NOT NULL DEFAULT '',
    email          TEXT NOT NULL DEFAULT '',
    title          TEXT NOT NULL DEFAULT '',
    is_admin       INTEGER NOT NULL DEFAULT 0,
    status         TEXT NOT NULL DEFAULT 'confirmed',
    token_hash     TEXT,
    cancelled_at   INTEGER,
    cancelled_by   TEXT,
    cancel_reason  TEXT,
    created_at     INTEGER NOT NULL,
    ip             TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_bookings_room_time ON bookings(room_id, start_at, end_at);
  CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status, end_at);
  CREATE INDEX IF NOT EXISTS idx_bookings_token ON bookings(token_hash);
`);

if (db.prepare('SELECT COUNT(*) AS n FROM rooms').get().n === 0) {
  const ins = db.prepare(`INSERT INTO rooms (slug, name, capacity, description, color, admin_only, position, created_at)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const now = Date.now();
  ins.run('salle-de-reunion', 'Salle de réunion', 12, 'Salle de réunion équipée.', '#2f5aae', 0, 1, now);
  ins.run('salle-ideation', "Salle d'idéation", 15, "Espace de créativité et d'idéation.", '#9463ae', 0, 2, now);
  ins.run('grande-salle', 'Grande salle', 100, "Salle polyvalente. Réservation uniquement par l'administration.", '#d40e41', 1, 3, now);
  ins.run('phone-box', 'Phone Box', 4, 'Cabine pour appels et visios.', '#f39200', 0, 4, now);
  console.log('[crunchroom] Salles initiales créées.');
}

const q = {
  roomsActive: db.prepare('SELECT * FROM rooms WHERE active = 1 ORDER BY position, name'),
  roomsAll: db.prepare('SELECT * FROM rooms ORDER BY active DESC, position, name'),
  roomById: db.prepare('SELECT * FROM rooms WHERE id = ?'),
  roomBySlug: db.prepare('SELECT * FROM rooms WHERE slug = ?'),
  overlaps: db.prepare(`SELECT * FROM bookings WHERE room_id = ? AND status = 'confirmed'
                        AND start_at < ? AND end_at > ? AND id != ? ORDER BY start_at`),
  bookingsRange: db.prepare(`SELECT * FROM bookings WHERE status = 'confirmed' AND start_at < ? AND end_at > ?
                             ORDER BY start_at`),
  bookingById: db.prepare('SELECT * FROM bookings WHERE id = ?'),
  bookingByToken: db.prepare('SELECT * FROM bookings WHERE token_hash = ?'),
  upcomingByEmail: db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE status = 'confirmed' AND is_admin = 0
                               AND lower(email) = lower(?) AND end_at > ?`),
  insertBooking: db.prepare(`INSERT INTO bookings (room_id, start_at, end_at, name, company, email, title, is_admin,
                             status, token_hash, created_at, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`),
  cancelBooking: db.prepare(`UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancelled_by = ?, cancel_reason = ?
                             WHERE id = ? AND status = 'confirmed'`),
  bookingCountForRoom: db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE room_id = ?'),
};

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------
class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

const tzFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: CONFIG.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function localParts(ms) {
  const p = Object.fromEntries(tzFormatter.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

function addMonths(ms, months) {
  const d = new Date(ms);
  d.setMonth(d.getMonth() + months);
  return d.getTime();
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function slugify(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'salle';
}

function publicRoom(r) {
  return {
    id: r.id, slug: r.slug, name: r.name, capacity: r.capacity, description: r.description,
    equipment: r.equipment, color: r.color, admin_only: !!r.admin_only, active: !!r.active, position: r.position,
  };
}

function publicBooking(b, admin) {
  const out = {
    id: b.id, room_id: b.room_id, start_at: b.start_at, end_at: b.end_at,
    name: b.name, company: b.company, title: b.title, is_admin: !!b.is_admin,
  };
  if (admin) {
    Object.assign(out, {
      email: b.email, status: b.status, created_at: b.created_at, cancelled_at: b.cancelled_at,
      cancelled_by: b.cancelled_by, cancel_reason: b.cancel_reason,
    });
  }
  return out;
}

const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

// --- Sessions administrateur (jeton signé HMAC dans un cookie HttpOnly) -----
function sign(payload) {
  return crypto.createHmac('sha256', CONFIG.sessionSecret).update(payload).digest('base64url');
}
function makeSession() {
  const exp = Date.now() + CONFIG.sessionHours * 3600_000;
  const payload = `admin.${exp}`;
  return `${payload}.${sign(payload)}`;
}
function verifySession(token) {
  if (!token) return false;
  const i = token.lastIndexOf('.');
  if (i < 0) return false;
  const payload = token.slice(0, i);
  const sig = token.slice(i + 1);
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  const exp = Number(payload.split('.')[1]);
  return Number.isFinite(exp) && exp > Date.now();
}
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const isAdmin = (req) => verifySession(parseCookies(req).cr_admin);
function requireAdmin(req) {
  if (!isAdmin(req)) throw new HttpError(401, 'Authentification administrateur requise.');
}
function passwordMatches(input) {
  const a = crypto.createHash('sha256').update(String(input || '')).digest();
  const b = crypto.createHash('sha256').update(CONFIG.adminPassword).digest();
  return crypto.timingSafeEqual(a, b);
}

// --- Limitation de débit simple, en mémoire --------------------------------
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter((t) => t > now - windowMs);
  if (arr.length >= max) throw new HttpError(429, 'Trop de tentatives, réessayez plus tard.');
  arr.push(now);
  buckets.set(key, arr);
}
setInterval(() => {
  const limit = Date.now() - 3600_000;
  for (const [k, arr] of buckets) if (!arr.some((t) => t > limit)) buckets.delete(k);
}, 600_000).unref();

function clientIp(req) {
  if (CONFIG.trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    if (xff) return String(xff).split(',')[0].trim();
    if (req.headers['x-real-ip']) return String(req.headers['x-real-ip']);
  }
  return req.socket.remoteAddress || '';
}

// ---------------------------------------------------------------------------
// Logique métier
// ---------------------------------------------------------------------------
function validateBookingInput(body, { admin }) {
  const room = q.roomById.get(Number(body.room_id));
  if (!room || !room.active) throw new HttpError(400, 'Salle introuvable.');
  const start = Number(body.start_at);
  const end = Number(body.end_at);
  if (!Number.isInteger(start) || !Number.isInteger(end)) throw new HttpError(400, 'Horaires invalides.');
  if (end <= start) throw new HttpError(400, "L'heure de fin doit être après l'heure de début.");

  const name = str(body.name, 80);
  const company = str(body.company, 80);
  const email = str(body.email, 120);
  const title = str(body.title, 120);
  if (!name) throw new HttpError(400, 'Le nom est obligatoire.');
  if (email && !EMAIL_RE.test(email)) throw new HttpError(400, 'Adresse e-mail invalide.');

  if (!admin) {
    if (!email) throw new HttpError(400, "L'adresse e-mail de contact est obligatoire.");
    if (room.admin_only) throw new HttpError(403, "Cette salle n'est réservable que par l'administration.");
    const now = Date.now();
    if (start < now - 15 * 60_000) throw new HttpError(400, 'Impossible de réserver dans le passé.');
    const limit = addMonths(now, CONFIG.advanceMonths);
    if (end > limit) {
      throw new HttpError(400, `Les réservations sont limitées à ${CONFIG.advanceMonths} mois à l'avance.`);
    }
    const duration = (end - start) / 60_000;
    if (duration > CONFIG.maxDurationMin) {
      throw new HttpError(400, `Durée maximale : ${formatDuration(CONFIG.maxDurationMin)}.`);
    }
    const s = localParts(start);
    if (s.minutes < OPEN_MIN || s.minutes + duration > CLOSE_MIN) {
      throw new HttpError(400, `Les réservations sont possibles de ${CONFIG.openTime} à ${CONFIG.closeTime}.`);
    }
    if (CONFIG.maxUpcomingPerEmail > 0 &&
        q.upcomingByEmail.get(email, now).n >= CONFIG.maxUpcomingPerEmail) {
      throw new HttpError(400, `Vous avez déjà ${CONFIG.maxUpcomingPerEmail} réservations à venir avec cette adresse.`);
    }
  }
  return { room, start, end, name, company, email, title: admin ? title : '' };
}

function formatDuration(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`;
}

function createBooking(input, { admin, force, ip }) {
  const conflicts = q.overlaps.all(input.room.id, input.end, input.start, -1);
  if (conflicts.length && !(admin && force)) {
    throw new HttpError(409, 'Ce créneau est déjà réservé.', {
      conflicts: conflicts.map((b) => publicBooking(b, admin)),
    });
  }
  const now = Date.now();
  const token = admin ? null : crypto.randomBytes(24).toString('base64url');
  db.exec('BEGIN IMMEDIATE');
  try {
    const cancelled = [];
    for (const c of conflicts) {
      q.cancelBooking.run(now, 'admin', "Créneau réservé en priorité par l'administration", c.id);
      cancelled.push(publicBooking(q.bookingById.get(c.id), true));
    }
    const r = q.insertBooking.run(input.room.id, input.start, input.end, input.name, input.company, input.email,
      input.title, admin ? 1 : 0, token ? hashToken(token) : null, now, ip || '');
    db.exec('COMMIT');
    const booking = q.bookingById.get(Number(r.lastInsertRowid));
    return { booking: publicBooking(booking, admin), token, cancelled };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Routes API
// ---------------------------------------------------------------------------
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

route('GET', '/api/config', (req) => ({
  timezone: CONFIG.timezone,
  advanceMonths: CONFIG.advanceMonths,
  maxDurationMin: CONFIG.maxDurationMin,
  openTime: CONFIG.openTime,
  closeTime: CONFIG.closeTime,
  maxUpcomingPerEmail: CONFIG.maxUpcomingPerEmail,
  baseUrl: CONFIG.baseUrl,
  isAdmin: isAdmin(req),
  now: Date.now(),
}));

route('GET', '/api/rooms', (req, { query }) => {
  const all = query.get('all') === '1' && isAdmin(req);
  return (all ? q.roomsAll : q.roomsActive).all().map(publicRoom);
});

route('GET', '/api/bookings', (req, { query }) => {
  const admin = isAdmin(req);
  const from = Number(query.get('from'));
  const to = Number(query.get('to'));
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) throw new HttpError(400, 'Période invalide.');
  if (to - from > 100 * 86400_000) throw new HttpError(400, 'Période trop longue (100 jours max).');
  const roomId = query.get('room') ? Number(query.get('room')) : null;
  return q.bookingsRange.all(to, from)
    .filter((b) => roomId === null || b.room_id === roomId)
    .map((b) => publicBooking(b, admin));
});

route('POST', '/api/bookings', (req, { body }) => {
  const ip = clientIp(req);
  if (body.website) throw new HttpError(400, 'Requête refusée.'); // pot de miel anti-robots
  rateLimit(`book:${ip}`, 20, 3600_000);
  const input = validateBookingInput(body, { admin: false });
  return createBooking(input, { admin: false, force: false, ip });
});

route('GET', '/api/bookings/token/:token', (req, { params }) => {
  const b = q.bookingByToken.get(hashToken(params.token));
  if (!b) throw new HttpError(404, 'Réservation introuvable.');
  return { ...publicBooking(b, false), status: b.status, room: publicRoom(q.roomById.get(b.room_id)) };
});

route('POST', '/api/bookings/cancel', (req, { body }) => {
  rateLimit(`cancel:${clientIp(req)}`, 30, 3600_000);
  const b = q.bookingByToken.get(hashToken(String(body.token || '')));
  if (!b) throw new HttpError(404, 'Réservation introuvable.');
  if (b.status !== 'confirmed') throw new HttpError(400, 'Cette réservation est déjà annulée.');
  q.cancelBooking.run(Date.now(), 'user', 'Annulée par la personne ayant réservé', b.id);
  return { ok: true };
});

// --- Administration --------------------------------------------------------
route('POST', '/api/admin/login', (req, { body, res }) => {
  rateLimit(`login:${clientIp(req)}`, 10, 900_000);
  if (!passwordMatches(body.password)) throw new HttpError(401, 'Mot de passe incorrect.');
  const secure = req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted ? '; Secure' : '';
  res.setHeader('Set-Cookie',
    `cr_admin=${encodeURIComponent(makeSession())}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${CONFIG.sessionHours * 3600}${secure}`);
  return { ok: true };
});

route('POST', '/api/admin/logout', (req, { res }) => {
  res.setHeader('Set-Cookie', 'cr_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  return { ok: true };
});

route('GET', '/api/admin/bookings', (req, { query }) => {
  requireAdmin(req);
  const where = [];
  const args = [];
  const status = query.get('status') || 'confirmed';
  if (status !== 'all') { where.push('status = ?'); args.push(status); }
  if (query.get('from')) { where.push('end_at > ?'); args.push(Number(query.get('from'))); }
  if (query.get('to')) { where.push('start_at < ?'); args.push(Number(query.get('to'))); }
  if (query.get('room')) { where.push('room_id = ?'); args.push(Number(query.get('room'))); }
  const search = str(query.get('q'), 80);
  if (search) {
    where.push('(name LIKE ? OR company LIKE ? OR email LIKE ? OR title LIKE ?)');
    const like = `%${search}%`;
    args.push(like, like, like, like);
  }
  const order = query.get('order') === 'desc' ? 'DESC' : 'ASC';
  const sql = `SELECT * FROM bookings ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY start_at ${order} LIMIT 1000`;
  return db.prepare(sql).all(...args).map((b) => publicBooking(b, true));
});

route('POST', '/api/admin/bookings', (req, { body }) => {
  requireAdmin(req);
  const input = validateBookingInput(body, { admin: true });
  return createBooking(input, { admin: true, force: !!body.force, ip: clientIp(req) });
});

route('POST', '/api/admin/bookings/:id/cancel', (req, { params, body }) => {
  requireAdmin(req);
  const b = q.bookingById.get(Number(params.id));
  if (!b) throw new HttpError(404, 'Réservation introuvable.');
  if (b.status !== 'confirmed') throw new HttpError(400, 'Cette réservation est déjà annulée.');
  q.cancelBooking.run(Date.now(), 'admin', str(body.reason, 300) || "Annulée par l'administration", b.id);
  return publicBooking(q.bookingById.get(b.id), true);
});

function roomInput(body, existing) {
  const name = str(body.name, 80) || existing?.name;
  if (!name) throw new HttpError(400, 'Le nom de la salle est obligatoire.');
  const capacity = body.capacity !== undefined ? Number(body.capacity) : existing?.capacity ?? 1;
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 10000) throw new HttpError(400, 'Capacité invalide.');
  const color = body.color !== undefined ? str(body.color, 9) : existing?.color ?? '#2f5aae';
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new HttpError(400, 'Couleur invalide (format #RRGGBB).');
  let slug = body.slug !== undefined ? slugify(str(body.slug, 60) || name) : existing?.slug ?? slugify(name);
  const clash = q.roomBySlug.get(slug);
  if (clash && clash.id !== existing?.id) throw new HttpError(400, `L'identifiant « ${slug} » est déjà utilisé.`);
  return {
    slug, name, capacity, color,
    description: body.description !== undefined ? str(body.description, 1000) : existing?.description ?? '',
    equipment: body.equipment !== undefined ? str(body.equipment, 1000) : existing?.equipment ?? '',
    admin_only: body.admin_only !== undefined ? (body.admin_only ? 1 : 0) : existing?.admin_only ?? 0,
    active: body.active !== undefined ? (body.active ? 1 : 0) : existing?.active ?? 1,
    position: body.position !== undefined ? Number(body.position) || 0 : existing?.position ?? 0,
  };
}

route('POST', '/api/admin/rooms', (req, { body }) => {
  requireAdmin(req);
  const r = roomInput(body);
  if (body.position === undefined) {
    r.position = (db.prepare('SELECT MAX(position) AS p FROM rooms').get().p || 0) + 1;
  }
  const res = db.prepare(`INSERT INTO rooms (slug, name, capacity, description, equipment, color, admin_only, active,
    position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(r.slug, r.name, r.capacity, r.description, r.equipment, r.color, r.admin_only, r.active, r.position, Date.now());
  return publicRoom(q.roomById.get(Number(res.lastInsertRowid)));
});

route('PUT', '/api/admin/rooms/:id', (req, { params, body }) => {
  requireAdmin(req);
  const existing = q.roomById.get(Number(params.id));
  if (!existing) throw new HttpError(404, 'Salle introuvable.');
  const r = roomInput(body, existing);
  db.prepare(`UPDATE rooms SET slug = ?, name = ?, capacity = ?, description = ?, equipment = ?, color = ?,
    admin_only = ?, active = ?, position = ? WHERE id = ?`)
    .run(r.slug, r.name, r.capacity, r.description, r.equipment, r.color, r.admin_only, r.active, r.position, existing.id);
  return publicRoom(q.roomById.get(existing.id));
});

route('DELETE', '/api/admin/rooms/:id', (req, { params }) => {
  requireAdmin(req);
  const existing = q.roomById.get(Number(params.id));
  if (!existing) throw new HttpError(404, 'Salle introuvable.');
  if (q.bookingCountForRoom.get(existing.id).n > 0) {
    // On conserve l'historique : la salle est archivée plutôt que supprimée.
    db.prepare('UPDATE rooms SET active = 0 WHERE id = ?').run(existing.id);
    return { archived: true };
  }
  db.prepare('DELETE FROM rooms WHERE id = ?').run(existing.id);
  return { deleted: true };
});

// ---------------------------------------------------------------------------
// Serveur HTTP
// ---------------------------------------------------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 64 * 1024) { reject(new HttpError(413, 'Requête trop volumineuse.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'JSON invalide.')); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  let file = path.normalize(path.join(CONFIG.publicDir, rel));
  if (!file.startsWith(CONFIG.publicDir)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(CONFIG.publicDir, 'index.html');
  const ext = path.extname(file);
  const stat = fs.statSync(file);
  const lastModified = stat.mtime.toUTCString();
  // Revalidation systématique : les mises à jour sont prises en compte immédiatement (réponse 304 sinon).
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Last-Modified': lastModified };
  const since = Date.parse(req.headers['if-modified-since'] || '');
  if (since && Math.floor(stat.mtimeMs / 1000) * 1000 <= since) { res.writeHead(304, headers); return res.end(); }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  securityHeaders(res);
  const url = new URL(req.url, 'http://localhost');
  // L'API peut être servie sous un sous-chemin (ex. /crunchroom/api/...) derrière nginx.
  const apiIdx = url.pathname.indexOf('/api/');
  if (apiIdx >= 0) {
    const pathname = url.pathname.slice(apiIdx);
    try {
      const match = routes.find((r) => r.method === req.method && r.re.test(pathname));
      if (!match) throw new HttpError(404, 'Route inconnue.');
      if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
        const ct = req.headers['content-type'] || '';
        if (!ct.includes('application/json')) throw new HttpError(415, 'Content-Type application/json attendu.');
      }
      const m = match.re.exec(pathname);
      const params = Object.fromEntries(match.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      const body = ['POST', 'PUT', 'DELETE'].includes(req.method) ? await readBody(req) : {};
      const data = await match.handler(req, { params, query: url.searchParams, body, res });
      sendJson(res, 200, data ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) sendJson(res, e.status, { error: e.message, ...(e.extra || {}) });
      else { console.error(e); sendJson(res, 500, { error: 'Erreur interne du serveur.' }); }
    }
    return;
  }
  if (!CONFIG.serveStatic || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404); return res.end(); }
  serveStatic(req, res, url.pathname);
});

server.listen(CONFIG.port, CONFIG.host, () => {
  console.log(`[crunchroom] Prêt sur http://${CONFIG.host}:${CONFIG.port} (données : ${CONFIG.dataDir})`);
});

const shutdown = () => { server.close(); db.close(); process.exit(0); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
