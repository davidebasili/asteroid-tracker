/* 3D view: Earth at the centre, the Moon's orbit, and every asteroid of the week
 * placed like a clock (angle = day of the pass, radius = miss distance on a log scale).
 */
import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';

const DAY_MS = 86400000;
const COLORS = {
  safe: new THREE.Color('#3fa7e0'),
  hz: new THREE.Color('#e5484d'),
  moon: new THREE.Color('#9d8cff'),
  guide: new THREE.Color('#33406e'),
};

/** Miss distance (lunar distances) -> scene radius. Log scale, Moon circa 3.85. */
export const ldToRadius = (ld) => 1.6 + 3.2 * Math.log10(1 + Math.max(ld, 0) * 4);

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}

/** Rocky asteroid geometry: an icosphere deformed by a deterministic function of position
 *  (same position -> same offset, so shared vertices stay welded). */
function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const a = 2 + seed * 3, b = 3 + seed * 2, c = 1.5 + seed * 4;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = 0.18 * Math.sin(v.x * a + seed * 10) * Math.cos(v.y * b) + 0.12 * Math.sin(v.z * c + v.x * 2) + 0.06 * Math.sin(v.y * 9 + v.z * 7);
    v.multiplyScalar(1 + n);
    v.y *= 0.82 + seed * 0.2;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function circleLine(radius, color, opacity, dashed = false, segments = 256) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(t) * radius, 0, Math.sin(t) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.18, gapSize: 0.12 })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.Line(geo, mat);
  if (dashed) line.computeLineDistances();
  return line;
}

function ringTexture(color, inner = 0.62) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 64 * inner * 0.7, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(inner, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeEarth() {
  const group = new THREE.Group();
  // ocean + land via a procedural shader: soft continents from layered noise, lit side vs night side
  const earthMat = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: new THREE.Vector3(1, 0.4, 0.6).normalize() } },
    vertexShader: `
      varying vec3 vN; varying vec3 vP;
      void main() { vN = normalize(normalMatrix * normal); vP = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 sunDir; varying vec3 vN; varying vec3 vP;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float fbm(vec3 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*n3(p); p*=2.03; a*=0.5; } return v; }
      void main(){
        vec3 p = normalize(vP);
        float land = smoothstep(0.52, 0.56, fbm(p * 2.2 + 3.0));
        float ice = smoothstep(0.82, 0.9, abs(p.y));
        vec3 ocean = mix(vec3(0.02,0.10,0.28), vec3(0.04,0.22,0.45), fbm(p*6.0));
        vec3 ground = mix(vec3(0.12,0.32,0.16), vec3(0.42,0.36,0.22), fbm(p*5.0+7.0));
        vec3 col = mix(ocean, ground, land);
        col = mix(col, vec3(0.9,0.95,1.0), ice);
        float clouds = smoothstep(0.55, 0.75, fbm(p * 4.0 + 11.0));
        col = mix(col, vec3(1.0), clouds * 0.45);
        vec3 n = normalize(vN);
        float light = clamp(dot(n, normalize((viewMatrix * vec4(sunDir,0.0)).xyz)), 0.0, 1.0);
        vec3 night = vec3(0.01,0.02,0.06) + land * vec3(0.10,0.07,0.02) * fbm(p*30.0);
        col = mix(night, col * (0.25 + 0.95 * light), smoothstep(0.0, 0.25, light));
        float rim = pow(1.0 - max(dot(n, vec3(0,0,1)), 0.0), 3.0);
        col += vec3(0.25,0.5,1.0) * rim * 0.6;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 64), earthMat);
  earth.rotation.z = 0.41; // axial tilt
  group.add(earth);
  // atmosphere glow
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(1.12, 64, 64),
    new THREE.ShaderMaterial({
      transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vN; void main(){ float i = pow(0.75 - dot(vN, vec3(0,0,1.0)), 3.0); gl_FragColor = vec4(0.3,0.6,1.0,1.0) * i; }`,
    }),
  );
  group.add(atmo);
  return { group, earth };
}

