/* NEO Tracker - near-Earth asteroids from NASA NeoWs.
 * Vanilla JS modules, no build step. Data: https://api.nasa.gov (NeoWs feed endpoint).
 */
import { createScene } from './scene.js';
import { fetchNeo, renderOrbitPanel } from './orbit.js';

const API = 'https://api.nasa.gov/neo/rest/v1/feed';
// NASA api.nasa.gov key (free, public data only, 1000 req/h). It is visible to anyone in the browser by design:
// if it ever gets rate-limited, the app falls back to the public DEMO_KEY.
const API_KEY = 'GrhDnPBWNTjDLpKpHj9J9NwhgKtJLPHDKdQRQktK';
const FALLBACK_KEY = 'DEMO_KEY';
const CACHE_TTL = 60 * 60 * 1000; // 1 hour
const DAY_MS = 86400000;

const $ = (id) => document.getElementById(id);
const el = {
  start: $('start-date'), endLabel: $('end-date-label'),
  prev: $('prev-week'), next: $('next-week'), today: $('today-btn'),
  search: $('search'), onlyHz: $('only-hazard'),
  dot: $('status-dot'), status: $('status-text'), error: $('error-box'),
  chart: $('chart'), tooltip: $('tooltip'), wrap: $('chart-wrap'),
  tbody: document.querySelector('#neo-table tbody'), rowCount: $('row-count'),
  hud: $('hud'), sizeScale: $('size-scale'),
};

const state = {
  start: todayISO(),
  rows: [],
  byId: new Map(),
  sort: { key: 'time', dir: 1 },
  query: '',
  onlyHz: false,
  loading: false,
  selected: null,
};

/* ---------- helpers ---------- */
function todayISO() { return toISO(new Date()); }
function toISO(d) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return toISO(new Date(y, m - 1, d + n));
}
function startMs() {
  const [y, m, d] = state.start.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}
const nf0 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const fmtDate = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtLong = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const fmtDay = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric' });
const fmtShort = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (/^https:\/\//.test(u) ? u : '#');
const cleanName = (n) => n.trim().replace(/^\((.*)\)$/, '$1');
const fmtLD = (ld) => (ld < 10 ? nf2.format(ld) : nf1.format(ld));

/** Real-world size references (metres) to make diameters tangible. */
const SIZE_REFS = [
  { m: 4.5, name: "un'auto", ico: '🚗' },
  { m: 12, name: 'un autobus', ico: '🚌', minor: true },
  { m: 20, name: 'meteora di Čeljabinsk (2013)', ico: '☄️', minor: true },
  { m: 56, name: 'la Torre di Pisa', ico: '🗼', minor: true },
  { m: 105, name: 'un campo da calcio', ico: '⚽' },
  { m: 140, name: 'soglia "pericoloso"', ico: '⚠️', pha: true },
  { m: 189, name: 'il Colosseo (lunghezza)', ico: '🏛️', noScale: true },
  { m: 330, name: 'la Torre Eiffel', ico: '🗼' },
  { m: 828, name: 'il Burj Khalifa', ico: '🏙️' },
];
function sizeCompare(d) {
  const refs = SIZE_REFS.filter((r) => !r.pha);
  let best = refs[0];
  for (const r of refs) if (Math.abs(Math.log(d / r.m)) < Math.abs(Math.log(d / best.m))) best = r;
  const ratio = d / best.m;
  if (ratio > 1.3) return `circa ${nf1.format(ratio)} volte ${best.name}`;
  if (ratio < 0.77) return `circa ${nf0.format(ratio * 100)}% di ${best.name}`;
  return `circa grande come ${best.name}`;
}

/* ---------- data ---------- */
async function fetchWeek(start) {
  const end = addDays(start, 6); // NeoWs allows max 7 days per request
  const cacheKey = `neo_${start}_${end}`;
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
    if (cached && Date.now() - cached.t < CACHE_TTL) return { data: cached.d, fromCache: true };
  } catch { /* ignore broken cache */ }

  const url = (key) => `${API}?start_date=${start}&end_date=${end}&api_key=${encodeURIComponent(key)}`;
  let res = await fetch(url(API_KEY));
  if ((res.status === 429 || res.status === 403) && API_KEY !== FALLBACK_KEY) res = await fetch(url(FALLBACK_KEY));
  if (!res.ok) {
    if (res.status === 429) throw new Error('Troppe richieste ai server NASA in questo momento (limite della chiave pubblica). Riprova tra qualche minuto.');
    throw new Error(`Il server NASA ha risposto con un errore (HTTP ${res.status}). Riprova più tardi.`);
  }
  const data = await res.json();
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('neo_2')).forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), d: data }));
  } catch { /* quota exceeded: fine */ }
  return { data, fromCache: false };
}

