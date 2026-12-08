/* Orbit & risk panel: fetches the full NeoWs record of one asteroid (orbital elements +
 * every Earth close approach 1900-2200) and explains its trajectory and hazard status.
 */

const LOOKUP = 'https://api.nasa.gov/neo/rest/v1/neo/';
const AU_KM = 149597870.7;
const AU_LD = AU_KM / 384400;
const DEG = Math.PI / 180;
const CACHE_TTL = 24 * 60 * 60 * 1000;
const memo = new Map();

const nf0 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const nf3 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 3, minimumFractionDigits: 3 });
const fmtDay = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ORBIT_CLASS = {
  APO: { name: 'Apollo', text: "La sua orbita è più grande di quella della Terra, ma nel punto più vicino al Sole la attraversa. È la famiglia più numerosa di asteroidi \"incrociatori\"." },
  ATE: { name: 'Aten', text: "La sua orbita è più piccola di quella della Terra e la attraversa nel punto più lontano dal Sole. Passa gran parte del tempo all'interno dell'orbita terrestre." },
  AMO: { name: 'Amor', text: "Si avvicina all'orbita della Terra dall'esterno senza attraversarla: oggi non può colpirci, ma le orbite cambiano nel tempo." },
  IEO: { name: 'Atira', text: "La sua orbita è interamente dentro quella della Terra: non la attraversa mai ed è difficile da osservare perché sta sempre vicino al Sole." },
};

