// CrunchRoom — application web (JS natif, sans framework)
// Routage par ancre (#/...) : fonctionne sous n'importe quel chemin, sans réécriture côté serveur.

/* =========================================================================
   Utilitaires
   ========================================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const MIN = 60_000;
const DAY_MS = 86_400_000;

const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const addMonths = (d, n) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };
const startOfWeek = (d) => { const x = startOfDay(d); return addDays(x, -((x.getDay() + 6) % 7)); };
const ymd = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parseYmd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const sameDay = (a, b) => ymd(a) === ymd(b);
const hm2min = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
const min2hm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const atMinutes = (day, m) => { const x = startOfDay(day); x.setMinutes(m); return x.getTime(); };
const minutesOfDay = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
const fmtTime = (ms) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const fmtDate = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(d).toLocaleDateString('fr-FR', o);
const fmtDateTime = (ms) => `${fmtDate(ms, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} à ${fmtTime(ms)}`;
const durLabel = (m) => { const h = Math.floor(m / 60), r = m % 60; return h ? `${h} h${r ? ' ' + pad(r) : ''}` : `${r} min`; };
const toLocalInput = (ms) => { const d = new Date(ms); return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function rangeLabel(b) {
  const s = new Date(b.start_at), e = new Date(b.end_at);
  if (sameDay(s, e) || (e - s <= DAY_MS && e.getHours() === 0 && e.getMinutes() === 0 && sameDay(s, e - 1))) {
    return `${capitalize(fmtDate(s))} · ${fmtTime(s)} – ${fmtTime(e)}`;
  }
  return `Du ${fmtDateTime(s)} au ${fmtDateTime(e)}`;
}

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
};

const ICONS = {
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

/* =========================================================================
   État & API
   ========================================================================= */
const state = { config: null, rooms: [], allRooms: [], isAdmin: false, open: 480, close: 1200 };
const roomById = (id) => state.allRooms.find((r) => r.id === id) || state.rooms.find((r) => r.id === id);

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`api/${path}`, {
    method, credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Erreur ${res.status}`);
    err.status = res.status; err.data = data;
    throw err;
  }
  return data;
}

const fetchBookings = (from, to, roomId) =>
  api(`bookings?from=${+from}&to=${+to}${roomId ? `&room=${roomId}` : ''}`);

async function loadRooms() {
  state.rooms = await api('rooms');
  state.allRooms = state.isAdmin ? await api('rooms?all=1') : state.rooms;
}

function bookingLimit() { return addMonths(new Date(), state.config.advanceMonths).getTime(); }
function appBaseUrl() {
  return store.get('crunchroom.baseUrl', '') || state.config.baseUrl || (location.origin + location.pathname);
}

// Réservations faites depuis cet appareil (pour pouvoir les retrouver / annuler)
const mine = {
  all() {
    const list = store.get('crunchroom.mine', []);
    return list.filter((m) => m.end_at > Date.now() - DAY_MS);
  },
  add(b, token) { const l = mine.all(); l.push({ id: b.id, token, room_id: b.room_id, start_at: b.start_at, end_at: b.end_at }); store.set('crunchroom.mine', l); },
  remove(id) { store.set('crunchroom.mine', mine.all().filter((m) => m.id !== id)); },
  ids() { return new Set(mine.all().map((m) => m.id)); },
};

/* =========================================================================
   Interface : toast, modale, téléchargements
   ========================================================================= */
let toastTimer;
function toast(msg, type = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = type; }, 3500);
}

function openModal(html) {
  const root = $('#modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="modal-head">
    <button class="icon-btn modal-close" data-close aria-label="Fermer">${icon('x')}</button></div><div class="modal-body">${html}</div></div>`;
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  root.appendChild(wrap);
  const modal = $('.modal', wrap);
  setTimeout(() => ($('input,textarea,select,.btn:not([data-close])', modal) || modal).focus?.(), 30);
  return { el: $('.modal-body', wrap), close };
}