/** Flatten the NeoWs feed into one row per close approach. */
function normalize(feed) {
  const rows = [];
  for (const list of Object.values(feed.near_earth_objects || {})) {
    for (const neo of list) {
      const ca = (neo.close_approach_data || [])[0];
      if (!ca) continue;
      const m = neo.estimated_diameter?.meters || {};
      const dMin = Number(m.estimated_diameter_min) || 0;
      const dMax = Number(m.estimated_diameter_max) || 0;
      rows.push({
        id: String(neo.id),
        name: cleanName(String(neo.name)),
        url: safeUrl(String(neo.nasa_jpl_url || '')),
        time: Number(ca.epoch_date_close_approach),
        dMin, dMax,
        diam: (dMin + dMax) / 2,
        speed: parseFloat(ca.relative_velocity.kilometers_per_second),
        km: parseFloat(ca.miss_distance.kilometers),
        ld: parseFloat(ca.miss_distance.lunar),
        hazard: neo.is_potentially_hazardous_asteroid === true,
        sentry: neo.is_sentry_object === true,
      });
    }
  }
  return rows;
}

function filtered() {
  const q = state.query.toLowerCase();
  return state.rows.filter((r) => (!state.onlyHz || r.hazard) && (!q || r.name.toLowerCase().includes(q)));
}

/* ---------- 3D scene ---------- */
const scene = createScene($('scene'), {
  onSelect: (id) => select(id, { from: 'scene' }),
  onHover: (id) => {
    const r = state.byId.get(id);
    return r ? `<strong>${esc(r.name)}</strong><span>${fmtLD(r.ld)} LD, ~${nf0.format(r.diam)} m, ${nf1.format(r.speed)} km/s</span>` : '';
  },
});
if (!scene) $('scene-fallback').hidden = false;

$('zoom-in').addEventListener('click', () => scene?.zoom(0.8));
$('zoom-out').addEventListener('click', () => scene?.zoom(1.25));
$('view-top').addEventListener('click', () => scene?.topView());
const spinBtn = $('spin');
if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) spinBtn.setAttribute('aria-pressed', 'false');
spinBtn.addEventListener('click', () => {
  const on = spinBtn.getAttribute('aria-pressed') !== 'true';
  spinBtn.setAttribute('aria-pressed', String(on));
  scene?.setSpin(on);
});
$('scene').addEventListener('spinchange', (e) => spinBtn.setAttribute('aria-pressed', String(e.detail)));

function pickLabels() {
  const vis = filtered();
  const picks = [];
  if (vis.length) {
    const c = vis.reduce((a, b) => (b.ld < a.ld ? b : a));
    picks.push({ id: c.id, text: `${c.name} (il più vicino)`, cls: c.hazard ? 'hz' : '' });
    const big = vis.reduce((a, b) => (b.diam > a.diam ? b : a));
    if (big !== c) picks.push({ id: big.id, text: `${big.name} (il più grande)`, cls: big.hazard ? 'hz' : '' });
  }
  return picks;
}

