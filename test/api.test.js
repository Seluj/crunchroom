// Tests d'intégration de l'API : démarre le vrai serveur sur un port libre,
// avec une base SQLite temporaire, et l'interroge en HTTP.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN_PASSWORD = 'test-admin';

let server;
let dataDir;
let base;

const freePort = () => new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.unref();
  srv.on('error', reject);
  srv.listen(0, '127.0.0.1', () => {
    const { port } = srv.address();
    srv.close(() => resolve(port));
  });
});

async function api(method, url, { body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const res = await fetch(base + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

// Demain à HH:00 UTC (le serveur tourne en TIMEZONE=UTC pendant les tests)
function tomorrowAt(hour) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCHours(hour, 0, 0, 0);
  return d.getTime();
}

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crunchroom-test-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      DATA_DIR: dataDir,
      ADMIN_PASSWORD,
      SESSION_SECRET: 'test-secret',
      TIMEZONE: 'UTC',
      OPEN_TIME: '08:00',
      CLOSE_TIME: '20:00',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  server.stdout.on('data', (c) => { logs += c; });
  server.stderr.on('data', (c) => { logs += c; });

  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Le serveur s'est arrêté :\n${logs}`);
    try {
      const res = await fetch(`${base}/api/config`);
      if (res.ok) return;
    } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Le serveur n'a pas démarré à temps :\n${logs}`);
});

after(() => {
  server?.kill('SIGTERM');
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
});

test('GET /api/config renvoie la configuration publique', async () => {
  const { status, data } = await api('GET', '/api/config');
  assert.equal(status, 200);
  assert.equal(data.timezone, 'UTC');
  assert.equal(data.openTime, '08:00');
  assert.equal(data.isAdmin, false);
});

test('les salles par défaut sont créées au premier démarrage', async () => {
  const { status, data } = await api('GET', '/api/rooms');
  assert.equal(status, 200);
  assert.equal(data.length, 4);
  assert.ok(data.some((r) => r.admin_only), 'une salle réservée à l\'administration');
  assert.ok(data.some((r) => !r.admin_only), 'au moins une salle publique');
});

test('le frontend statique est servi', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /<html/i);
});

test('route inconnue → 404 ; POST sans JSON → 415', async () => {
  assert.equal((await api('GET', '/api/nope')).status, 404);
  const res = await fetch(`${base}/api/bookings`, { method: 'POST', body: 'x' });
  assert.equal(res.status, 415);
});

test('réservation publique, conflit, puis annulation par jeton', async () => {
  const rooms = (await api('GET', '/api/rooms')).data;
  const room = rooms.find((r) => !r.admin_only);
  const booking = {
    room_id: room.id, start_at: tomorrowAt(10), end_at: tomorrowAt(11),
    name: 'Ada Lovelace', company: 'UTBM', email: 'ada@example.com',
  };

  const created = await api('POST', '/api/bookings', { body: booking });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  assert.ok(created.data.token, 'un jeton d\'annulation est renvoyé');

  // L'e-mail n'est pas exposé au public
  const list = await api('GET', `/api/bookings?from=${tomorrowAt(0)}&to=${tomorrowAt(23)}`);
  assert.equal(list.status, 200);
  const mine = list.data.find((b) => b.id === created.data.booking.id);
  assert.ok(mine);
  assert.equal(mine.email, undefined);

  // Créneau déjà pris
  const conflict = await api('POST', '/api/bookings', {
    body: { ...booking, start_at: tomorrowAt(10) + 30 * 60_000, end_at: tomorrowAt(12), email: 'bob@example.com' },
  });
  assert.equal(conflict.status, 409);

  // Annulation
  const cancel = await api('POST', '/api/bookings/cancel', { body: { token: created.data.token } });
  assert.equal(cancel.status, 200);
  const again = await api('POST', '/api/bookings/cancel', { body: { token: created.data.token } });
  assert.equal(again.status, 400);
});

test('règles de réservation publique', async () => {
  const rooms = (await api('GET', '/api/rooms')).data;
  const pub = rooms.find((r) => !r.admin_only);
  const adminOnly = rooms.find((r) => r.admin_only);
  const ok = { room_id: pub.id, start_at: tomorrowAt(14), end_at: tomorrowAt(15), name: 'Test', email: 't@example.com' };

  assert.equal((await api('POST', '/api/bookings', { body: { ...ok, email: '' } })).status, 400, 'e-mail obligatoire');
  assert.equal((await api('POST', '/api/bookings', { body: { ...ok, room_id: adminOnly.id } })).status, 403, 'salle admin');
  assert.equal((await api('POST', '/api/bookings', {
    body: { ...ok, start_at: tomorrowAt(6), end_at: tomorrowAt(7) },
  })).status, 400, 'hors horaires');
  assert.equal((await api('POST', '/api/bookings', {
    body: { ...ok, start_at: tomorrowAt(15), end_at: tomorrowAt(14) },
  })).status, 400, 'fin avant début');
  assert.equal((await api('POST', '/api/bookings', { body: { ...ok, website: 'spam' } })).status, 400, 'pot de miel');
});

test('administration : login, accès protégé, réservation forcée', async () => {
  assert.equal((await api('GET', '/api/admin/bookings')).status, 401);
  assert.equal((await api('POST', '/api/admin/login', { body: { password: 'mauvais' } })).status, 401);

  const login = await api('POST', '/api/admin/login', { body: { password: ADMIN_PASSWORD } });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];

  const rooms = (await api('GET', '/api/rooms')).data;
  const pub = rooms.find((r) => !r.admin_only);
  const slot = { room_id: pub.id, start_at: tomorrowAt(16), end_at: tomorrowAt(17) };

  const userBooking = await api('POST', '/api/bookings', { body: { ...slot, name: 'Grace', email: 'grace@example.com' } });
  assert.equal(userBooking.status, 200);

  const blocked = await api('POST', '/api/admin/bookings', { cookie, body: { ...slot, name: 'Admin', title: 'Événement' } });
  assert.equal(blocked.status, 409);

  const forced = await api('POST', '/api/admin/bookings', {
    cookie, body: { ...slot, name: 'Admin', title: 'Événement', force: true },
  });
  assert.equal(forced.status, 200);
  assert.equal(forced.data.cancelled.length, 1);
  assert.equal(forced.data.cancelled[0].email, 'grace@example.com', 'l\'admin voit les e-mails');

  const all = await api('GET', '/api/admin/bookings?status=all', { cookie });
  assert.equal(all.status, 200);
  assert.ok(all.data.some((b) => b.email === 'grace@example.com' && b.status !== 'confirmed'));
});