function download(filename, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

function icsFor(b, room) {
  const f = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const e = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CrunchRoom//UTBM Innovation Crunch Lab//FR', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:crunchroom-${b.id}@crunchroom`, `DTSTAMP:${f(Date.now())}`,
    `DTSTART:${f(b.start_at)}`, `DTEND:${f(b.end_at)}`,
    `SUMMARY:${e(`${room.name} – Crunch Lab`)}`,
    `LOCATION:${e(`UTBM Innovation Crunch Lab – ${room.name}`)}`,
    `DESCRIPTION:${e(`Réservation au nom de ${b.name}${b.company ? ` (${b.company})` : ''}`)}`,
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

function cancelMailto(list, reason) {
  const withMail = list.filter((b) => b.email);
  if (!withMail.length) return null;
  const emails = [...new Set(withMail.map((b) => b.email))];
  const subject = 'Annulation de votre réservation – UTBM Innovation Crunch Lab';
  const lines = withMail.map((b) => `- ${roomById(b.room_id)?.name || 'Salle'} : ${rangeLabel(b)}`);
  const body = `Bonjour,\n\nNous vous informons que ${withMail.length > 1 ? 'votre réservation (parmi les créneaux ci-dessous) a' : 'votre réservation a'} été annulée par l'équipe du Crunch Lab :\n${lines.join('\n')}\n${reason ? `\nMotif : ${capitalize(reason)}\n` : ''}\nNous vous prions de nous excuser pour la gêne occasionnée. N'hésitez pas à réserver un autre créneau.\n\nL'équipe de l'UTBM Innovation Crunch Lab`;
  const params = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return emails.length === 1
    ? `mailto:${encodeURIComponent(emails[0])}?${params}`
    : `mailto:?bcc=${emails.map(encodeURIComponent).join(',')}&${params}`;
}

/* =========================================================================
   QR codes
   ========================================================================= */
function qrMatrix(text) {
  const qr = window.qrcode(0, 'M');
  window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'];
  qr.addData(text, 'Byte');
  qr.make();
  return qr;
}
function qrSvg(text, color = '#005357') {
  const qr = qrMatrix(text);
  const n = qr.getModuleCount(), m = 3;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="${color}"/></svg>`;
}
function qrPng(text, color = '#005357', scale = 16) {
  const qr = qrMatrix(text);
  const n = qr.getModuleCount(), m = 3, size = (n + 2 * m) * scale;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = color;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect((c + m) * scale, (r + m) * scale, scale, scale);
  return new Promise((res) => cv.toBlob(res, 'image/png'));
}

/* =========================================================================
   Calendrier (grille horaire)
   ========================================================================= */
function layoutLanes(evts) {
  evts.sort((a, b) => a.s - b.s || b.e - a.e);
  const clusters = [];
  let cur = [], curEnd = -Infinity;
  for (const ev of evts) {
    if (cur.length && ev.s >= curEnd) { clusters.push(cur); cur = []; curEnd = -Infinity; }
    cur.push(ev); curEnd = Math.max(curEnd, ev.e);
  }
  if (cur.length) clusters.push(cur);
  for (const cl of clusters) {
    const lanes = [];
    for (const ev of cl) {
      let i = lanes.findIndex((end) => end <= ev.s);
      if (i < 0) { i = lanes.length; lanes.push(ev.e); } else lanes[i] = ev.e;
      ev.lane = i;
    }
    cl.forEach((ev) => { ev.lanes = lanes.length; });
  }
  return evts;
}

function bookingLabel(b) {
  if (b.is_admin) return b.title || 'Réservé — Crunch Lab';
  return b.name;
}

/**
 * columns: [{ key, day: Date, roomId?: number, head: html, locked?: bool }]
 * bookings: réservations à répartir ; showRoom : afficher le nom de la salle dans l'événement
 */
function renderTimeGrid(container, { columns, bookings, showRoom = false, colmin = 110, onSlot, onEvent }) {
  const now = Date.now();
  const today = startOfDay(new Date());
  const mineIds = mine.ids();
  let startMin = Math.floor(state.open / 60) * 60;
  let endMin = Math.ceil(state.close / 60) * 60;

  const perCol = columns.map((col) => {
    const ds = startOfDay(col.day).getTime();
    const de = addDays(col.day, 1).getTime();
    const evts = bookings
      .filter((b) => (col.roomId == null || b.room_id === col.roomId) && b.start_at < de && b.end_at > ds)
      .map((b) => {
        const s = b.start_at <= ds ? 0 : minutesOfDay(b.start_at);
        const e = b.end_at >= de ? 1440 : minutesOfDay(b.end_at);
        return { b, s, e: Math.max(e, s + 15) };
      });
    evts.forEach((ev) => { startMin = Math.min(startMin, Math.floor(ev.s / 60) * 60); endMin = Math.max(endMin, Math.ceil(ev.e / 60) * 60); });
    return layoutLanes(evts);
  });
  endMin = Math.min(endMin, 1440);
  const rows = (endMin - startMin) / 60;

  const hours = [];
  for (let m = startMin; m < endMin; m += 60) hours.push(`<div>${min2hm(m)}</div>`);

  const nowMin = minutesOfDay(now);
  const head = columns.map((c) => `<div class="tg-head ${sameDay(c.day, today) && c.roomId == null ? 'today' : ''}">${c.head}</div>`).join('');
  const body = columns.map((col, i) => {
    const day = startOfDay(col.day);
    const parts = [];
    if (state.open > startMin) parts.push(`<div class="tg-closed" style="top:0;height:calc(var(--hour-h) * ${(state.open - startMin) / 60})"></div>`);
    if (state.close < endMin) parts.push(`<div class="tg-closed" style="top:calc(var(--hour-h) * ${(state.close - startMin) / 60});bottom:0"></div>`);
    if (day < today) parts.push('<div class="tg-past" style="top:0;bottom:0"></div>');
    else if (sameDay(day, today) && nowMin > startMin) {
      const h = Math.min(nowMin, endMin) - startMin;
      parts.push(`<div class="tg-past" style="top:0;height:calc(var(--hour-h) * ${h / 60})"></div>`);
      if (nowMin < endMin) parts.push(`<div class="tg-now" style="top:calc(var(--hour-h) * ${h / 60})"></div>`);
    }
    for (const ev of perCol[i]) {
      const room = roomById(ev.b.room_id);
      const color = room?.color || '#7a7a7a';
      const top = (ev.s - startMin) / 60, hgt = (ev.e - ev.s) / 60;
      const short = ev.e - ev.s < 50;
      const sub = showRoom ? (room?.name || '') : (ev.b.is_admin ? ev.b.name : ev.b.company);
      parts.push(`<button type="button" class="ev ${ev.b.is_admin ? 'admin' : ''} ${short ? 'short' : ''} ${mineIds.has(ev.b.id) ? 'mine' : ''}" data-id="${ev.b.id}"
        style="--c:${color};top:calc(var(--hour-h) * ${top} + 1px);height:calc(var(--hour-h) * ${hgt} - 2px);left:calc(${(ev.lane / ev.lanes) * 100}% + 2px);width:calc(${100 / ev.lanes}% - 4px)"
        title="${esc(`${fmtTime(ev.b.start_at)}–${fmtTime(ev.b.end_at)} · ${bookingLabel(ev.b)}${room ? ' · ' + room.name : ''}`)}">
        <span class="t">${fmtTime(Math.max(ev.b.start_at, day.getTime()))}${short ? '' : '–' + (ev.e >= 1440 ? '24:00' : fmtTime(ev.b.end_at))}</span>
        <span class="n">${esc(bookingLabel(ev.b))}</span>${sub && !short ? `<span class="c">${esc(sub)}</span>` : ''}</button>`);
    }
    return `<div class="tg-col ${col.locked ? 'locked' : ''}" data-i="${i}">${parts.join('')}</div>`;
  }).join('');

  container.innerHTML = `<div class="tg-scroll"><div class="tg" style="--cols:${columns.length};--rows:${rows};--colmin:${colmin}px">
    <div class="tg-head corner"></div>${head}<div class="tg-times">${hours.join('')}</div>${body}</div></div>`;

  const byId = new Map(bookings.map((b) => [b.id, b]));
  container.querySelector('.tg').addEventListener('click', (e) => {
    const evEl = e.target.closest('.ev');
    if (evEl) { onEvent?.(byId.get(Number(evEl.dataset.id))); return; }
    const colEl = e.target.closest('.tg-col');
    if (!colEl || !onSlot) return;
    const col = columns[Number(colEl.dataset.i)];
    const rect = colEl.getBoundingClientRect();
    const m = startMin + ((e.clientY - rect.top) / rect.height) * (endMin - startMin);
    const rounded = Math.floor(m / 30) * 30;
    onSlot(col, atMinutes(col.day, rounded));
  });
  // Faire défiler jusqu'à l'heure actuelle n'est pas nécessaire : la grille couvre les horaires d'ouverture.
}

function renderAgenda(container, { bookings, from, days, onEvent }) {
  const mineIds = mine.ids();
  const groups = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i);
    const ds = d.getTime(), de = addDays(d, 1).getTime();
    const items = bookings.filter((b) => b.start_at < de && b.end_at > ds).sort((a, b) => a.start_at - b.start_at);
    if (items.length) groups.push({ d, items });
  }
  if (!groups.length) { container.innerHTML = '<div class="empty">Aucune réservation sur cette période : toutes les salles sont libres.</div>'; return; }
  container.innerHTML = `<div class="agenda">${groups.map((g) => `<div class="agenda-day"><h3>${esc(capitalize(fmtDate(g.d)))}</h3>
    ${g.items.map((b) => { const r = roomById(b.room_id); return `<button type="button" class="agenda-item ${mineIds.has(b.id) ? 'mine' : ''}" data-id="${b.id}" style="--c:${r?.color || '#7a7a7a'}">
      <span class="time">${fmtTime(Math.max(b.start_at, g.d.getTime()))} – ${b.end_at >= addDays(g.d, 1).getTime() ? '…' : fmtTime(b.end_at)}</span>
      <span><strong>${esc(bookingLabel(b))}</strong>${b.company && !b.is_admin ? ` · ${esc(b.company)}` : ''}<br><span class="room"><span class="dot" style="--c:${r?.color}"></span> ${esc(r?.name || 'Salle archivée')}</span></span>
    </button>`; }).join('')}</div>`).join('')}</div>`;
  const byId = new Map(bookings.map((b) => [b.id, b]));
  container.addEventListener('click', (e) => { const el = e.target.closest('.agenda-item'); if (el) onEvent?.(byId.get(Number(el.dataset.id))); });
}

function roomStatus(room, todayBookings) {
  const now = Date.now();
  const bs = todayBookings.filter((b) => b.room_id === room.id).sort((a, b) => a.start_at - b.start_at);
  const cur = bs.find((b) => b.start_at <= now && b.end_at > now);
  if (cur) {
    let end = cur.end_at;
    for (const b of bs) if (b.start_at <= end && b.end_at > end) end = b.end_at;
    return { busy: true, text: `Occupée jusqu'à ${fmtTime(end)}` };
  }
  const next = bs.find((b) => b.start_at > now);
  return { busy: false, text: next ? `Libre jusqu'à ${fmtTime(next.start_at)}` : 'Libre' };
}

function roomCard(room, status) {
  return `<a class="room-card" href="#/salle/${esc(room.slug)}" style="--c:${room.color}">
    <h3>${esc(room.name)}</h3>
    <div class="meta"><span class="badge">${icon('users')} ${room.capacity} place${room.capacity > 1 ? 's' : ''}</span>
    ${status ? `<span class="badge ${status.busy ? 'badge-busy' : 'badge-free'}">${esc(status.text)}</span>` : ''}
    ${room.admin_only ? `<span class="badge badge-admin">${icon('lock')} Admin</span>` : ''}</div>
    ${room.description ? `<div class="small muted">${esc(room.description)}</div>` : ''}
    <span class="go">${room.admin_only ? 'Voir le planning' : 'Réserver'} →</span></a>`;
}

/* =========================================================================
   Détail d'une réservation & annulation
   ========================================================================= */
function showBooking(b, onChange) {
  const room = roomById(b.room_id);
  const my = mine.all().find((m) => m.id === b.id);
  const canCancel = b.end_at > Date.now();
  const m = openModal(`
    <h2>${esc(b.is_admin ? (b.title || 'Réservation Crunch Lab') : 'Réservation')}</h2>
    <dl class="kv">
      <dt>Salle</dt><dd><span class="dot" style="--c:${room?.color}"></span> ${esc(room?.name || 'Salle archivée')}</dd>
      <dt>Quand</dt><dd>${esc(rangeLabel(b))}</dd>
      <dt>Durée</dt><dd>${esc(durLabel(Math.round((b.end_at - b.start_at) / MIN)))}</dd>
      <dt>${b.is_admin ? 'Responsable' : 'Nom'}</dt><dd>${esc(b.name)}</dd>
      ${b.company ? `<dt>Entreprise</dt><dd>${esc(b.company)}</dd>` : ''}
      ${state.isAdmin ? `
        <dt>E-mail</dt><dd>${b.email ? `<a href="mailto:${esc(b.email)}">${esc(b.email)}</a>` : '<span class="muted">—</span>'}</dd>
        <dt>Origine</dt><dd>${b.is_admin ? '<span class="badge badge-admin">Administration</span>' : 'Réservation publique'}</dd>
        ${b.created_at ? `<dt>Créée le</dt><dd>${esc(fmtDateTime(b.created_at))}</dd>` : ''}` : ''}
    </dl>
    ${my && !state.isAdmin ? '<div class="alert alert-info">Vous avez effectué cette réservation depuis cet appareil.</div>' : ''}
    <div class="actions">
      <button class="btn btn-grey" data-close>Fermer</button>
      ${state.isAdmin && canCancel ? `<button class="btn" id="m-cancel">${icon('trash')} Annuler la réservation</button>` : ''}
      ${!state.isAdmin && my && canCancel ? `<button class="btn" id="m-cancel-mine">Annuler ma réservation</button>` : ''}
    </div>`);
  $('#m-cancel', m.el)?.addEventListener('click', () => { m.close(); adminCancel(b, onChange); });
  $('#m-cancel-mine', m.el)?.addEventListener('click', async () => {
    if (!confirm('Annuler cette réservation ?')) return;
    try {
      await api('bookings/cancel', { method: 'POST', body: { token: my.token } });
      mine.remove(b.id); m.close(); toast('Réservation annulée.', 'ok'); onChange?.();
    } catch (e) { toast(e.message, 'error'); }
  });
}

function adminCancel(b, onChange) {
  const room = roomById(b.room_id);
  const m = openModal(`
    <h2>Annuler la réservation</h2>
    <p><strong>${esc(bookingLabel(b))}</strong>${b.company ? ` (${esc(b.company)})` : ''}<br>
    ${esc(room?.name || '')} · ${esc(rangeLabel(b))}</p>
    <div class="field"><label for="reason">Motif (repris dans l'e-mail de prévenance)</label>
      <textarea id="reason">La salle est mobilisée pour un événement du Crunch Lab.</textarea></div>
    <div class="actions"><button class="btn btn-grey" data-close>Retour</button>
      <button class="btn" id="confirm">Confirmer l'annulation</button></div>`);
  $('#confirm', m.el).addEventListener('click', async (e) => {
    e.target.disabled = true;
    const reason = $('#reason', m.el).value.trim();
    try {
      const updated = await api(`admin/bookings/${b.id}/cancel`, { method: 'POST', body: { reason } });
      const mailto = cancelMailto([updated], reason);
      m.el.innerHTML = `<h2>Réservation annulée</h2>
        ${mailto ? `<p>Prévenez la personne concernée (<strong>${esc(updated.email)}</strong>) :</p>
          <div class="actions" style="justify-content:flex-start"><a class="btn btn-blue" href="${esc(mailto)}">${icon('mail')} Prévenir par e-mail</a></div>`
          : '<p class="muted">Aucune adresse e-mail n\'est associée à cette réservation.</p>'}
        <div class="actions"><button class="btn btn-grey" data-close>Fermer</button></div>`;
      onChange?.();
    } catch (err) { toast(err.message, 'error'); e.target.disabled = false; }
  });
}

/* =========================================================================
   Vue : planning général
   ========================================================================= */
async function viewPlanning(app, query) {
  const view = ['jour', 'semaine', 'liste'].includes(query.get('vue')) ? query.get('vue') : 'jour';
  const today = startOfDay(new Date());
  const date = parseYmd(query.get('date')) || today;
  const roomSel = query.get('salle') || 'all';
  const rooms = state.rooms;
  const filtered = roomSel === 'all' ? rooms : rooms.filter((r) => r.slug === roomSel);

  let from, to, label, step;
  if (view === 'jour') {
    from = startOfDay(date); to = addDays(from, 1); step = 1;
    label = capitalize(fmtDate(from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  } else if (view === 'semaine') {
    from = startOfWeek(date); to = addDays(from, 7); step = 7;
    label = `${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(addDays(from, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  } else {
    from = startOfDay(date); to = addDays(from, 14); step = 14;
    label = `${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(addDays(from, 13), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }

  const link = (over) => {
    const p = new URLSearchParams({ vue: view, date: ymd(date), salle: roomSel, ...over });
    if (p.get('salle') === 'all') p.delete('salle');
    if (p.get('date') === ymd(today)) p.delete('date');
    if (p.get('vue') === 'jour') p.delete('vue');
    const s = p.toString();
    return `#/${s ? '?' + s : ''}`;
  };

  app.innerHTML = `
    <section class="hero"><div class="hero-inner">
      <h1>Réserver une salle</h1>
      <p>Consultez les disponibilités des salles du Crunch Lab et réservez en quelques secondes.</p>
    </div></section>
    <div class="container">
      <div class="room-strip" id="room-strip">${rooms.map((r) => roomCard(r)).join('')}</div>
      <h2 class="section-title">Planning</h2>
      <div class="cal-toolbar">
        <a class="icon-btn" href="${link({ date: ymd(addDays(date, -step)) })}" aria-label="Période précédente">${icon('left')}</a>
        <a class="btn btn-ghost btn-sm" href="${link({ date: ymd(today) })}">Aujourd'hui</a>
        <a class="icon-btn" href="${link({ date: ymd(addDays(date, step)) })}" aria-label="Période suivante">${icon('right')}</a>
        <input type="date" class="date-input" id="pick-date" value="${ymd(date)}" aria-label="Choisir une date">
        <span class="date-label">${esc(label)}</span>
        <div class="seg" role="group" aria-label="Affichage">
          ${['jour', 'semaine', 'liste'].map((v) => `<button type="button" data-vue="${v}" class="${v === view ? 'on' : ''}">${v === 'jour' ? 'Jour' : v === 'semaine' ? 'Semaine' : 'Liste'}</button>`).join('')}
        </div>
      </div>
      <div class="chips" style="margin-bottom:12px">
        <a class="chip ${roomSel === 'all' ? 'on' : ''}" href="${link({ salle: 'all' })}">Toutes les salles</a>
        ${rooms.map((r) => `<a class="chip ${roomSel === r.slug ? 'on' : ''}" href="${link({ salle: r.slug })}"><span class="dot" style="--c:${r.color}"></span>${esc(r.name)}</a>`).join('')}
      </div>
      <div id="cal"><div class="loading">Chargement du planning…</div></div>
      <div class="cal-legend">
        <span><i class="legend-box" style="background:repeating-linear-gradient(135deg,rgba(0,0,0,.08) 0 4px,transparent 4px 8px)"></i> Hors horaires (${esc(state.config.openTime)}–${esc(state.config.closeTime)})</span>
        <span><i class="legend-box" style="background:repeating-linear-gradient(135deg,#f9d3dc 0 4px,#fde9ee 4px 8px)"></i> Réservation Crunch Lab</span>
        <span>Touchez un créneau libre pour réserver.</span>
      </div>
      <div id="mine"></div>
    </div>`;

  $('#pick-date', app).addEventListener('change', (e) => { const d = parseYmd(e.target.value); if (d) location.hash = link({ date: ymd(d) }); });
  $$('.seg button', app).forEach((b) => b.addEventListener('click', () => { location.hash = link({ vue: b.dataset.vue }); }));

  const refresh = () => render();
  const [bookings, todayB] = await Promise.all([fetchBookings(from, to), fetchBookings(today, addDays(today, 1))]);
  $('#room-strip', app).innerHTML = rooms.map((r) => roomCard(r, roomStatus(r, todayB))).join('');

  const visible = bookings.filter((b) => filtered.some((r) => r.id === b.room_id));
  const onSlot = (col, ms) => slotClicked(col.roomId ?? (filtered.length === 1 ? filtered[0].id : null), ms);
  const cal = $('#cal', app);
  if (!rooms.length) cal.innerHTML = '<div class="empty">Aucune salle n\'est encore configurée.</div>';
  else if (view === 'jour') {
    renderTimeGrid(cal, {
      columns: filtered.map((r) => ({ key: r.id, day: from, roomId: r.id, locked: r.admin_only && !state.isAdmin,
        head: `<span class="room-head"><span class="dot" style="--c:${r.color}"></span>${esc(r.name)}</span><span class="sub">${r.capacity} places${r.admin_only ? ' · admin' : ''}</span>` })),
      bookings: visible, colmin: 120, onSlot, onEvent: (b) => showBooking(b, refresh),
    });
  } else if (view === 'semaine') {
    renderTimeGrid(cal, {
      columns: [...Array(7)].map((_, i) => { const d = addDays(from, i); return { key: i, day: d, head: `${esc(fmtDate(d, { weekday: 'short' }))}<span class="sub">${d.getDate()} ${esc(fmtDate(d, { month: 'short' }))}</span>` }; }),
      bookings: visible, showRoom: filtered.length > 1, colmin: 100, onSlot, onEvent: (b) => showBooking(b, refresh),
    });
  } else {
    renderAgenda(cal, { bookings: visible, from, days: 14, onEvent: (b) => showBooking(b, refresh) });
  }
  renderMine($('#mine', app));
}

function slotClicked(roomId, ms) {
  if (roomId == null) {
    // Plusieurs salles affichées : demander laquelle
    const choices = state.rooms.filter((r) => state.isAdmin || !r.admin_only);
    const m = openModal(`<h2>Quelle salle ?</h2><p class="muted">${esc(capitalize(fmtDate(ms)))} à ${fmtTime(ms)}</p>
      <div class="room-grid">${choices.map((r) => `<button type="button" class="room-card" data-id="${r.id}" style="--c:${r.color};text-align:left;cursor:pointer;font:inherit">
      <h3>${esc(r.name)}</h3><span class="badge">${icon('users')} ${r.capacity} places</span></button>`).join('')}</div>`);
    $$('[data-id]', m.el).forEach((el) => el.addEventListener('click', () => { m.close(); slotClicked(Number(el.dataset.id), ms); }));
    return;
  }
  const room = roomById(roomId);
  if (state.isAdmin) { location.hash = `#/admin/nouvelle?salle=${roomId}&debut=${ms}`; return; }
  if (room.admin_only) { toast("Cette salle n'est réservable que par l'administration."); return; }
  if (ms + 30 * MIN <= Date.now()) { toast('Ce créneau est déjà passé.'); return; }
  if (ms >= bookingLimit()) { toast(`Réservation possible jusqu'à ${state.config.advanceMonths} mois à l'avance.`); return; }
  location.hash = `#/salle/${room.slug}?date=${ymd(ms)}&heure=${min2hm(minutesOfDay(ms))}`;
}

async function renderMine(el) {
  const list = mine.all().filter((m) => m.end_at > Date.now());
  if (!list.length || !el) return;
  const details = await Promise.all(list.map((m) => api(`bookings/token/${encodeURIComponent(m.token)}`).catch(() => null)));
  el.innerHTML = `<h2 class="section-title">Mes réservations <span class="small muted">(sur cet appareil)</span></h2>
    <div class="agenda">${details.map((d, i) => d && `<div class="agenda-item" style="--c:${d.room?.color};cursor:default">
      <span class="time">${fmtDate(d.start_at, { day: 'numeric', month: 'short' })}<br>${fmtTime(d.start_at)}–${fmtTime(d.end_at)}</span>
      <span><strong>${esc(d.room?.name)}</strong> · ${esc(d.name)}<br>
      ${d.status === 'confirmed' ? `<button class="btn-link" data-cancel="${i}">Annuler cette réservation</button>`
        : '<span class="badge badge-busy">Annulée par le Crunch Lab</span>'}</span></div>`).join('')}</div>`;
  $$('[data-cancel]', el).forEach((b) => b.addEventListener('click', async () => {
    const m = list[Number(b.dataset.cancel)];
    if (!confirm('Annuler cette réservation ?')) return;
    try { await api('bookings/cancel', { method: 'POST', body: { token: m.token } }); mine.remove(m.id); toast('Réservation annulée.', 'ok'); render(); }
    catch (e) { toast(e.message, 'error'); }
  }));
}

/* =========================================================================
   Vue : liste des salles
   ========================================================================= */
async function viewRooms(app) {
  const today = startOfDay(new Date());
  app.innerHTML = `<section class="hero"><div class="hero-inner"><h1>Nos salles</h1>
    <p>Choisissez une salle pour voir son planning et la réserver.</p></div></section>
    <div class="container"><div class="room-grid" id="rooms"></div></div>`;
  const todayB = await fetchBookings(today, addDays(today, 1));
  $('#rooms', app).innerHTML = state.rooms.map((r) => roomCard(r, roomStatus(r, todayB))).join('') ||
    '<div class="empty">Aucune salle configurée.</div>';
}

/* =========================================================================
   Vue : salle (page ouverte par le QR code)
   ========================================================================= */
async function viewRoom(app, slug, query) {
  const room = state.rooms.find((r) => r.slug === slug);
  if (!room) return viewNotFound(app, 'Cette salle est introuvable ou n\'est plus disponible.');

  const today = startOfDay(new Date());
  const limit = bookingLimit();
  const lastDay = startOfDay(limit);
  let selDay = parseYmd(query.get('date')) || today;
  if (selDay < today) selDay = today;
  if (selDay > lastDay) selDay = lastDay;
  let selStart = null;
  let selDur = 60;
  let calWeek = startOfWeek(selDay);
  let done = null; // réservation confirmée à afficher
  const pre = hm2min(query.get('heure'));
  if (pre != null) selStart = atMinutes(selDay, pre);

  const cache = new Map();
  const loadWeek = (ws) => {
    const k = ws.getTime();
    if (!cache.has(k)) cache.set(k, fetchBookings(ws, addDays(ws, 7), room.id));
    return cache.get(k);
  };
  const dayBookings = async (d) => {
    const ds = startOfDay(d).getTime(), de = addDays(d, 1).getTime();
    return (await loadWeek(startOfWeek(d))).filter((b) => b.start_at < de && b.end_at > ds);
  };

  const publicBookable = !room.admin_only;
  app.innerHTML = `
    <section class="room-hero" style="--c:${room.color}"><div class="hero-inner">
      <a href="#/" class="small" style="color:var(--teal);text-decoration:none">← Toutes les salles</a>
      <h1>${esc(room.name)}</h1>
      <div class="hero-meta" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">
        <span class="badge" style="background:#fff">${icon('users')} ${room.capacity} place${room.capacity > 1 ? 's' : ''}</span>
        <span id="status"></span>
        ${room.admin_only ? `<span class="badge badge-admin">${icon('lock')} Réservable par l'administration</span>` : ''}
      </div>
      ${room.description ? `<p>${esc(room.description)}</p>` : ''}
      ${room.equipment ? `<p class="small"><strong>Équipements :</strong> ${esc(room.equipment)}</p>` : ''}
    </div></section>
    <div class="container"><div class="room-layout">
      <div class="book-panel"><div class="panel" id="book"></div></div>
      <div><h2 class="section-title" style="margin-top:0">Planning de la salle</h2>
        <div class="cal-toolbar">
          <button class="icon-btn" id="w-prev" aria-label="Semaine précédente">${icon('left')}</button>
          <button class="btn btn-ghost btn-sm" id="w-today">Cette semaine</button>
          <button class="icon-btn" id="w-next" aria-label="Semaine suivante">${icon('right')}</button>
          <span class="date-label" id="w-label"></span>
        </div>
        <div id="cal"></div>
      </div>
    </div></div>`;

  async function renderStatus() {
    const b = await dayBookings(today);
    const st = roomStatus(room, b);
    $('#status', app).innerHTML = `<span class="badge ${st.busy ? 'badge-busy' : 'badge-free'}">${icon('clock')} ${esc(st.text)}</span>`;
  }

  async function renderCal() {
    const bookings = await loadWeek(calWeek);
    $('#w-label', app).textContent = `${fmtDate(calWeek, { day: 'numeric', month: 'short' })} – ${fmtDate(addDays(calWeek, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`;
    renderTimeGrid($('#cal', app), {
      columns: [...Array(7)].map((_, i) => { const d = addDays(calWeek, i); return { key: i, day: d, roomId: room.id, locked: !publicBookable && !state.isAdmin, head: `${esc(fmtDate(d, { weekday: 'short' }))}<span class="sub">${d.getDate()} ${esc(fmtDate(d, { month: 'short' }))}</span>` }; }),
      bookings, colmin: 92,
      onSlot: (col, ms) => {
        if (state.isAdmin) { location.hash = `#/admin/nouvelle?salle=${room.id}&debut=${ms}`; return; }
        if (!publicBookable) { toast("Cette salle n'est réservable que par l'administration."); return; }
        if (ms + 30 * MIN <= Date.now()) { toast('Ce créneau est déjà passé.'); return; }
        if (ms >= limit) { toast(`Réservation possible jusqu'à ${state.config.advanceMonths} mois à l'avance.`); return; }
        selDay = startOfDay(ms); selStart = ms; done = null;
        renderBook().then(() => { if (innerWidth < 980) $('#book', app).scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      },
      onEvent: (b) => showBooking(b, () => { cache.clear(); renderAll(); }),
    });
  }

  function slotsFor(day, bookings) {
    const now = Date.now();
    const out = [];
    for (let m = state.open; m + 30 <= state.close; m += 30) {
      const s = atMinutes(day, m), e = s + 30 * MIN;
      if (e <= now) continue;
      const start = s < now ? Math.floor(now / (5 * MIN)) * 5 * MIN : s;
      out.push({ s, start, e, busy: bookings.some((b) => b.start_at < e && b.end_at > start), late: e > limit });
    }
    return out;
  }

  function durationsFor(start, bookings) {
    const close = atMinutes(start, state.close);
    const opts = [30, 60, 90, 120, 180, 240, 300, 360, 420, 480, 600, 720].filter((d) => d <= state.config.maxDurationMin);
    return opts.map((d) => {
      const end = start + d * MIN;
      const ok = end <= close && end <= limit && !bookings.some((b) => b.start_at < end && b.end_at > start);
      return { d, ok };
    });
  }

  async function renderBook() {
    const panel = $('#book', app);
    if (!publicBookable) {
      panel.innerHTML = `<h2>Réservation</h2><div class="alert alert-warn">Cette salle est réservable <strong>uniquement par l'administration</strong> du Crunch Lab. Son planning reste consultable ci-contre.</div>
        ${state.isAdmin ? `<a class="btn btn-block" href="#/admin/nouvelle?salle=${room.id}">${icon('plus')} Réservation administrateur</a>` : '<p class="small muted">Pour un besoin ponctuel, contactez l\'équipe du Crunch Lab.</p>'}`;
      return;
    }
    if (done) return renderDone(panel);
    const bookings = await dayBookings(selDay);
    const slots = slotsFor(selDay, bookings);
    // Créneau présélectionné : on le recale sur la grille de 30 min si besoin
    if (selStart != null) {
      const slot = slots.find((s) => s.s === selStart || (s.start <= selStart && selStart < s.e));
      if (!slot || slot.busy || slot.late) selStart = null; else selStart = slot.start;
    }
    let durs = selStart != null ? durationsFor(selStart, bookings) : [];
    if (selStart != null && !durs.find((x) => x.d === selDur && x.ok)) {
      const okList = durs.filter((x) => x.ok);
      selDur = (okList.filter((x) => x.d <= selDur).pop() || okList[0])?.d || 30;
    }
    const selEnd = selStart != null ? selStart + selDur * MIN : null;

    const days = [];
    for (let d = new Date(today); d <= lastDay; d = addDays(d, 1)) days.push(new Date(d));
    const saved = store.get('crunchroom.me', {});

    panel.innerHTML = `
      <h2>Réserver cette salle</h2>
      <div class="step"><div class="step-label">1. Jour <span class="muted small">jusqu'au ${esc(fmtDate(lastDay, { day: 'numeric', month: 'long' }))}</span></div>
        <div class="day-scroller" id="days">${days.map((d) => `<button type="button" class="day-chip ${sameDay(d, selDay) ? 'on' : ''}" data-d="${ymd(d)}">
          <div class="dw">${sameDay(d, today) ? 'Auj.' : sameDay(d, addDays(today, 1)) ? 'Dem.' : esc(fmtDate(d, { weekday: 'short' }).replace('.', ''))}</div>
          <div class="dn">${d.getDate()}</div><div class="dm">${esc(fmtDate(d, { month: 'short' }))}</div></button>`).join('')}</div>
      </div>
      <div class="step"><div class="step-label">2. Heure de début <span class="muted small">${esc(capitalize(fmtDate(selDay)))}</span></div>
        ${slots.length ? `<div class="slot-grid">${slots.map((s) => {
          const inRange = selStart != null && s.start > selStart && s.start < selEnd;
          return `<button type="button" class="slot ${s.start === selStart ? 'on' : ''} ${inRange ? 'inrange' : ''}" data-s="${s.start}" ${s.busy || s.late ? 'disabled' : ''}
            title="${s.busy ? 'Déjà réservé' : s.late ? 'Trop loin dans le temps' : 'Libre'}">${fmtTime(s.start)}</button>`; }).join('')}</div>`
          : '<div class="empty">Plus aucun créneau disponible ce jour-là.</div>'}
      </div>
      ${selStart != null ? `
      <div class="step"><div class="step-label">3. Durée</div>
        <div class="chips" id="durs">${durs.map((x) => `<button type="button" class="chip ${x.d === selDur ? 'on' : ''}" data-d="${x.d}" ${x.ok ? '' : 'disabled'}>${durLabel(x.d)}</button>`).join('')}</div>
      </div>
      <div class="summary">${esc(capitalize(fmtDate(selStart)))}<br><strong>${fmtTime(selStart)} → ${fmtTime(selEnd)}</strong> · ${durLabel(selDur)}</div>
      <form id="book-form" novalidate>
        <div class="step-label">4. Vos coordonnées</div>
        <div class="field"><label for="f-name">Nom et prénom <span class="req">*</span></label>
          <input id="f-name" name="name" autocomplete="name" required maxlength="80" value="${esc(saved.name || '')}"></div>
        <div class="field"><label for="f-company">Entreprise / structure <span class="muted small">(optionnel)</span></label>
          <input id="f-company" name="company" autocomplete="organization" maxlength="80" value="${esc(saved.company || '')}"></div>
        <div class="field"><label for="f-email">E-mail de contact <span class="req">*</span></label>
          <input id="f-email" name="email" type="email" autocomplete="email" inputmode="email" required maxlength="120" value="${esc(saved.email || '')}">
          <span class="hint">${icon('lock')} Visible uniquement par l'administration, pour vous prévenir si la réservation devait être annulée.</span></div>
        <div class="hp" aria-hidden="true"><label>Site web <input name="website" tabindex="-1" autocomplete="off"></label></div>
        <label class="check"><input type="checkbox" id="f-remember" ${saved.name ? 'checked' : ''}> <span class="small">Mémoriser mes coordonnées sur cet appareil</span></label>
        <div id="book-err"></div>
        <button class="btn btn-block" type="submit">Réserver</button>
      </form>` : '<p class="muted small">Choisissez une heure de début pour continuer.</p>'}`;

    const chip = $('.day-chip.on', panel);
    if (chip) chip.scrollIntoView({ block: 'nearest', inline: 'center' });
    $$('.day-chip', panel).forEach((b) => b.addEventListener('click', () => {
      selDay = parseYmd(b.dataset.d); selStart = null;
      const ws = startOfWeek(selDay);
      renderBook();
      if (ws.getTime() !== calWeek.getTime()) { calWeek = ws; renderCal(); }
    }));
    $$('.slot', panel).forEach((b) => b.addEventListener('click', () => { selStart = Number(b.dataset.s); renderBook(); }));
    $$('#durs .chip', panel).forEach((b) => b.addEventListener('click', () => { selDur = Number(b.dataset.d); renderBook(); }));
    $('#book-form', panel)?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const err = $('#book-err', panel);
      const data = { name: f.name.value.trim(), company: f.company.value.trim(), email: f.email.value.trim(), website: f.website.value };
      if (!data.name) { err.innerHTML = '<div class="alert alert-error">Indiquez votre nom.</div>'; f.name.focus(); return; }
      if (!f.email.checkValidity() || !data.email) { err.innerHTML = '<div class="alert alert-error">Indiquez une adresse e-mail valide.</div>'; f.email.focus(); return; }
      if ($('#f-remember', panel).checked) store.set('crunchroom.me', { name: data.name, company: data.company, email: data.email });
      else store.set('crunchroom.me', {});
      const btn = $('button[type=submit]', f);
      btn.disabled = true; btn.textContent = 'Réservation en cours…';
      try {
        const res = await api('bookings', { method: 'POST', body: { room_id: room.id, start_at: selStart, end_at: selStart + selDur * MIN, ...data } });
        mine.add(res.booking, res.token);
        done = res;
        cache.clear();
        renderAll();
        toast('Réservation confirmée\u00a0!', 'ok');
      } catch (ex) {
        err.innerHTML = `<div class="alert alert-error">${esc(ex.message)}</div>`;
        btn.disabled = false; btn.textContent = 'Réserver';
        if (ex.status === 409) { cache.clear(); renderCal(); setTimeout(() => { selStart = null; renderBook(); }, 1800); }
      }
    });
  }

  function renderDone(panel) {
    const b = done.booking;
    const cancelUrl = `${appBaseUrl()}#/annuler/${done.token}`;
    panel.innerHTML = `<div class="success">
      <div class="check-icon">✓</div>
      <h2>Réservation confirmée</h2>
      <p><strong>${esc(room.name)}</strong><br>${esc(rangeLabel(b))}<br>au nom de ${esc(b.name)}${b.company ? ` (${esc(b.company)})` : ''}</p>
      <div class="actions">
        <button class="btn btn-teal" id="ics">${icon('cal')} Ajouter à mon agenda</button>
        <button class="btn btn-ghost" id="again">Nouvelle réservation</button>
      </div>
      <div style="text-align:left;margin-top:16px">
        <div class="small"><strong>Lien d'annulation</strong> — conservez-le pour annuler vous-même :</div>
        <div class="copy-row"><input readonly value="${esc(cancelUrl)}" aria-label="Lien d'annulation"><button class="icon-btn" id="copy" aria-label="Copier le lien">${icon('copy')}</button></div>
        <p class="small muted">La réservation est aussi mémorisée sur cet appareil (page Planning › Mes réservations).</p>
      </div></div>`;
    $('#ics', panel).addEventListener('click', () => download(`reservation-${room.slug}.ics`, icsFor(b, room), 'text/calendar'));
    $('#again', panel).addEventListener('click', () => { done = null; selStart = null; renderBook(); });
    $('#copy', panel).addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(cancelUrl); toast('Lien copié.', 'ok'); }
      catch { $('.copy-row input', panel).select(); }
    });
  }

  const renderAll = () => Promise.all([renderStatus(), renderCal(), renderBook()]);
  $('#w-prev', app).addEventListener('click', () => { calWeek = addDays(calWeek, -7); renderCal(); });
  $('#w-next', app).addEventListener('click', () => { calWeek = addDays(calWeek, 7); renderCal(); });
  $('#w-today', app).addEventListener('click', () => { calWeek = startOfWeek(today); renderCal(); });
  await renderAll();
}

/* =========================================================================
   Vue : annulation par lien
   ========================================================================= */
async function viewCancel(app, token) {
  app.innerHTML = `<div class="container" style="max-width:560px"><div class="panel" id="p"><div class="loading">Chargement…</div></div></div>`;
  const p = $('#p', app);
  let b;
  try { b = await api(`bookings/token/${encodeURIComponent(token)}`); }
  catch { p.innerHTML = '<h2>Lien invalide</h2><p>Cette réservation est introuvable.</p><a class="btn btn-teal" href="#/">Voir le planning</a>'; return; }
  const past = b.end_at <= Date.now();
  p.innerHTML = `<h2>Votre réservation</h2>
    <dl class="kv"><dt>Salle</dt><dd><span class="dot" style="--c:${b.room?.color}"></span> ${esc(b.room?.name)}</dd>
    <dt>Quand</dt><dd>${esc(rangeLabel(b))}</dd><dt>Nom</dt><dd>${esc(b.name)}</dd>
    ${b.company ? `<dt>Entreprise</dt><dd>${esc(b.company)}</dd>` : ''}</dl>
    ${b.status !== 'confirmed' ? '<div class="alert alert-warn">Cette réservation est annulée.</div>'
      : past ? '<div class="alert alert-info">Cette réservation est terminée.</div>'
      : '<div class="actions" style="justify-content:flex-start"><button class="btn" id="go">Annuler ma réservation</button></div>'}
    <p style="margin-top:16px"><a href="#/">← Retour au planning</a></p>`;
  $('#go', p)?.addEventListener('click', async (e) => {
    if (!confirm('Confirmer l\'annulation de cette réservation ?')) return;
    e.target.disabled = true;
    try {
      await api('bookings/cancel', { method: 'POST', body: { token } });
      mine.remove(b.id);
      toast('Réservation annulée.', 'ok');
      viewCancel(app, token);
    } catch (ex) { toast(ex.message, 'error'); e.target.disabled = false; }
  });
}

/* =========================================================================
   Vue : administration
   ========================================================================= */
async function viewAdmin(app, tab, query) {
  if (!state.isAdmin) return viewLogin(app);
  const tabs = [['reservations', 'Réservations'], ['nouvelle', 'Réservation admin'], ['salles', 'Salles'], ['qr', 'QR codes']];
  if (!tabs.some(([k]) => k === tab)) tab = 'reservations';
  app.innerHTML = `<section class="hero no-print"><div class="hero-inner"><h1>Administration</h1>
      <p>Salles, réservations, événements et QR codes du Crunch Lab.</p></div></section>
    <div class="container">
      <nav class="admin-tabs">${tabs.map(([k, l]) => `<a href="#/admin/${k}" class="${k === tab ? 'on' : ''}">${l}</a>`).join('')}
        <span class="spacer"></span><button id="logout">Déconnexion</button></nav>
      <div id="admin-body"></div></div>`;
  $('#logout', app).addEventListener('click', async () => {
    await api('admin/logout', { method: 'POST', body: {} });
    state.isAdmin = false; await loadRooms(); location.hash = '#/';
  });
  const body = $('#admin-body', app);
  if (tab === 'reservations') return adminBookings(body);
  if (tab === 'nouvelle') return adminNewBooking(body, query);
  if (tab === 'salles') return adminRooms(body);
  if (tab === 'qr') return adminQr(body);
}

function viewLogin(app) {
  app.innerHTML = `<div class="container"><div class="panel login-box">
    <h2>${icon('lock')} Accès administration</h2>
    <form id="login"><div class="field"><label for="pw">Mot de passe</label>
      <input id="pw" type="password" autocomplete="current-password" required></div>
      <div id="err"></div><button class="btn btn-teal btn-block" type="submit">Se connecter</button></form></div></div>`;
  $('#pw', app).focus();
  $('#login', app).addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('admin/login', { method: 'POST', body: { password: $('#pw', app).value } });
      state.isAdmin = true;
      await loadRooms();
      render();
    } catch (ex) { $('#err', app).innerHTML = `<div class="alert alert-error">${esc(ex.message)}</div>`; }
  });
}