/* ---------- HUD (selected asteroid) ---------- */
function renderHud() {
  const r = state.byId.get(state.selected);
  if (!r) {
    el.hud.innerHTML = `<p class="hud-empty">${state.loading ? 'Caricamento dati NASA...' : 'Seleziona un asteroide nella mappa o nell\'elenco.'}</p>`;
    return;
  }
  const kmh = r.speed * 3600;
  const romaMilano = 477 / r.speed; // seconds
  const closer = r.ld < 1 ? 'più vicino della Luna!' : `${nf1.format(r.ld)} volte la distanza della Luna`;
  el.hud.innerHTML = `
    <div class="hud-head">
      <p class="hud-title">${esc(r.name)}</p>
      <div class="hud-tags">${r.hazard ? '<span class="tag hz">⚠ Pericoloso</span>' : '<span class="tag ok">Non pericoloso</span>'}${r.sentry ? '<span class="tag sentry">Sentry</span>' : ''}</div>
    </div>
    <p class="hud-when">Passaggio: ${esc(fmtLong.format(new Date(r.time)))}</p>
    <div class="hud-grid">
      <div class="hud-cell wide">
        <p class="hud-k">Distanza minima</p>
        <p class="hud-v">${fmtLD(r.ld)} <small>LD</small> <small>(${nf0.format(r.km)} km)</small></p>
        <p class="hud-x">${closer}</p>
        <div class="hud-bar${r.hazard ? ' hz' : ''}" aria-hidden="true"><i></i><b title="Luna"></b></div>
      </div>
      <div class="hud-cell">
        <p class="hud-k">Diametro</p>
        <p class="hud-v">${nf0.format(r.dMin)}-${nf0.format(r.dMax)} <small>m</small></p>
        <p class="hud-x">${esc(sizeCompare(r.diam))}</p>
      </div>
      <div class="hud-cell">
        <p class="hud-k">Velocità</p>
        <p class="hud-v">${nf1.format(r.speed)} <small>km/s</small></p>
        <p class="hud-x">${nf0.format(kmh)} km/h, Roma-Milano in ${nf0.format(romaMilano)} s</p>
      </div>
    </div>
    <div class="hud-links"><a class="hud-link" href="#orbita">Orbita e perché ${r.hazard ? 'è' : 'non è'} pericoloso</a><a class="hud-link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Scheda JPL</a></div>`;
  // set widths via CSSOM (allowed by the CSP, unlike inline style attributes)
  const pct = Math.min(100, (Math.log10(1 + r.ld) / Math.log10(201)) * 100);
  el.hud.querySelector('.hud-bar i').style.width = `${pct.toFixed(1)}%`;
  el.hud.querySelector('.hud-bar b').style.left = `${((Math.log10(2) / Math.log10(201)) * 100).toFixed(1)}%`;
}

let orbitReq = 0;
async function renderOrbit() {
  const body = $('orbit-body');
  const r = state.byId.get(state.selected);
  if (!r) { body.innerHTML = `<p class="dim">${state.loading ? 'Caricamento...' : "Seleziona un asteroide nella mappa o nell'elenco."}</p>`; return; }
  const req = ++orbitReq;
  $('orbit-title').textContent = `Orbita di ${r.name}`;
  body.classList.add('loading');
  try {
    const d = await fetchNeo(r.id, [API_KEY, FALLBACK_KEY]);
    if (req !== orbitReq) return;
    renderOrbitPanel(body, r, d);
  } catch {
    if (req !== orbitReq) return;
    body.innerHTML = '<p class="dim">Non è stato possibile scaricare i dati orbitali in questo momento. Riprova tra poco.</p>';
  } finally {
    if (req === orbitReq) body.classList.remove('loading');
  }
}

function select(id, { from } = {}) {
  state.selected = id;
  if (from !== 'scene') scene?.select(id);
  renderHud();
  renderOrbit();
  el.tbody.querySelectorAll('tr.selected').forEach((tr) => tr.classList.remove('selected'));
  el.tbody.querySelector(`tr[data-id="${CSS.escape(id)}"]`)?.classList.add('selected');
}

/* ---------- stats ---------- */
function setStat(id, value, sub) {
  $(id).textContent = value;
  $(id + '-sub').textContent = sub || ' ';
}
function renderStats() {
  const rows = state.rows;
  if (!rows.length) {
    ['s-total', 's-hazard', 's-closest', 's-largest', 's-fastest'].forEach((id) => setStat(id, '-'));
    return;
  }
  const hz = rows.filter((r) => r.hazard);
  const closest = rows.reduce((a, b) => (b.ld < a.ld ? b : a));
  const largest = rows.reduce((a, b) => (b.diam > a.diam ? b : a));
  const fastest = rows.reduce((a, b) => (b.speed > a.speed ? b : a));
  setStat('s-total', nf0.format(rows.length), `in 7 giorni, circa ${nf1.format(rows.length / 7)} al giorno`);
  setStat('s-hazard', nf0.format(hz.length), hz.length ? `${Math.round((hz.length / rows.length) * 100)}% del totale` : 'nessuno questa settimana');
  setStat('s-closest', `${fmtLD(closest.ld)} LD`, `${closest.name}, ${nf0.format(closest.km)} km`);
  setStat('s-largest', `~${nf0.format(largest.diam)} m`, `${largest.name}`);
  setStat('s-fastest', `${nf1.format(fastest.speed)} km/s`, `${fastest.name}, ${nf0.format(fastest.speed * 3600)} km/h`);
}