/* ---------- data ---------- */
export async function fetchNeo(id, keys) {
  if (memo.has(id)) return memo.get(id);
  const ck = `neoobj_${id}`;
  try {
    const c = JSON.parse(localStorage.getItem(ck) || 'null');
    if (c && Date.now() - c.t < CACHE_TTL) { memo.set(id, c.d); return c.d; }
  } catch { /* ignore */ }
  let res;
  for (const k of keys) {
    res = await fetch(`${LOOKUP}${encodeURIComponent(id)}?api_key=${encodeURIComponent(k)}`);
    if (res.status !== 429 && res.status !== 403) break;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  const o = j.orbital_data || {};
  const num = (v) => (v === undefined || v === null || v === '' ? NaN : Number(v));
  const d = {
    H: num(j.absolute_magnitude_h),
    orbit: {
      a: num(o.semi_major_axis), e: num(o.eccentricity), i: num(o.inclination),
      node: num(o.ascending_node_longitude), peri: num(o.perihelion_argument),
      M0: num(o.mean_anomaly), n: num(o.mean_motion), epoch: num(o.epoch_osculation),
      q: num(o.perihelion_distance), Q: num(o.aphelion_distance), period: num(o.orbital_period),
      moid: num(o.minimum_orbit_intersection), unc: o.orbit_uncertainty,
      first: String(o.first_observation_date || ''), last: String(o.last_observation_date || ''),
      obs: num(o.observations_used), cls: String(o.orbit_class?.orbit_class_type || ''),
      clsDesc: String(o.orbit_class?.orbit_class_description || ''),
    },
    approaches: (j.close_approach_data || [])
      .filter((c) => c.orbiting_body === 'Earth')
      .map((c) => ({ t: Number(c.epoch_date_close_approach), ld: Number(c.miss_distance.lunar), v: Number(c.relative_velocity.kilometers_per_second) })),
  };
  memo.set(id, d);
  try {
    const keysLS = Object.keys(localStorage).filter((k) => k.startsWith('neoobj_'));
    if (keysLS.length > 40) keysLS.slice(0, keysLS.length - 40).forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(ck, JSON.stringify({ t: Date.now(), d }));
  } catch { /* quota */ }
  return d;
}

/* ---------- orbital mechanics ---------- */
function kepler(M, e) {
  let E = e < 0.8 ? M : Math.PI;
  for (let k = 0; k < 30; k++) {
    const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  return E;
}
/** Heliocentric ecliptic position (AU) for eccentric anomaly E. */
function posFromE(o, E) {
  const xp = o.a * (Math.cos(E) - o.e), yp = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  const cO = Math.cos(o.node * DEG), sO = Math.sin(o.node * DEG);
  const cw = Math.cos(o.peri * DEG), sw = Math.sin(o.peri * DEG);
  const ci = Math.cos(o.i * DEG), si = Math.sin(o.i * DEG);
  return {
    x: (cO * cw - sO * sw * ci) * xp + (-cO * sw - sO * cw * ci) * yp,
    y: (sO * cw + cO * sw * ci) * xp + (-sO * sw + cO * cw * ci) * yp,
    z: (sw * si) * xp + (cw * si) * yp,
  };
}
const jdNow = () => Date.now() / 86400000 + 2440587.5;
function positionAt(o, jd) {
  let M = (o.M0 + o.n * (jd - o.epoch)) % 360;
  if (M < 0) M += 360;
  return posFromE(o, kepler(M * DEG, o.e));
}
// Earth (J2000 mean elements, good to a fraction of a degree for this purpose)
function earthOrbit(jd) {
  const T = (jd - 2451545.0) / 36525;
  const varpi = 102.93768193 + 0.32327364 * T;
  const L = 100.46457166 + 35999.37244981 * T;
  return { a: 1.00000261, e: 0.01671123, i: 0, node: 0, peri: varpi, M0: L - varpi, n: 0, epoch: jd };
}

/* ---------- formatting helpers ---------- */
function impactEnergy(diamM, vRelKms) {
  const r = diamM / 2;
  const mass = 2600 * (4 / 3) * Math.PI * r ** 3; // kg, rocky asteroid density
  const v = Math.sqrt(vRelKms ** 2 + 11.2 ** 2) * 1000; // m/s, adds Earth's escape velocity
  const mt = (0.5 * mass * v * v) / 4.184e15;
  let effect;
  if (diamM < 25) effect = "Quasi certamente si disintegrerebbe in atmosfera, con un'esplosione in quota e vetri rotti a terra (come Čeljabinsk 2013).";
  else if (diamM < 140) effect = 'Esplosione in atmosfera o piccolo cratere: danni seri su scala locale, fino all\'area di una città.';
  else if (diamM < 1000) effect = 'Cratere di chilometri e devastazione su scala regionale: per questo oltre ~140 m la NASA li tiene sotto osservazione.';
  else effect = 'Conseguenze su scala globale. Nessun asteroide noto di queste dimensioni ha probabilità significative di impatto.';
  const energy = mt >= 1 ? `${nf0.format(mt)} megatoni` : `${nf0.format(mt * 1000)} kilotoni`;
  const hiro = (mt * 1000) / 15;
  return { energy, hiro: hiro >= 1 ? `circa ${nf0.format(hiro)} volte la bomba di Hiroshima` : `circa ${nf0.format(hiro * 100)}% della bomba di Hiroshima`, effect };
}

function compareDistanceToSun(au) {
  if (au < 0.39) return 'dentro l\'orbita di Mercurio';
  if (au < 0.72) return 'tra Mercurio e Venere';
  if (au < 0.98) return 'tra Venere e la Terra';
  if (au < 1.02) return 'all\'altezza dell\'orbita terrestre';
  if (au < 1.52) return 'tra la Terra e Marte';
  if (au < 2.1) return 'appena oltre Marte';
  return 'nella fascia degli asteroidi o oltre';
}

/* ---------- render ---------- */
function orbitSvg(o, name, hazard) {
  const S = 420, c = S / 2;
  const maxR = Math.max(1.7, Number.isFinite(o.Q) ? Math.min(o.Q, 6) : 1.7);
  const k = (c - 70) / maxR; // leave a ring of space for the callout labels
  const P = (p) => [c + p.x * k, c - p.y * k];
  const f = (v) => v.toFixed(1);
  const jd = jdNow();

  const pts = [];
  for (let s = 0; s <= 300; s++) pts.push(P(posFromE(o, (s / 300) * Math.PI * 2)).map(f).join(','));
  const earth = positionAt(earthOrbit(jd), jd);
  const ast = positionAt(o, jd);
  const [ex, ey] = P(earth), [ax, ay] = P(ast);
  const [qx, qy] = P(posFromE(o, 0));

  // direction-of-motion arrows (prograde = counter-clockwise seen from above)
  const arrowAt = (orbit, E, cls) => {
    const p1 = P(posFromE(orbit, E)), p2 = P(posFromE(orbit, E + 0.04));
    const ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) * 180 / Math.PI;
    return `<path d="M-5,-4 L4,0 L-5,4" class="o-arrow ${cls}" transform="translate(${f(p1[0])},${f(p1[1])}) rotate(${f(ang)})"/>`;
  };
  const earthEl = { a: 1, e: 0, i: 0, node: 0, peri: 0 };

  // callout labels pushed radially outside all orbits; separated if the two bodies are close in angle
  let aE = Math.atan2(ey - c, ex - c), aA = Math.atan2(ay - c, ax - c);
  let d = Math.atan2(Math.sin(aA - aE), Math.cos(aA - aE));
  const minSep = 0.42;
  if (Math.abs(d) < minSep) {
    const mid = aE + d / 2, sgn = d >= 0 ? 1 : -1;
    aE = mid - sgn * minSep / 2;
    aA = mid + sgn * minSep / 2;
  }
  const RL = maxR * k + 26;
  const callout = (bx, by, ang, text, cls) => {
    const lx = c + Math.cos(ang) * RL, ly = c + Math.sin(ang) * RL;
    const anchor = Math.cos(ang) > 0.25 ? 'start' : Math.cos(ang) < -0.25 ? 'end' : 'middle';
    const tx = lx + (anchor === 'start' ? 6 : anchor === 'end' ? -6 : 0);
    const ty = ly + (anchor === 'middle' ? (Math.sin(ang) > 0 ? 14 : -6) : 4);
    return `<line x1="${f(bx)}" y1="${f(by)}" x2="${f(lx)}" y2="${f(ly)}" class="o-leader ${cls}"/>
      <text x="${f(tx)}" y="${f(ty)}" text-anchor="${anchor}" class="o-callout ${cls}">${text}</text>`;
  };

  const circle = (r, cls) => `<circle cx="${c}" cy="${c}" r="${f(r * k)}" class="${cls}"/>`;
  return `
  <svg viewBox="0 0 ${S} ${S}" class="orbit-svg" role="img" aria-label="Orbita di ${esc(name)} attorno al Sole confrontata con quelle di Venere, Terra e Marte">
    <defs>
      <radialGradient id="sunG"><stop offset="0" stop-color="#fff6d5"/><stop offset=".4" stop-color="#ffb35c"/><stop offset="1" stop-color="#ffb35c" stop-opacity="0"/></radialGradient>
      <radialGradient id="earthG" cx=".35" cy=".35"><stop offset="0" stop-color="#bfe6ff"/><stop offset=".5" stop-color="#2f7fd6"/><stop offset="1" stop-color="#0b2a66"/></radialGradient>
    </defs>
    ${circle(0.723, 'o-planet')}
    ${circle(1.524, 'o-planet')}
    ${circle(1.0, 'o-earth')}
    ${arrowAt(earthEl, 2.2, 'earth')}
    <polyline points="${pts.join(' ')}" class="o-path${hazard ? ' hz' : ''}"/>
    ${arrowAt(o, Math.PI * 0.7, hazard ? 'hz' : 'ast')}
    <circle cx="${c}" cy="${c}" r="22" fill="url(#sunG)"/><circle cx="${c}" cy="${c}" r="6" fill="#ffe7a8"/>
    <circle cx="${f(qx)}" cy="${f(qy)}" r="3" class="o-peri"/>
    ${callout(ex, ey, aE, 'Terra', 'earth')}
    ${callout(ax, ay, aA, esc(name), hazard ? 'hz' : 'ast')}
    <circle cx="${f(ex)}" cy="${f(ey)}" r="11" class="o-earth-halo"/>
    <circle cx="${f(ex)}" cy="${f(ey)}" r="7" fill="url(#earthG)" class="o-earth-dot"/>
    <rect x="${f(ax - 5)}" y="${f(ay - 5)}" width="10" height="10" transform="rotate(45 ${f(ax)} ${f(ay)})" class="o-ast${hazard ? ' hz' : ''}"/>
  </svg>`;
}

function orbitLegend(hazard, below) {
  return `<ul class="orbit-legend">
    <li><i class="ol-sun"></i>Sole</li>
    <li><i class="ol-earth"></i>Terra e la sua orbita</li>
    <li><i class="ol-ast${hazard ? ' hz' : ''}"></i>Asteroide e la sua orbita${below ? ' <span class="dim">(oggi sotto il piano dell\'orbita terrestre)</span>' : ''}</li>
    <li><i class="ol-planet"></i>Orbite di Venere (interna) e Marte (esterna)</li>
    <li><i class="ol-peri"></i>Perielio: punto più vicino al Sole</li>
    <li><i class="ol-arrow"></i>Verso del moto</li>
  </ul>`;
}

function approachesHtml(list) {
  const now = Date.now();
  const future = list.filter((a) => a.t > now + 86400000 * 3).slice(0, 4);
  const past = list.filter((a) => a.t < now - 86400000 * 3);
  const closest = list.reduce((a, b) => (b.ld < a.ld ? b : a), list[0]);
  const lastPast = past[past.length - 1];
  const row = (a, tag) => `<li><span class="ap-date">${esc(fmtDay.format(new Date(a.t)))}</span><span class="ap-ld">${a.ld < 10 ? nf2.format(a.ld) : nf1.format(a.ld)} LD</span>${tag ? `<span class="tag ${tag[1]}">${tag[0]}</span>` : ''}</li>`;
  // mini timeline 1900-2200, dot closer to the baseline = closer pass (log scale)
  const W = 600, H = 70, x0 = Date.UTC(1900, 0, 1), x1 = Date.UTC(2200, 0, 1);
  const X = (t) => 10 + ((t - x0) / (x1 - x0)) * (W - 20);
  const Y = (ld) => 12 + Math.min(1, Math.log10(1 + ld) / Math.log10(201)) * (H - 30);
  const dots = list.map((a) => `<circle cx="${X(a.t).toFixed(1)}" cy="${Y(a.ld).toFixed(1)}" r="${a === closest ? 5 : 3.2}" class="tl-dot${a.t > now ? ' fut' : ''}${a === closest ? ' best' : ''}"><title>${esc(fmtDay.format(new Date(a.t)))}, ${nf1.format(a.ld)} LD</title></circle>`).join('');
  const years = [1900, 1950, 2000, 2050, 2100, 2150, 2200].map((y) => `<text x="${X(Date.UTC(y, 0, 1)).toFixed(1)}" y="${H - 2}" text-anchor="middle" class="o-lbl">${y}</text>`).join('');
  return `
    <svg viewBox="0 0 ${W} ${H}" class="timeline-svg" role="img" aria-label="Passaggi ravvicinati alla Terra dal 1900 al 2200">
      <line x1="10" x2="${W - 10}" y1="${Y(1)}" y2="${Y(1)}" class="tl-moon"/><text x="${W - 12}" y="${Y(1) - 4}" text-anchor="end" class="o-lbl moon">Luna</text>
      <line x1="${X(now).toFixed(1)}" x2="${X(now).toFixed(1)}" y1="6" y2="${H - 16}" class="tl-now"/>
      ${dots}${years}
    </svg>
    <p class="note">Ogni punto è un passaggio entro ~0,5 UA dalla Terra: più è in alto, più è stato vicino. La linea verticale è oggi.</p>
    <div class="ap-cols">
      <div><p class="hud-k">Prossimi passaggi</p><ul class="ap-list">${future.length ? future.map((a) => row(a)).join('') : '<li class="dim">Nessun altro passaggio ravvicinato calcolato fino al 2200</li>'}</ul></div>
      <div><p class="hud-k">Record</p><ul class="ap-list">${closest ? row(closest, ['più vicino 1900-2200', 'sentry']) : ''}${lastPast ? row(lastPast, ['ultimo passato', '']) : ''}</ul></div>
    </div>`;
}

export function renderOrbitPanel(root, row, d) {
  const o = d.orbit;
  const hasOrbit = [o.a, o.e, o.i, o.node, o.peri, o.M0, o.n, o.epoch].every(Number.isFinite);
  const cls = ORBIT_CLASS[o.cls];
  const moidOk = Number.isFinite(o.moid) && o.moid <= 0.05;
  const hOk = Number.isFinite(d.H) && d.H <= 22;
  const imp = impactEnergy(row.diam, row.speed);
  const years = o.period / 365.25;
  const verdict = row.hazard
    ? `<strong>${esc(row.name)}</strong> rispetta entrambi i criteri NASA, per questo è classificato <span class="tag hz">potenzialmente pericoloso</span>. Significa che è abbastanza grande da fare danni seri e che la sua orbita passa vicino a quella terrestre: va seguito nei decenni, non che ci colpirà.`
    : moidOk && hOk
      ? `<strong>${esc(row.name)}</strong> è vicino alle soglie, ma nella classificazione ufficiale NASA <span class="tag ok">non è considerato pericoloso</span> (i valori sono al limite e vengono aggiornati con nuove osservazioni).`
      : `<strong>${esc(row.name)}</strong> non rispetta ${!moidOk && !hOk ? 'nessuno dei due criteri' : 'tutti i criteri'} NASA, quindi <span class="tag ok">non è considerato pericoloso</span>${!hOk ? ': è troppo piccolo per causare danni su larga scala' : ': la sua orbita non si avvicina abbastanza a quella terrestre'}.`;

  root.innerHTML = `
    <div class="orbit-grid">
      <div class="orbit-figure">
        ${hasOrbit ? orbitSvg(o, row.name, row.hazard) + orbitLegend(row.hazard, positionAt(o, jdNow()).z < 0) : '<p class="dim">Elementi orbitali non disponibili.</p>'}
        <p class="note">Il Sistema Solare interno visto dall'alto, con le posizioni di oggi calcolate dagli elementi orbitali del JPL. I pianeti ruotano tutti in senso antiorario.</p>
      </div>
      <div class="orbit-facts">
        <div class="risk-card${row.hazard ? ' hz' : ''}">
          <h3>Perché ${row.hazard ? 'è' : 'non è'} considerato pericoloso</h3>
          <ul class="criteria">
            <li class="${moidOk ? 'yes' : 'no'}"><span class="crit-ico">${moidOk ? '✓' : '✗'}</span><div><strong>Orbita vicina a quella terrestre</strong><p>La distanza minima tra le due orbite (MOID) è ${Number.isFinite(o.moid) ? `${nf3.format(o.moid)} UA, cioè ${nf1.format(o.moid * AU_LD)} LD (${nf0.format(o.moid * AU_KM)} km)` : 'non disponibile'}. La soglia è 0,05 UA (circa 19,5 LD).</p></div></li>
            <li class="${hOk ? 'yes' : 'no'}"><span class="crit-ico">${hOk ? '✓' : '✗'}</span><div><strong>Abbastanza grande</strong><p>Magnitudine assoluta H = ${Number.isFinite(d.H) ? nf2.format(d.H) : 'n/d'}. La soglia è H ≤ 22, che corrisponde a circa 140 m di diametro (questo è ~${nf0.format(row.diam)} m).</p></div></li>
          </ul>
          <p class="verdict">${verdict}</p>
          ${row.sentry ? '<p class="verdict small"><span class="tag sentry">Sentry</span> È anche nella lista di monitoraggio d\'impatto del JPL, che calcola le probabilità per i prossimi 100 anni (di solito minuscole e destinate a scendere con nuove osservazioni).</p>' : ''}
        </div>

        <div class="facts-grid">
          <div class="hud-cell wide"><p class="hud-k">Famiglia orbitale</p><p class="hud-v">${esc(cls ? cls.name : o.cls || 'n/d')}</p><p class="hud-x">${esc(cls ? cls.text : o.clsDesc)}</p></div>
          <div class="hud-cell"><p class="hud-k">Un giro del Sole</p><p class="hud-v">${Number.isFinite(o.period) ? `${nf0.format(o.period)} <small>giorni</small>` : 'n/d'}</p><p class="hud-x">${Number.isFinite(years) ? `circa ${nf1.format(years)} anni terrestri` : ''}</p></div>
          <div class="hud-cell"><p class="hud-k">Inclinazione</p><p class="hud-v">${Number.isFinite(o.i) ? `${nf1.format(o.i)}°` : 'n/d'}</p><p class="hud-x">Angolo rispetto al piano dell'orbita terrestre</p></div>
          <div class="hud-cell"><p class="hud-k">Punto più vicino al Sole</p><p class="hud-v">${Number.isFinite(o.q) ? `${nf2.format(o.q)} <small>UA</small>` : 'n/d'}</p><p class="hud-x">${Number.isFinite(o.q) ? compareDistanceToSun(o.q) : ''}</p></div>
          <div class="hud-cell"><p class="hud-k">Punto più lontano</p><p class="hud-v">${Number.isFinite(o.Q) ? `${nf2.format(o.Q)} <small>UA</small>` : 'n/d'}</p><p class="hud-x">${Number.isFinite(o.Q) ? compareDistanceToSun(o.Q) : ''}</p></div>
          <div class="hud-cell"><p class="hud-k">Eccentricità</p><p class="hud-v">${Number.isFinite(o.e) ? nf2.format(o.e) : 'n/d'}</p><p class="hud-x">0 = cerchio perfetto, vicino a 1 = ellisse molto allungata</p></div>
          <div class="hud-cell"><p class="hud-k">Precisione dell'orbita</p><p class="hud-v">${o.unc !== undefined && o.unc !== '' ? `${esc(o.unc)}<small>/9</small>` : 'n/d'}</p><p class="hud-x">${Number.isFinite(o.obs) ? `${nf0.format(o.obs)} osservazioni` : ''}${o.first ? ` dal ${esc(o.first.slice(0, 4))}` : ''}. 0 = orbita nota con grande precisione</p></div>
        </div>
      </div>
    </div>

    <div class="orbit-lower">
      <div class="approaches">
        <h3>Passaggi vicino alla Terra, 1900-2200</h3>
        ${d.approaches.length ? approachesHtml(d.approaches) : '<p class="dim">Nessun dato.</p>'}
      </div>
      <div class="impact-card">
        <h3>E se colpisse la Terra?</h3>
        <p class="impact-big">${imp.energy}</p>
        <p class="hud-x">${imp.hiro}</p>
        <p class="impact-effect">${imp.effect}</p>
        <p class="note">Scenario puramente ipotetico, non una previsione: stima con densità rocciosa (2,6 g/cm³), diametro medio e velocità d'ingresso in atmosfera.</p>
      </div>
    </div>`;
}