async function adminBookings(el) {
  const now = Date.now();
  const today = startOfDay(new Date());
  el.innerHTML = `<div class="stats" id="stats"></div>
    <div class="filters">
      <div class="field"><label for="f-period">Période</label><select id="f-period">
        <option value="upcoming">À venir</option><option value="today">Aujourd'hui</option><option value="past">Passées</option><option value="all">Toutes</option></select></div>
      <div class="field"><label for="f-status">Statut</label><select id="f-status">
        <option value="confirmed">Confirmées</option><option value="cancelled">Annulées</option><option value="all">Toutes</option></select></div>
      <div class="field"><label for="f-room">Salle</label><select id="f-room"><option value="">Toutes</option>
        ${state.allRooms.map((r) => `<option value="${r.id}">${esc(r.name)}${r.active ? '' : ' (archivée)'}</option>`).join('')}</select></div>
      <div class="field" style="flex:2 1 220px"><label for="f-q">Recherche</label><input id="f-q" type="search" placeholder="Nom, entreprise, e-mail, événement…"></div>
      <button class="btn btn-ghost btn-sm" id="csv" style="min-height:40px">${icon('download')} CSV</button>
    </div>
    <div id="list"><div class="loading">Chargement…</div></div>`;

  const upcoming = await api(`admin/bookings?status=confirmed&from=${now}`);
  const in7 = now + 7 * DAY_MS;
  const todayEnd = addDays(today, 1).getTime();
  const stats = [
    ['Aujourd\'hui', upcoming.filter((b) => b.start_at < todayEnd).length, 'var(--crimson)'],
    ['7 prochains jours', upcoming.filter((b) => b.start_at < in7).length, 'var(--orange)'],
    ['À venir', upcoming.length, 'var(--blue)'],
    ['Événements Crunch Lab', upcoming.filter((b) => b.is_admin).length, 'var(--purple)'],
  ];
  $('#stats', el).innerHTML = stats.map(([l, v, c]) => `<div class="stat" style="--c:${c}"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');

  let rows = [];
  let timer;
  async function load() {
    const p = new URLSearchParams({ status: $('#f-status', el).value });
    const period = $('#f-period', el).value;
    if (period === 'upcoming') p.set('from', Date.now());
    if (period === 'today') { p.set('from', today.getTime()); p.set('to', todayEnd); }
    if (period === 'past') { p.set('to', Date.now()); p.set('order', 'desc'); }
    if (period === 'all') p.set('order', 'desc');
    if ($('#f-room', el).value) p.set('room', $('#f-room', el).value);
    if ($('#f-q', el).value.trim()) p.set('q', $('#f-q', el).value.trim());
    rows = await api(`admin/bookings?${p}`);
    const list = $('#list', el);
    if (!rows.length) { list.innerHTML = '<div class="empty">Aucune réservation ne correspond à ces critères.</div>'; return; }
    list.innerHTML = `<div class="table-wrap"><table class="data"><thead><tr>
      <th>Date</th><th>Horaire</th><th>Salle</th><th>Réservé par</th><th>E-mail</th><th>Statut</th><th></th></tr></thead><tbody>
      ${rows.map((b, i) => { const r = roomById(b.room_id); const multi = !sameDay(b.start_at, b.end_at - 1); return `<tr class="${b.status === 'cancelled' ? 'cancelled' : ''}">
        <td data-l="Date" class="nowrap">${esc(fmtDate(b.start_at, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</td>
        <td data-l="Horaire" class="nowrap">${multi ? `${fmtTime(b.start_at)} → ${esc(fmtDate(b.end_at, { day: 'numeric', month: 'short' }))} ${fmtTime(b.end_at)}` : `${fmtTime(b.start_at)} – ${fmtTime(b.end_at)}`}</td>
        <td data-l="Salle"><span class="dot" style="--c:${r?.color}"></span> ${esc(r?.name || '?')}</td>
        <td data-l="Réservé par">${b.is_admin ? `<span class="badge badge-admin">Admin</span> ${b.title ? `<strong>${esc(b.title)}</strong><br>` : ''}` : ''}${esc(b.name)}${b.company ? `<br><span class="small muted">${esc(b.company)}</span>` : ''}</td>
        <td data-l="E-mail">${b.email ? `<a href="mailto:${esc(b.email)}">${esc(b.email)}</a>` : '<span class="muted">—</span>'}</td>
        <td data-l="Statut">${b.status === 'confirmed' ? '<span class="badge badge-free">Confirmée</span>' : `<span class="badge">Annulée</span>${b.cancel_reason ? `<br><span class="small muted">${esc(b.cancel_reason)}</span>` : ''}`}</td>
        <td class="actions">${b.status === 'confirmed' && b.end_at > Date.now() ? `<button class="btn btn-sm" data-cancel="${i}">${icon('trash')} Annuler</button>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div><p class="small muted">${rows.length} réservation${rows.length > 1 ? 's' : ''}${rows.length >= 1000 ? ' (limité à 1000)' : ''}.</p>`;
    $$('[data-cancel]', list).forEach((btn) => btn.addEventListener('click', () => adminCancel(rows[Number(btn.dataset.cancel)], load)));
  }
  ['#f-period', '#f-status', '#f-room'].forEach((s) => $(s, el).addEventListener('change', load));
  $('#f-q', el).addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 300); });
  $('#csv', el).addEventListener('click', () => {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Salle', 'Début', 'Fin', 'Nom', 'Entreprise', 'E-mail', 'Événement', 'Origine', 'Statut', 'Motif annulation'].map(q).join(';')];
    for (const b of rows) lines.push([roomById(b.room_id)?.name, toLocalInput(b.start_at).replace('T', ' '), toLocalInput(b.end_at).replace('T', ' '), b.name, b.company, b.email, b.title, b.is_admin ? 'Admin' : 'Public', b.status === 'confirmed' ? 'Confirmée' : 'Annulée', b.cancel_reason].map(q).join(';'));
    download(`crunchroom-reservations-${ymd(new Date())}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  });
  await load();
}

function adminNewBooking(el, query) {
  const rooms = state.rooms;
  const preRoom = Number(query.get('salle')) || rooms[0]?.id;
  let start = Number(query.get('debut'));
  if (!start) { const d = new Date(); d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0); start = d.getTime(); }
  const end = start + 60 * MIN;
  el.innerHTML = `<div class="panel" style="max-width:760px">
    <h2>Réservation administrateur</h2>
    <p class="muted small">Sans limite de date ni de durée, sur toutes les salles (y compris celles réservées à l'administration). Idéal pour bloquer une salle pour un événement.</p>
    <form id="adm-form">
      <div class="form-row two">
        <div class="field"><label for="a-room">Salle</label><select id="a-room">${rooms.map((r) => `<option value="${r.id}" ${r.id === preRoom ? 'selected' : ''}>${esc(r.name)} (${r.capacity} pl.)</option>`).join('')}</select></div>
        <div class="field"><label for="a-title">Événement / objet</label><input id="a-title" maxlength="120" placeholder="Ex. : Hackathon, Atelier, Fermeture…"></div>
      </div>
      <div class="form-row two">
        <div class="field"><label for="a-start">Début</label><input id="a-start" type="datetime-local" step="300" value="${toLocalInput(start)}" required></div>
        <div class="field"><label for="a-end">Fin</label><input id="a-end" type="datetime-local" step="300" value="${toLocalInput(end)}" required></div>
      </div>
      <div class="chips" style="margin:-4px 0 14px">
        <button type="button" class="chip" data-quick="1h">+1 h</button>
        <button type="button" class="chip" data-quick="half-am">Matinée</button>
        <button type="button" class="chip" data-quick="half-pm">Après-midi</button>
        <button type="button" class="chip" data-quick="day">Journée (${esc(state.config.openTime)}–${esc(state.config.closeTime)})</button>
        <button type="button" class="chip" data-quick="week">Semaine entière</button>
      </div>
      <div class="form-row three">
        <div class="field"><label for="a-name">Responsable <span class="req">*</span></label><input id="a-name" maxlength="80" required value="UTBM Innovation Crunch Lab"></div>
        <div class="field"><label for="a-company">Entreprise</label><input id="a-company" maxlength="80"></div>
        <div class="field"><label for="a-email">E-mail</label><input id="a-email" type="email" maxlength="120"></div>
      </div>
      <label class="check"><input type="checkbox" id="a-force"> <span><strong>Réservation forcée</strong><br><span class="small muted">Annule automatiquement les réservations en conflit sur ce créneau (vous pourrez prévenir les personnes concernées par e-mail).</span></span></label>
      <div id="a-msg"></div>
      <button class="btn" type="submit">${icon('plus')} Créer la réservation</button>
    </form></div>`;

  const sIn = $('#a-start', el), eIn = $('#a-end', el);
  $$('[data-quick]', el).forEach((b) => b.addEventListener('click', () => {
    const s = new Date(sIn.value || Date.now());
    const day = startOfDay(s);
    const k = b.dataset.quick;
    if (k === '1h') { eIn.value = toLocalInput(new Date(eIn.value || s).getTime() + 60 * MIN); return; }
    if (k === 'half-am') { sIn.value = toLocalInput(atMinutes(day, state.open)); eIn.value = toLocalInput(atMinutes(day, 12 * 60)); }
    if (k === 'half-pm') { sIn.value = toLocalInput(atMinutes(day, 13 * 60 + 30)); eIn.value = toLocalInput(atMinutes(day, state.close)); }
    if (k === 'day') { sIn.value = toLocalInput(atMinutes(day, state.open)); eIn.value = toLocalInput(atMinutes(day, state.close)); }
    if (k === 'week') { const ws = startOfWeek(day); sIn.value = toLocalInput(atMinutes(ws, state.open)); eIn.value = toLocalInput(atMinutes(addDays(ws, 4), state.close)); }
  }));

  const submit = async (force) => {
    const msg = $('#a-msg', el);
    const body = {
      room_id: Number($('#a-room', el).value), start_at: new Date(sIn.value).getTime(), end_at: new Date(eIn.value).getTime(),
      title: $('#a-title', el).value, name: $('#a-name', el).value, company: $('#a-company', el).value, email: $('#a-email', el).value,
      force: force || $('#a-force', el).checked,
    };
    if (!Number.isFinite(body.start_at) || !Number.isFinite(body.end_at)) { msg.innerHTML = '<div class="alert alert-error">Dates invalides.</div>'; return; }
    try {
      const res = await api('admin/bookings', { method: 'POST', body });
      const room = roomById(res.booking.room_id);
      const mailto = cancelMailto(res.cancelled, `le créneau est réservé pour ${res.booking.title ? `« ${res.booking.title} »` : 'un événement du Crunch Lab'}.`);
      msg.innerHTML = `<div class="alert alert-success"><strong>Réservation créée</strong> — ${esc(room.name)}, ${esc(rangeLabel(res.booking))}.</div>
        ${res.cancelled.length ? `<div class="alert alert-warn"><strong>${res.cancelled.length} réservation${res.cancelled.length > 1 ? 's ont été annulées' : ' a été annulée'} :</strong>
          <ul>${res.cancelled.map((c) => `<li>${esc(c.name)}${c.company ? ` (${esc(c.company)})` : ''} · ${esc(rangeLabel(c))}${c.email ? ` · <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}</li>`).join('')}</ul>
          ${mailto ? `<a class="btn btn-blue btn-sm" href="${esc(mailto)}">${icon('mail')} Prévenir les personnes concernées</a>` : ''}</div>` : ''}
        <p><a href="#/?date=${ymd(res.booking.start_at)}">Voir dans le planning →</a></p>`;
      $('#a-force', el).checked = false;
    } catch (ex) {
      if (ex.status === 409) {
        const c = ex.data.conflicts || [];
        msg.innerHTML = `<div class="alert alert-warn"><strong>Conflit avec ${c.length} réservation${c.length > 1 ? 's' : ''} :</strong>
          <ul>${c.map((b) => `<li>${esc(bookingLabel(b))}${b.company ? ` (${esc(b.company)})` : ''} · ${esc(rangeLabel(b))}</li>`).join('')}</ul>
          <button type="button" class="btn btn-sm" id="force-now">Forcer et annuler ${c.length > 1 ? 'ces réservations' : 'cette réservation'}</button></div>`;
        $('#force-now', msg).addEventListener('click', () => submit(true));
      } else msg.innerHTML = `<div class="alert alert-error">${esc(ex.message)}</div>`;
    }
  };
  $('#adm-form', el).addEventListener('submit', (e) => { e.preventDefault(); submit(false); });
}

const PALETTE = ['#005357', '#d40e41', '#f39200', '#2f5aae', '#9463ae', '#da322b', '#704b83', '#1f8a4c', '#7a7a7a'];

async function adminRooms(el) {
  const rooms = await api('rooms?all=1');
  state.allRooms = rooms;
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
      <h2 class="section-title" style="margin:0">Salles</h2>
      <button class="btn btn-teal" id="add">${icon('plus')} Ajouter une salle</button></div>
    <div class="table-wrap"><table class="data"><thead><tr><th>Salle</th><th>Places</th><th>Accès</th><th>Ordre</th><th>Lien QR</th><th></th></tr></thead><tbody>
    ${rooms.map((r, i) => `<tr class="${r.active ? '' : 'cancelled'}">
      <td data-l="Salle"><span class="dot" style="--c:${r.color}"></span> <strong>${esc(r.name)}</strong>${r.active ? '' : ' <span class="badge">Archivée</span>'}<br><span class="small muted">${esc(r.description)}</span></td>
      <td data-l="Places">${r.capacity}</td>
      <td data-l="Accès">${r.admin_only ? '<span class="badge badge-admin">Admin uniquement</span>' : '<span class="badge badge-free">Public</span>'}</td>
      <td data-l="Ordre">${r.position}</td>
      <td data-l="Lien QR"><code class="small">#/salle/${esc(r.slug)}</code></td>
      <td class="actions"><button class="btn btn-ghost btn-sm" data-edit="${i}">${icon('edit')} Modifier</button>
        ${r.active ? `<button class="btn btn-grey btn-sm" data-del="${i}">${icon('trash')}</button>` : `<button class="btn btn-teal btn-sm" data-restore="${i}">Réactiver</button>`}</td></tr>`).join('')}
    </tbody></table></div>`;
  const reload = async () => { await loadRooms(); adminRooms(el); };
  $('#add', el).addEventListener('click', () => roomForm(null, reload));
  $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => roomForm(rooms[Number(b.dataset.edit)], reload)));
  $$('[data-restore]', el).forEach((b) => b.addEventListener('click', async () => {
    await api(`admin/rooms/${rooms[Number(b.dataset.restore)].id}`, { method: 'PUT', body: { active: true } });
    toast('Salle réactivée.', 'ok'); reload();
  }));
  $$('[data-del]', el).forEach((b) => b.addEventListener('click', async () => {
    const r = rooms[Number(b.dataset.del)];
    if (!confirm(`Retirer la salle « ${r.name} » ?\nSi elle a des réservations, elle sera archivée (historique conservé).`)) return;
    try { const res = await api(`admin/rooms/${r.id}`, { method: 'DELETE', body: {} }); toast(res.archived ? 'Salle archivée.' : 'Salle supprimée.', 'ok'); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }));
}

function roomForm(room, onSaved) {
  const r = room || { name: '', slug: '', capacity: 4, color: PALETTE[3], description: '', equipment: '', admin_only: false, active: true, position: '' };
  const m = openModal(`<h2>${room ? 'Modifier la salle' : 'Nouvelle salle'}</h2>
    <form id="rf">
      <div class="form-row two">
        <div class="field"><label for="r-name">Nom <span class="req">*</span></label><input id="r-name" required maxlength="80" value="${esc(r.name)}"></div>
        <div class="field"><label for="r-cap">Nombre de places max <span class="req">*</span></label><input id="r-cap" type="number" min="1" max="10000" required value="${r.capacity}"></div>
      </div>
      <div class="form-row two">
        <div class="field"><label for="r-slug">Identifiant d'URL</label><input id="r-slug" maxlength="60" value="${esc(r.slug)}" placeholder="généré depuis le nom">
          <span class="hint">Utilisé dans le QR code : changer l'identifiant invalide les QR déjà imprimés.</span></div>
        <div class="field"><label for="r-pos">Ordre d'affichage</label><input id="r-pos" type="number" value="${esc(r.position)}"></div>
      </div>
      <div class="field"><label>Couleur</label>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input id="r-color" type="color" value="${esc(r.color)}">
        ${PALETTE.map((c) => `<button type="button" class="icon-btn" data-c="${c}" style="background:${c};border-color:${c}" aria-label="Couleur ${c}"></button>`).join('')}</div></div>
      <div class="field"><label for="r-desc">Description</label><textarea id="r-desc" maxlength="1000">${esc(r.description)}</textarea></div>
      <div class="field"><label for="r-eq">Équipements</label><input id="r-eq" maxlength="1000" value="${esc(r.equipment)}" placeholder="Écran, visio, tableau blanc…"></div>
      <label class="check"><input type="checkbox" id="r-admin" ${r.admin_only ? 'checked' : ''}> <span><strong>Réservable uniquement par l'administration</strong><br><span class="small muted">Le planning reste consultable par tous.</span></span></label>
      <label class="check"><input type="checkbox" id="r-active" ${r.active ? 'checked' : ''}> <span>Salle active (visible et réservable)</span></label>
      <div id="r-err"></div>
      <div class="actions"><button type="button" class="btn btn-grey" data-close>Annuler</button><button class="btn btn-teal" type="submit">Enregistrer</button></div>
    </form>`);
  $$('[data-c]', m.el).forEach((b) => b.addEventListener('click', () => { $('#r-color', m.el).value = b.dataset.c; }));
  $('#rf', m.el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = {
      name: $('#r-name', m.el).value, capacity: Number($('#r-cap', m.el).value), color: $('#r-color', m.el).value,
      description: $('#r-desc', m.el).value, equipment: $('#r-eq', m.el).value,
      admin_only: $('#r-admin', m.el).checked, active: $('#r-active', m.el).checked,
    };
    if ($('#r-slug', m.el).value.trim() || room) body.slug = $('#r-slug', m.el).value.trim() || body.name;
    if ($('#r-pos', m.el).value !== '') body.position = Number($('#r-pos', m.el).value);
    try {
      await api(room ? `admin/rooms/${room.id}` : 'admin/rooms', { method: room ? 'PUT' : 'POST', body });
      m.close(); toast('Salle enregistrée.', 'ok'); onSaved();
    } catch (ex) { $('#r-err', m.el).innerHTML = `<div class="alert alert-error">${esc(ex.message)}</div>`; }
  });
}

function adminQr(el) {
  const base = appBaseUrl();
  const items = [
    { slug: 'planning', name: 'Planning des salles', sub: 'Toutes les salles du Crunch Lab', cta: 'Scannez pour réserver', color: '#005357', url: `${base}#/` },
    ...state.rooms.map((r) => ({ slug: r.slug, name: r.name, sub: `${r.capacity} place${r.capacity > 1 ? 's' : ''}`, color: r.color,
      cta: r.admin_only ? 'Scannez pour voir le planning' : 'Scannez pour réserver', url: `${base}#/salle/${r.slug}` })),
  ];
  el.innerHTML = `<div class="panel no-print" style="margin-bottom:16px">
      <div class="filters" style="margin:0">
        <div class="field" style="flex:3 1 300px"><label for="q-base">Adresse publique de l'application</label>
          <input id="q-base" type="url" value="${esc(base)}"><span class="hint">Les QR codes pointent vers cette adresse. Vérifiez-la avant d'imprimer.</span></div>
        <button class="btn btn-teal" id="q-print-all" style="align-self:center">${icon('print')} Imprimer toutes les affiches</button>
      </div></div>
    <div class="qr-grid">${items.map((it, i) => `<div class="qr-card" data-i="${i}">
      <div class="qr-print" style="--c:${it.color}">
        <div class="qr-brand">CRUNCH<span>ROOM</span></div>
        <div class="small muted">UTBM Innovation Crunch Lab</div>
        <h3>${esc(it.name)}</h3><div class="qr-sub">${esc(it.sub)}</div>
        <div class="qr-img">${qrSvg(it.url)}</div>
        <div class="qr-cta">${esc(it.cta)}</div>
        <div class="qr-url">${esc(it.url)}</div>
      </div>
      <div class="qr-actions">
        <button class="btn btn-ghost btn-sm" data-png="${i}">${icon('download')} PNG</button>
        <button class="btn btn-ghost btn-sm" data-svg="${i}">${icon('download')} SVG</button>
        <button class="btn btn-teal btn-sm" data-print="${i}">${icon('print')} Imprimer</button>
      </div></div>`).join('')}</div>`;

  $('#q-base', el).addEventListener('change', (e) => {
    let v = e.target.value.trim();
    if (v && !/[/#]$/.test(v)) v += '/';
    store.set('crunchroom.baseUrl', v === location.origin + location.pathname ? '' : v);
    adminQr(el);
  });
  $$('[data-png]', el).forEach((b) => b.addEventListener('click', async () => { const it = items[Number(b.dataset.png)]; download(`qr-crunchroom-${it.slug}.png`, await qrPng(it.url)); }));
  $$('[data-svg]', el).forEach((b) => b.addEventListener('click', () => { const it = items[Number(b.dataset.svg)]; download(`qr-crunchroom-${it.slug}.svg`, qrSvg(it.url), 'image/svg+xml'); }));
  $$('[data-print]', el).forEach((b) => b.addEventListener('click', () => {
    const card = b.closest('.qr-card');
    document.body.classList.add('print-one'); card.classList.add('printing');
    const clean = () => { document.body.classList.remove('print-one'); card.classList.remove('printing'); removeEventListener('afterprint', clean); };
    addEventListener('afterprint', clean);
    window.print();
  }));
  $('#q-print-all', el).addEventListener('click', () => window.print());
}

function viewNotFound(app, msg = 'Cette page n\'existe pas.') {
  app.innerHTML = `<div class="container"><div class="empty"><h2>Oups</h2><p>${esc(msg)}</p><a class="btn btn-teal" href="#/">Voir le planning</a></div></div>`;
}

/* =========================================================================
   Routeur
   ========================================================================= */
let lastPath = null;
async function render() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [p, qs] = raw.split('?');
  const parts = p.split('/').filter(Boolean);
  const query = new URLSearchParams(qs || '');
  const app = $('#app');
  const section = !parts.length ? 'planning' : parts[0] === 'salle' ? 'salles' : parts[0];
  $$('.mainnav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === section));
  if (p !== lastPath) { window.scrollTo(0, 0); lastPath = p; }
  try {
    if (!parts.length) await viewPlanning(app, query);
    else if (parts[0] === 'salles') await viewRooms(app);
    else if (parts[0] === 'salle') await viewRoom(app, decodeURIComponent(parts[1] || ''), query);
    else if (parts[0] === 'annuler') await viewCancel(app, decodeURIComponent(parts[1] || ''));
    else if (parts[0] === 'admin') await viewAdmin(app, parts[1] || 'reservations', query);
    else viewNotFound(app);
  } catch (e) {
    console.error(e);
    if (e.status === 401) { state.isAdmin = false; return render(); }
    app.innerHTML = `<div class="container"><div class="alert alert-error">Impossible de charger la page : ${esc(e.message)}</div>
      <button class="btn btn-teal" onclick="location.reload()">Réessayer</button></div>`;
  }
}

async function init() {
  try {
    state.config = await api('config');
  } catch (e) {
    $('#app').innerHTML = `<div class="container"><div class="alert alert-error">Le service de réservation est injoignable. Réessayez dans un instant.</div></div>`;
    return;
  }
  state.isAdmin = state.config.isAdmin;
  state.open = hm2min(state.config.openTime) ?? 480;
  state.close = hm2min(state.config.closeTime) ?? 1200;
  await loadRooms();
  addEventListener('hashchange', render);
  render();
  // Rafraîchit l'indicateur « maintenant » et les statuts toutes les 5 minutes sur les écrans laissés ouverts
  setInterval(() => {
    const h = location.hash;
    const passive = h === '' || h === '#/' || h.startsWith('#/?') || h === '#/salles';
    if (passive && !document.hidden && !$('.modal-backdrop')) render();
  }, 5 * 60_000);
}

init();