/* ---------- size scale (legend) ---------- */
function renderSizeScale() {
  const lo = Math.log10(2), hi = Math.log10(1500);
  const x = (m) => `${((Math.log10(Math.min(Math.max(m, 2), 1500)) - lo) / (hi - lo)) * 100}%`;
  const frag = document.createDocumentFragment();
  const axis = document.createElement('div');
  axis.className = 'axis';
  frag.appendChild(axis);
  for (const r of SIZE_REFS.filter((x) => !x.noScale)) {
    const d = document.createElement('div');
    d.className = `ref${r.pha ? ' pha' : ''}${r.minor ? ' minor' : ''}`;
    d.innerHTML = `<div class="ref-ico">${r.ico}</div><div class="ref-name">${esc(r.name)}</div><div class="ref-m">${nf0.format(r.m)} m</div>`;
    d.style.left = x(r.m);
    frag.appendChild(d);
  }
  for (const r of state.rows) {
    const t = document.createElement('span');
    t.className = `neo-tick${r.hazard ? ' hz' : ''}`;
    t.title = `${r.name}, circa ${nf0.format(r.diam)} m`;
    t.style.left = x(r.diam);
    frag.appendChild(t);
  }
  el.sizeScale.replaceChildren(frag);
}

/* ---------- 2D chart (hand-rolled SVG) ---------- */
const SVGNS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, parent) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

