/* NEO Tracker — near-Earth asteroids from NASA NeoWs.
 * Vanilla JS, no build step. Data: https://api.nasa.gov (NeoWs feed endpoint).
 */
(() => {
  'use strict';

  const API = 'https://api.nasa.gov/neo/rest/v1/feed';
  const LD_KM = 384400;            // 1 lunar distance in km
  const CACHE_TTL = 60 * 60 * 1000; // 1 hour
  const DAY_MS = 86400000;

  const $ = (id) => document.getElementById(id);
  const el = {
    start: $('start-date'), endLabel: $('end-date-label'),
    prev: $('prev-week'), next: $('next-week'), today: $('today-btn'),
    search: $('search'), onlyHz: $('only-hazard'),
    key: $('api-key'), saveKey: $('save-key'),
    dot: $('status-dot'), status: $('status-text'), error: $('error-box'),
    chart: $('chart'), tooltip: $('tooltip'), wrap: $('chart-wrap'),
    tbody: document.querySelector('#neo-table tbody'), rowCount: $('row-count'),
  };

  const state = {
    start: todayISO(),
    rows: [],
    sort: { key: 'time', dir: 1 },
    query: '',
    onlyHz: false,
    apiKey: localStorage.getItem('neo_api_key') || 'DEMO_KEY',
    loading: false,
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
  const nf0 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const fmtDate = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const fmtDay = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric' });
  const fmtShort = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cleanName = (n) => n.trim().replace(/^\((.*)\)$/, '$1');
  const fmtLD = (ld) => (ld < 10 ? nf2.format(ld) : nf1.format(ld));

  /* ---------- data ---------- */
  async function fetchWeek(start, apiKey) {
    const end = addDays(start, 6); // NeoWs allows max 7 days per request
    const cacheKey = `neo_${start}_${end}`;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (cached && Date.now() - cached.t < CACHE_TTL) return { data: cached.d, fromCache: true };
    } catch { /* ignore broken cache */ }

    const url = `${API}?start_date=${start}&end_date=${end}&api_key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      if (res.status === 429) msg = 'Limite di richieste raggiunto (429). La DEMO_KEY permette ~30 richieste/ora: inserisci una chiave gratuita di api.nasa.gov.';
      else if (res.status === 403) msg = 'Chiave API non valida (403). Controlla la chiave inserita.';
      else {
        try { const j = await res.json(); msg += ` — ${j.error_message || j.error?.message || j.error_message || ''}`; } catch { /* noop */ }
      }
      throw new Error(msg);
    }
    const data = await res.json();
    try {
      // keep the cache small: drop other cached weeks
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
        const dMin = m.estimated_diameter_min || 0;
        const dMax = m.estimated_diameter_max || 0;
        rows.push({
          id: neo.id,
          name: cleanName(neo.name),
          url: neo.nasa_jpl_url,
          time: ca.epoch_date_close_approach,
          dMin, dMax,
          diam: (dMin + dMax) / 2,
          speed: parseFloat(ca.relative_velocity.kilometers_per_second),
          km: parseFloat(ca.miss_distance.kilometers),
          ld: parseFloat(ca.miss_distance.lunar),
          hazard: !!neo.is_potentially_hazardous_asteroid,
          sentry: !!neo.is_sentry_object,
          body: ca.orbiting_body,
        });
      }
    }
    return rows;
  }

  function filtered() {
    const q = state.query.toLowerCase();
    return state.rows.filter((r) => (!state.onlyHz || r.hazard) && (!q || r.name.toLowerCase().includes(q)));
  }

  /* ---------- render: stats ---------- */
  function setStat(id, value, sub) {
    $(id).textContent = value;
    $(id + '-sub').textContent = sub || ' ';
  }
  function renderStats() {
    const rows = state.rows;
    if (!rows.length) {
      ['s-total', 's-hazard', 's-closest', 's-largest', 's-fastest'].forEach((id) => setStat(id, '—'));
      return;
    }
    const hz = rows.filter((r) => r.hazard);
    const closest = rows.reduce((a, b) => (b.ld < a.ld ? b : a));
    const largest = rows.reduce((a, b) => (b.diam > a.diam ? b : a));
    const fastest = rows.reduce((a, b) => (b.speed > a.speed ? b : a));
    const days = new Set(rows.map((r) => toISO(new Date(r.time)))).size;
    setStat('s-total', nf0.format(rows.length), `in ${days} giorni · ~${nf1.format(rows.length / Math.max(days, 1))}/giorno`);
    setStat('s-hazard', nf0.format(hz.length), hz.length ? `${Math.round((hz.length / rows.length) * 100)}% del totale` : 'nessuno questa settimana');
    setStat('s-closest', `${fmtLD(closest.ld)} LD`, `${closest.name} · ${nf0.format(closest.km)} km`);
    setStat('s-largest', `~${nf0.format(largest.diam)} m`, `${largest.name}`);
    setStat('s-fastest', `${nf1.format(fastest.speed)} km/s`, `${fastest.name} · ${nf0.format(fastest.speed * 3600)} km/h`);
  }

  /* ---------- render: chart (hand-rolled SVG) ---------- */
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
    const H = root.clientHeight || 400;
    const M = { t: 16, r: 18, b: 34, l: W < 500 ? 46 : 56 };
    const iw = W - M.l - M.r, ih = H - M.t - M.b;
    root.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const [y0, m0, d0] = state.start.split('-').map(Number);
    const t0 = new Date(y0, m0 - 1, d0).getTime();
    const t1 = t0 + 7 * DAY_MS;
    const x = (t) => M.l + ((t - t0) / (t1 - t0)) * iw;

    const all = state.rows;
    const visible = new Set(filtered().map((r) => r.id));
    // log scale on lunar distances, snapped to decades
    const lds = all.map((r) => r.ld).filter((v) => v > 0);
    const lo = Math.pow(10, Math.floor(Math.log10(Math.min(0.5, ...(lds.length ? lds : [0.5])))));
    const hi = Math.pow(10, Math.ceil(Math.log10(Math.max(2, ...(lds.length ? lds : [2])))));
    const y = (v) => M.t + ih - ((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * ih;
    const maxD = Math.max(50, ...all.map((r) => r.diam));
    const rad = (d) => 3 + Math.sqrt(d / maxD) * Math.min(14, iw / 55);
    const narrow = iw / 7 < 64;

    const g = svg('g', {}, root);
    // alternating day bands + x labels
    const axisX = svg('g', { class: 'axis' }, g);
    for (let i = 0; i < 7; i++) {
      const a = t0 + i * DAY_MS;
      if (i % 2 === 0) svg('rect', { class: 'day-band', x: x(a), y: M.t, width: iw / 7, height: ih }, g);
      const t = svg('text', { x: x(a + DAY_MS / 2), y: H - 10, 'text-anchor': 'middle' }, axisX);
      t.textContent = narrow ? String(new Date(a).getDate()) : fmtDay.format(new Date(a));
    }
    // y grid on decades
    const grid = svg('g', { class: 'grid' }, g);
    const axisY = svg('g', { class: 'axis' }, g);
    for (let v = lo; v <= hi * 1.0001; v *= 10) {
      svg('line', { x1: M.l, x2: M.l + iw, y1: y(v), y2: y(v) }, grid);
      const t = svg('text', { x: M.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, axisY);
      t.textContent = v >= 1 ? nf0.format(v) : String(v).replace('.', ',');
    }
    const yl = svg('text', { x: 12, y: M.t + ih / 2, transform: `rotate(-90 12 ${M.t + ih / 2})`, 'text-anchor': 'middle' }, axisY);
    yl.textContent = 'distanza (LD, scala log)';
    // Moon reference
    const moon = svg('g', { class: 'moon' }, g);
    svg('line', { x1: M.l, x2: M.l + iw, y1: y(1), y2: y(1) }, moon);
    const mt = svg('text', { x: M.l + iw - 4, y: y(1) - 6, 'text-anchor': 'end' }, moon);
    mt.textContent = '🌙 orbita della Luna';

    if (!all.length) {
      const e = svg('text', { class: 'empty', x: M.l + iw / 2, y: M.t + ih / 2, 'text-anchor': 'middle' }, g);
      e.textContent = state.loading ? 'caricamento dati NASA…' : 'nessun dato';
      return;
    }

    // draw biggest first so small ones stay on top; hazardous last
    const sorted = [...all].sort((a, b) => (a.hazard - b.hazard) || (b.diam - a.diam));
    const dots = svg('g', {}, g);
    for (const r of sorted) {
      const cx = x(r.time), cy = y(Math.max(r.ld, lo)), rr = rad(r.diam);
      const n = svg('g', { class: `neo ${r.hazard ? 'hz' : 'safe'}${visible.has(r.id) ? '' : ' dimmed'}`, tabindex: visible.has(r.id) ? 0 : -1, 'data-id': r.id }, dots);
      if (r.hazard) svg('circle', { class: 'ring', cx, cy, r: rr + 3.5 }, n);
      svg('circle', { class: 'mark', cx, cy, r: rr }, n);
      svg('circle', { cx, cy, r: Math.max(rr + 6, 12), fill: 'transparent' }, n); // larger hit target
      n.addEventListener('mouseenter', () => showTip(r, cx, cy, n));
      n.addEventListener('focus', () => showTip(r, cx, cy, n));
      n.addEventListener('mouseleave', hideTip);
      n.addEventListener('blur', hideTip);
      n.addEventListener('click', () => window.open(r.url, '_blank', 'noopener'));
    }

    // selective direct labels: closest pass + largest hazardous
    const vis = all.filter((r) => visible.has(r.id));
    const picks = [];
    if (vis.length) picks.push(vis.reduce((a, b) => (b.ld < a.ld ? b : a)));
    const hzv = vis.filter((r) => r.hazard);
    if (hzv.length) {
      const big = hzv.reduce((a, b) => (b.diam > a.diam ? b : a));
      if (!picks.includes(big)) picks.push(big);
    }
    const labels = svg('g', { class: 'label' }, g);
    for (const r of picks) {
      const cx = x(r.time), cy = y(Math.max(r.ld, lo)), rr = rad(r.diam);
      const right = cx < M.l + iw * 0.7;
      const t = svg('text', { x: cx + (right ? rr + 8 : -rr - 8), y: cy + 4, 'text-anchor': right ? 'start' : 'end' }, labels);
      t.textContent = r.name;
    }
  }

  function showTip(r, cx, cy, node) {
    node.classList.add('active');
    el.tooltip.innerHTML = `
      <p class="tt-name">${esc(r.name)}${r.hazard ? ' <span class="pill hz">⚠ pericoloso</span>' : ''}</p>
      <dl>
        <dt>passaggio</dt><dd>${esc(fmtDate.format(new Date(r.time)))}</dd>
        <dt>distanza</dt><dd>${fmtLD(r.ld)} LD</dd>
        <dt></dt><dd>${nf0.format(r.km)} km</dd>
        <dt>diametro</dt><dd>${nf0.format(r.dMin)}–${nf0.format(r.dMax)} m</dd>
        <dt>velocità</dt><dd>${nf1.format(r.speed)} km/s</dd>
      </dl>`;
    el.tooltip.hidden = false;
    const W = el.wrap.clientWidth;
    const tw = el.tooltip.offsetWidth, th = el.tooltip.offsetHeight;
    let left = cx + 16, top = cy - th / 2;
    if (left + tw > W) left = cx - tw - 16;
    top = Math.max(0, Math.min(top, el.wrap.clientHeight - th));
    el.tooltip.style.left = `${left}px`;
    el.tooltip.style.top = `${top}px`;
  }
  function hideTip() {
    el.tooltip.hidden = true;
    el.chart.querySelectorAll('.neo.active').forEach((n) => n.classList.remove('active'));
  }

  /* ---------- render: table ---------- */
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
    });
    if (!rows.length) {
      el.tbody.innerHTML = `<tr class="empty-row"><td colspan="7">${state.loading ? 'caricamento…' : 'Nessun asteroide corrisponde ai filtri.'}</td></tr>`;
      return;
    }
    el.tbody.innerHTML = rows.map((r) => `
      <tr class="${r.hazard ? 'hz-row' : ''}">
        <td><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a></td>
        <td>${esc(fmtDate.format(new Date(r.time)))}</td>
        <td class="num">${nf0.format(r.dMin)}–${nf0.format(r.dMax)}</td>
        <td class="num">${nf1.format(r.speed)}</td>
        <td class="num">${fmtLD(r.ld)}</td>
        <td class="num">${nf0.format(r.km)}</td>
        <td>${r.hazard ? '<span class="pill hz">⚠ pericoloso</span>' : '<span class="pill">ok</span>'}${r.sentry ? '<span class="pill sentry" title="Monitorato dal sistema Sentry della NASA">sentry</span>' : ''}</td>
      </tr>`).join('');
  }

  function renderAll() { renderStats(); renderChart(); renderTable(); }
  function renderFiltered() { renderChart(); renderTable(); }

  /* ---------- status ---------- */
  function setStatus(kind, text) {
    el.dot.className = 'dot' + (kind === 'live' ? ' live' : kind === 'err' ? ' err' : '');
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
    el.start.value = state.start;
    el.endLabel.textContent = `→ ${fmtShort.format(new Date(addDays(state.start, 6) + 'T12:00'))}`;
    [el.prev, el.next, el.today].forEach((b) => (b.disabled = true));
    setStatus('', 'caricamento…');
    showError('');
    renderAll();
    try {
      const { data, fromCache } = await fetchWeek(state.start, state.apiKey);
      if (id !== reqId) return;
      state.rows = normalize(data);
      const now = new Date();
      setStatus('live', `live · ${fromCache ? 'cache' : 'aggiornato'} ${now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`);
    } catch (err) {
      if (id !== reqId) return;
      setStatus('err', 'errore');
      showError(err.message || 'Errore di rete: impossibile contattare api.nasa.gov');
    } finally {
      if (id === reqId) {
        state.loading = false;
        [el.prev, el.next, el.today].forEach((b) => (b.disabled = false));
        renderAll();
      }
    }
  }

  /* ---------- events ---------- */
  el.prev.addEventListener('click', () => { state.start = addDays(state.start, -7); load(); });
  el.next.addEventListener('click', () => { state.start = addDays(state.start, 7); load(); });
  el.today.addEventListener('click', () => { state.start = todayISO(); load(); });
  el.start.addEventListener('change', () => { if (el.start.value) { state.start = el.start.value; load(); } });
  el.search.addEventListener('input', () => { state.query = el.search.value.trim(); renderFiltered(); });
  el.onlyHz.addEventListener('change', () => { state.onlyHz = el.onlyHz.checked; renderFiltered(); });
  el.key.value = state.apiKey === 'DEMO_KEY' ? '' : state.apiKey;
  el.saveKey.addEventListener('click', () => {
    state.apiKey = el.key.value.trim() || 'DEMO_KEY';
    if (state.apiKey === 'DEMO_KEY') localStorage.removeItem('neo_api_key');
    else localStorage.setItem('neo_api_key', state.apiKey);
    Object.keys(localStorage).filter((k) => k.startsWith('neo_2')).forEach((k) => localStorage.removeItem(k));
    el.key.closest('details').open = false;
    load();
  });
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
})();