function makeStars(count = 2600) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const r = 60 + Math.random() * 60;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3);
    c.setHSL(0.55 + Math.random() * 0.15, 0.4, 0.65 + Math.random() * 0.35);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, vertexColors: true, transparent: true, opacity: 0.9, map: glowTexture(), depthWrite: false }));
}

export function createScene(container, { onSelect, onHover } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.prepend(renderer.domElement);
  renderer.domElement.classList.add('scene-canvas');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  const HOME = new THREE.Vector3(0, 12.5, 26.5);
  camera.position.copy(HOME);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.enableZoom = false; // page scroll stays free; zoom via buttons
  controls.minDistance = 5;
  controls.maxDistance = 40;
  controls.autoRotate = !reduceMotion;
  controls.autoRotateSpeed = 0.35;
  controls.addEventListener('start', () => { controls.autoRotate = false; container.dispatchEvent(new CustomEvent('spinchange', { detail: false })); });

  scene.add(new THREE.AmbientLight(0x8899cc, 0.55));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(10, 4, 6);
  scene.add(sun);

  scene.add(makeStars());
  const { group: earthGroup, earth } = makeEarth();
  scene.add(earthGroup);

  // Moon orbit + moon
  const moonR = ldToRadius(1);
  const moonRing = circleLine(moonR, COLORS.moon, 0.9, true);
  scene.add(moonRing);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.27, 32, 32), new THREE.MeshStandardMaterial({ color: 0xbfbfc8, roughness: 1 }));
  scene.add(moon);

  // guide circles 10 LD / 100 LD and the week dial
  const r10 = ldToRadius(10), r100 = ldToRadius(100), rDial = ldToRadius(260);
  scene.add(circleLine(r10, COLORS.guide, 0.7));
  scene.add(circleLine(r100, COLORS.guide, 0.7));
  scene.add(circleLine(rDial, COLORS.guide, 0.45));
  const ticks = [];
  for (let i = 0; i < 7; i++) {
    const t = -Math.PI / 2 + (i / 7) * Math.PI * 2;
    ticks.push(new THREE.Vector3(Math.cos(t) * (r10 - 0.6), 0, Math.sin(t) * (r10 - 0.6)), new THREE.Vector3(Math.cos(t) * rDial, 0, Math.sin(t) * rDial));
  }
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ticks), new THREE.LineBasicMaterial({ color: COLORS.guide, transparent: true, opacity: 0.35 })));

  const rocks = [];
  for (let i = 0; i < 8; i++) rocks.push(rockGeometry(i / 8));
  const hzRingTex = ringTexture('rgba(229,72,77,0.95)');
  const selTex = ringTexture('rgba(255,255,255,0.95)', 0.7);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  const asteroidGroup = new THREE.Group();
  scene.add(asteroidGroup);
  let items = [];          // { row, mesh, hit, trail, halo, base }
  let byId = new Map();
  let selectedId = null;
  let hoverId = null;
  let t0 = 0;
  const selSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: selTex, depthWrite: false, transparent: true }));
  selSprite.visible = false;
  scene.add(selSprite);

  // HTML labels (days, guides, picked asteroids)
  const labelLayer = container.querySelector('#scene-labels');
  const labels = []; // { el, pos: Vector3, cls }
  function addLabel(text, pos, cls) {
    const el = document.createElement('span');
    el.className = `s-label ${cls || ''}`;
    el.textContent = text;
    labelLayer.appendChild(el);
    const l = { el, pos };
    labels.push(l);
    return l;
  }
  addLabel('Luna, 1 LD', new THREE.Vector3(moonR * Math.cos(0.5), 0, moonR * Math.sin(0.5)), 'moon');
  addLabel('10 LD', new THREE.Vector3(0, 0, r10), 'guide');
  addLabel('100 LD', new THREE.Vector3(0, 0, r100), 'guide');
  let dayLabels = [];
  let pickLabels = [];

  function clearAsteroids() {
    for (const it of items) {
      asteroidGroup.remove(it.base);
      it.mesh.material.dispose();
      it.trail.geometry.dispose();
      it.trail.material.dispose();
      if (it.halo) it.halo.material.dispose();
    }
    items = [];
    byId = new Map();
  }

  function setData(rows, startMs, fmtDay) {
    clearAsteroids();
    t0 = startMs;
    dayLabels.forEach((l) => l.el.remove());
    dayLabels = [];
    for (let i = 0; i < 7; i++) {
      const t = -Math.PI / 2 + ((i + 0.5) / 7) * Math.PI * 2;
      const r = rDial + 0.9;
      const l = addLabel(fmtDay(new Date(startMs + i * DAY_MS)), new THREE.Vector3(Math.cos(t) * r, 0, Math.sin(t) * r), 'day');
      dayLabels.push(l);
    }
    const maxD = Math.max(60, ...rows.map((r) => r.diam));
    for (const row of rows) {
      const frac = Math.min(Math.max((row.time - t0) / (7 * DAY_MS), 0), 1);
      const ang = -Math.PI / 2 + frac * Math.PI * 2;
      const r = ldToRadius(row.ld);
      const hv = hash(row.id);
      const pos = new THREE.Vector3(Math.cos(ang) * r, (hv - 0.5) * 0.12 * r, Math.sin(ang) * r);
      const size = 0.07 + 0.3 * Math.sqrt(row.diam / maxD);

      const base = new THREE.Group();
      base.position.copy(pos);
      const mat = new THREE.MeshStandardMaterial({
        color: row.hazard ? 0x8a3a36 : 0x7d8796,
        emissive: row.hazard ? COLORS.hz : COLORS.safe,
        emissiveIntensity: row.hazard ? 0.55 : 0.28,
        roughness: 0.95, metalness: 0.05, flatShading: true, transparent: true,
      });
      const mesh = new THREE.Mesh(rocks[Math.floor(hv * rocks.length) % rocks.length], mat);
      mesh.scale.setScalar(size);
      mesh.rotation.set(hv * 6, hv * 3, hv * 9);
      base.add(mesh);

      const hit = new THREE.Mesh(new THREE.SphereGeometry(Math.max(size * 1.7, 0.32), 8, 8), hitMat);
      hit.userData.id = row.id;
      base.add(hit);

      // trail along the direction of motion (tangent, i.e. towards the past), length ∝ speed
      const tangent = new THREE.Vector3(Math.sin(ang), 0, -Math.cos(ang));
      const len = 0.25 + row.speed * 0.045;
      const tg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), tangent.clone().multiplyScalar(len)]);
      const tc = row.hazard ? COLORS.hz : COLORS.safe;
      tg.setAttribute('color', new THREE.Float32BufferAttribute([tc.r, tc.g, tc.b, 0.04, 0.05, 0.12], 3));
      const trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      base.add(trail);

      let halo = null;
      if (row.hazard) {
        halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: hzRingTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        halo.scale.setScalar(size * 4.2);
        base.add(halo);
      }
      asteroidGroup.add(base);
      const it = { row, mesh, hit, trail, halo, base, size, spin: 0.2 + hv * 0.8 };
      items.push(it);
      byId.set(row.id, it);
    }
    selectedId = null;
    selSprite.visible = false;
  }

  function setLabels(picks) {
    pickLabels.forEach((l) => { l.el.remove(); labels.splice(labels.indexOf(l), 1); });
    pickLabels = [];
    for (const { id, text, cls } of picks) {
      const it = byId.get(id);
      if (!it) continue;
      const l = addLabel(text, it.base.position, `pick ${cls || ''}`);
      l.offset = it.size + 0.25;
      pickLabels.push(l);
    }
  }

  function setFilter(visibleIds) {
    for (const it of items) {
      const on = visibleIds.has(it.row.id);
      it.mesh.material.opacity = on ? 1 : 0.12;
      it.trail.material.opacity = on ? 0.85 : 0.05;
      if (it.halo) it.halo.visible = on;
      it.hit.userData.active = on;
    }
  }

  function select(id) {
    selectedId = id;
    const it = byId.get(id);
    selSprite.visible = !!it;
    if (it) {
      selSprite.position.copy(it.base.position);
      selSprite.scale.setScalar(it.size * 5.5);
    }
  }

  // picking
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tooltip = container.querySelector('#scene-tooltip');
  function pick(ev) {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(items.filter((i) => i.hit.userData.active !== false).map((i) => i.hit), false);
    return hits.length ? hits[0].object.userData.id : null;
  }
  let downAt = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) return;
    const id = pick(e);
    if (id) { select(id); onSelect && onSelect(id); }
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const id = pick(e);
    hoverId = id;
    renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
    if (id && onHover) {
      const rect = container.getBoundingClientRect();
      tooltip.innerHTML = onHover(id);
      tooltip.hidden = false;
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      tooltip.style.left = `${Math.min(x + 16, rect.width - tooltip.offsetWidth - 8)}px`;
      tooltip.style.top = `${Math.max(y - tooltip.offsetHeight - 12, 8)}px`;
    } else tooltip.hidden = true;
  });
  renderer.domElement.addEventListener('pointerleave', () => { tooltip.hidden = true; hoverId = null; });

  // camera helpers
  let camTarget = null;
  function zoom(f) {
    const d = THREE.MathUtils.clamp(camera.position.length() * f, controls.minDistance, controls.maxDistance);
    camTarget = camera.position.clone().setLength(d);
  }
  function topView() { camTarget = new THREE.Vector3(0.001, 24, 0.6); }
  function setSpin(on) { controls.autoRotate = on && !reduceMotion; }

  function resize() {
    const cv = renderer.domElement;
    const w = cv.clientWidth || container.clientWidth, h = cv.clientHeight || container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole dial in frame on narrow screens
    camera.fov = w / h < 1.2 ? 56 : 42;
    // on wide screens shift the view right so the Earth isn't hidden behind the title
    if (w > 860) camera.setViewOffset(w, h, -w * 0.03, -h * 0.03, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  if (renderer.domElement.clientWidth / renderer.domElement.clientHeight < 1.2) { HOME.set(0, 22, 17); camera.position.copy(HOME); }
  new ResizeObserver(resize).observe(renderer.domElement);
  resize();

  // render loop, paused when the scene is off-screen
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 }).observe(container);
  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();
  function frame() {
    requestAnimationFrame(frame);
    if (!visible) { clock.getDelta(); return; }
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    if (camTarget) {
      camera.position.lerp(camTarget, 0.12);
      if (camera.position.distanceTo(camTarget) < 0.02) camTarget = null;
    }
    controls.update();
    earth.rotation.y += dt * 0.08;
    const ma = t * 0.05;
    moon.position.set(Math.cos(ma) * moonR, 0, Math.sin(ma) * moonR);
    for (const it of items) {
      it.mesh.rotation.x += dt * it.spin * 0.6;
      it.mesh.rotation.y += dt * it.spin;
      if (it.halo) it.halo.material.opacity = 0.55 + 0.45 * Math.sin(t * 3 + it.spin * 10);
      const s = it.row.id === hoverId || it.row.id === selectedId ? 1.25 : 1;
      it.base.scale.setScalar(THREE.MathUtils.lerp(it.base.scale.x, s, 0.2));
    }
    if (selSprite.visible) selSprite.material.rotation = t * 0.6;
    renderer.render(scene, camera);

    // project labels
    const cv = renderer.domElement;
    const w = cv.clientWidth, h = cv.clientHeight, oy = cv.offsetTop;
    for (const l of labels) {
      tmp.copy(l.pos);
      if (l.offset) tmp.y += l.offset;
      tmp.project(camera);
      const hide = tmp.z > 1 || Math.abs(tmp.x) > 1.05 || Math.abs(tmp.y) > 1.05;
      l.el.style.opacity = hide ? 0 : '';
      l.el.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * w}px, ${(-tmp.y * 0.5 + 0.5) * h + oy}px) translate(-50%, -100%)`;
    }
  }
  frame();

  return { setData, setFilter, setLabels, select, zoom, topView, setSpin, home: () => { camTarget = HOME.clone(); } };
}