function renderChart() {
  const root = el.chart;
  root.replaceChildren();
  const W = root.clientWidth || 900;
  const H = root.clientHeight || 380;
  const M = { t: 16, r: 18, b: 34, l: W < 500 ? 46 : 56 };
  const iw = W - M.l - M.r, ih = H - M.t - M.b;
  root.setAttribute('viewBox', `0 0 ${W} ${H}`);

  const t0 = startMs();
  const t1 = t0 + 7 * DAY_MS;
  const x = (t) => M.l + ((t - t0) / (t1 - t0)) * iw;

  const all = state.rows;
  const visible = new Set(filtered().map((r) => r.id));
  const lds = all.map((r) => r.ld).filter((v) => v > 0);
  const lo = Math.pow(10, Math.floor(Math.log10(Math.min(0.5, ...(lds.length ? lds : [0.5])))));
  const hi = Math.pow(10, Math.ceil(Math.log10(Math.max(2, ...(lds.length ? lds : [2])))));
  const y = (v) => M.t + ih - ((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * ih;
  const maxD = Math.max(50, ...all.map((r) => r.diam));
  const rad = (d) => 3 + Math.sqrt(d / maxD) * Math.min(14, iw / 55);
  const narrow = iw / 7 < 64;

  const g = svg('g', {}, root);
  const axisX = svg('g', { class: 'axis' }, g);
  for (let i = 0; i < 7; i++) {
    const a = t0 + i * DAY_MS;
    if (i % 2 === 0) svg('rect', { class: 'day-band', x: x(a), y: M.t, width: iw / 7, height: ih }, g);
    const t = svg('text', { x: x(a + DAY_MS / 2), y: H - 10, 'text-anchor': 'middle' }, axisX);
    t.textContent = narrow ? String(new Date(a).getDate()) : fmtDay.format(new Date(a));
  }
  const grid = svg('g', { class: 'grid' }, g);
  const axisY = svg('g', { class: 'axis' }, g);
  for (let v = lo; v <= hi * 1.0001; v *= 10) {
    svg('line', { x1: M.l, x2: M.l + iw, y1: y(v), y2: y(v) }, grid);
    const t = svg('text', { x: M.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, axisY);
    t.textContent = v >= 1 ? nf0.format(v) : String(v).replace('.', ',');
  }
  const yl = svg('text', { x: 12, y: M.t + ih / 2, transform: `rotate(-90 12 ${M.t + ih / 2})`, 'text-anchor': 'middle' }, axisY);
  yl.textContent = 'distanza (LD, scala log)';
  const moon = svg('g', { class: 'moon' }, g);
  svg('line', { x1: M.l, x2: M.l + iw, y1: y(1), y2: y(1) }, moon);
  const mt = svg('text', { x: M.l + iw - 4, y: y(1) - 6, 'text-anchor': 'end' }, moon);
  mt.textContent = 'orbita della Luna';

  if (!all.length) {
    const e = svg('text', { class: 'empty', x: M.l + iw / 2, y: M.t + ih / 2, 'text-anchor': 'middle' }, g);
    e.textContent = state.loading ? 'caricamento dati NASA...' : 'nessun dato';
    return;
  }

  const sorted = [...all].sort((a, b) => (a.hazard - b.hazard) || (b.diam - a.diam));
  const dots = svg('g', {}, g);
  for (const r of sorted) {
    const cx = x(r.time), cy = y(Math.max(r.ld, lo)), rr = rad(r.diam);
    const on = visible.has(r.id);
    const n = svg('g', { class: `neo ${r.hazard ? 'hz' : 'safe'}${on ? '' : ' dimmed'}`, tabindex: on ? 0 : -1, role: 'button', 'aria-label': `${r.name}, ${fmtLD(r.ld)} LD` }, dots);
    if (r.hazard) svg('circle', { class: 'ring', cx, cy, r: rr + 3.5 }, n);
    svg('circle', { class: 'mark', cx, cy, r: rr }, n);
    svg('circle', { cx, cy, r: Math.max(rr + 6, 12), fill: 'transparent' }, n);
    n.addEventListener('mouseenter', () => showTip(r, cx, cy, n));
    n.addEventListener('focus', () => showTip(r, cx, cy, n));
    n.addEventListener('mouseleave', hideTip);
    n.addEventListener('blur', hideTip);
    n.addEventListener('click', () => { select(r.id); $('scena').scrollIntoView({ behavior: 'smooth' }); });
  }

  const labels = svg('g', { class: 'label' }, g);
  for (const p of pickLabels()) {
    const r = state.byId.get(p.id);
    const cx = x(r.time), cy = y(Math.max(r.ld, lo)), rr = rad(r.diam);
    const right = cx < M.l + iw * 0.7;
    const t = svg('text', { x: cx + (right ? rr + 8 : -rr - 8), y: cy + 4, 'text-anchor': right ? 'start' : 'end' }, labels);
    t.textContent = r.name;
  }
}

function showTip(r, cx, cy, node) {
  node.classList.add('active');
  el.tooltip.innerHTML = `
    <p class="tt-name">${esc(r.name)}${r.hazard ? ' <span class="tag hz">⚠ pericoloso</span>' : ''}</p>
    <dl>
      <dt>passaggio</dt><dd>${esc(fmtDate.format(new Date(r.time)))}</dd>
      <dt>distanza</dt><dd>${fmtLD(r.ld)} LD</dd>
      <dt></dt><dd>${nf0.format(r.km)} km</dd>
      <dt>diametro</dt><dd>${nf0.format(r.dMin)}-${nf0.format(r.dMax)} m</dd>
      <dt>velocità</dt><dd>${nf1.format(r.speed)} km/s</dd>
    </dl>`;
  el.tooltip.hidden = false;
  const W = el.wrap.clientWidth;
  const tw = el.tooltip.offsetWidth, th = el.tooltip.offsetHeight;
  let left = cx + 16;
  if (left + tw > W) left = cx - tw - 16;
  const top = Math.max(0, Math.min(cy - th / 2, el.wrap.clientHeight - th));
  el.tooltip.style.left = `${left}px`;
  el.tooltip.style.top = `${top}px`;
}
function hideTip() {
  el.tooltip.hidden = true;
  el.chart.querySelectorAll('.neo.active').forEach((n) => n.classList.remove('active'));
}

/* ---------- table ---------- */
function renderTable() {
  const rows = filtered();
  const { key, dir } = state.sort;
  rows.sort((a, b) => {
    const va = a[key], vb = b[key];
    if (typeof va === 'string') return va.localeCompare(vb) * dir;
    return ((va > vb) - (va < vb)) * dir;
  });
  el.rowCount.textContent = state.rows.length ? `(${rows.length}/${state.rows.length})` : '';
  document.querySelectorAll('#neo-table th').forEach((th) => {
    th.classList.toggle('sorted', th.dataset.key === key);
    th.classList.toggle('desc', th.dataset.key === key && dir < 0);
    th.setAttribute('aria-sort', th.dataset.key === key ? (dir > 0 ? 'ascending' : 'descending') : 'none');
  });
  if (!rows.length) {
    el.tbody.innerHTML = `<tr class="empty-row"><td colspan="7">${state.loading ? 'Caricamento...' : 'Nessun asteroide corrisponde ai filtri.'}</td></tr>`;
    return;
  }
  el.tbody.innerHTML = rows.map((r) => `
    <tr data-id="${esc(r.id)}" class="${r.hazard ? 'hz-row' : ''}${r.id === state.selected ? ' selected' : ''}" tabindex="0">
      <td><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.name)}</a></td>
      <td>${esc(fmtDate.format(new Date(r.time)))}</td>
      <td class="num">${nf0.format(r.dMin)}-${nf0.format(r.dMax)}</td>
      <td class="num">${nf1.format(r.speed)}</td>
      <td class="num">${fmtLD(r.ld)}</td>
      <td class="num">${nf0.format(r.km)}</td>
      <td>${r.hazard ? '<span class="tag hz">⚠ pericoloso</span>' : '<span class="tag ok">ok</span>'}${r.sentry ? '<span class="tag sentry" title="Nella lista di monitoraggio Sentry del JPL">Sentry</span>' : ''}</td>
    </tr>`).join('');
}
function onRowActivate(e) {
  if (e.target.closest('a')) return;
  const tr = e.target.closest('tr[data-id]');
  if (!tr) return;
  if (e.type === 'keydown' && e.key !== 'Enter') return;
  select(tr.dataset.id);
  $('scena').scrollIntoView({ behavior: 'smooth' });
}
el.tbody.addEventListener('click', onRowActivate);
el.tbody.addEventListener('keydown', onRowActivate);

function renderFiltered() {
  renderChart();
  renderTable();
  scene?.setFilter(new Set(filtered().map((r) => r.id)));
  scene?.setLabels(pickLabels());
}
function renderAll() {
  renderStats();
  renderSizeScale();
  scene?.setData(state.rows, startMs(), (d) => fmtDay.format(d));
  renderFiltered();
  renderHud();
  if (!state.selected) renderOrbit();
}

/* ---------- status ---------- */
function setStatus(kind, text) {
  el.dot.className = 'live-dot' + (kind === 'live' ? ' on' : kind === 'err' ? ' err' : '');
  el.status.textContent = text;
}
function showError(msg) {
  el.error.hidden = !msg;
  el.error.textContent = msg ? `✖ ${msg}` : '';
}

/* ---------- load ---------- */
let reqId = 0;
async function load() {
  const id = ++reqId;
  state.loading = true;
  state.rows = [];
  state.byId = new Map();
  state.selected = null;
  el.start.value = state.start;
  el.endLabel.textContent = `al ${fmtShort.format(new Date(addDays(state.start, 6) + 'T12:00'))}`;
  [el.prev, el.next, el.today].forEach((b) => (b.disabled = true));
  setStatus('', 'caricamento...');
  showError('');
  renderAll();
  try {
    const { data, fromCache } = await fetchWeek(state.start);
    if (id !== reqId) return;
    state.rows = normalize(data);
    state.byId = new Map(state.rows.map((r) => [r.id, r]));
    const now = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    setStatus('live', `live, ${fromCache ? 'in cache' : 'aggiornato'} ${now}`);
  } catch (err) {
    if (id !== reqId) return;
    setStatus('err', 'offline');
    showError(err instanceof TypeError ? 'Impossibile contattare i server NASA. Controlla la connessione e riprova.' : err.message);
  } finally {
    if (id === reqId) {
      state.loading = false;
      [el.prev, el.next, el.today].forEach((b) => (b.disabled = false));
      renderAll();
      if (state.rows.length) select(state.rows.reduce((a, b) => (b.ld < a.ld ? b : a)).id);
    }
  }
}

/* ---------- events ---------- */
el.prev.addEventListener('click', () => { state.start = addDays(state.start, -7); load(); });
el.next.addEventListener('click', () => { state.start = addDays(state.start, 7); load(); });
el.today.addEventListener('click', () => { state.start = todayISO(); load(); });
el.start.addEventListener('change', () => { if (/^\d{4}-\d{2}-\d{2}$/.test(el.start.value)) { state.start = el.start.value; load(); } });
el.search.addEventListener('input', () => { state.query = el.search.value.trim(); renderFiltered(); });
el.onlyHz.addEventListener('change', () => { state.onlyHz = el.onlyHz.checked; renderFiltered(); });
document.querySelectorAll('#neo-table th').forEach((th) => {
  th.tabIndex = 0;
  const sortBy = () => {
    const k = th.dataset.key;
    state.sort = state.sort.key === k ? { key: k, dir: -state.sort.dir } : { key: k, dir: k === 'hazard' ? -1 : 1 };
    renderTable();
  };
  th.addEventListener('click', sortBy);
  th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sortBy(); } });
});
let rt;
window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(renderChart, 120); });

load();
