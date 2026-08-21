import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STATUS, SUMMARY_ORDER, CASES, ALL_FDI } from './cases.js';

/* ------------------------------------------------------------------ *
 * Renderer, scene, camera
 * ------------------------------------------------------------------ */

const stage = document.getElementById('stage');

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = null;

const camera = new THREE.PerspectiveCamera(29, innerWidth / innerHeight, 1, 2000);
camera.position.set(0, 3, 118);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 42;
controls.maxDistance = 260;
controls.target.set(0, 0, 0);

/* ------------------------------------------------------------------ *
 * Lighting. A small procedural environment gives the enamel something
 * to reflect -- without it, clearcoat has nothing to work with and the
 * teeth read as flat plastic.
 * ------------------------------------------------------------------ */

function buildEnvironment() {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(400, 400, 400),
    new THREE.MeshStandardMaterial({ side: THREE.BackSide, color: 0x3b444f, roughness: 1 })
  );
  env.add(room);

  const panel = (w, h, color, intensity, pos, rot) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) })
    );
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    env.add(m);
  };

  panel(260, 140, 0xffffff, 4.2, [0, 170, 40], [Math.PI / 2, 0, 0]);      // soft box above
  panel(150, 220, 0xdfe9ff, 1.5, [-180, 20, 60], [0, Math.PI / 2, 0]);    // cool fill left
  panel(150, 220, 0xffdfc0, 2.0, [180, 20, 60], [0, -Math.PI / 2, 0]);    // warm fill right
  panel(220, 120, 0xffffff, 1.2, [0, -140, 30], [-Math.PI / 2, 0, 0]);    // bounce below

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(env, 0.03);
  pmrem.dispose();
  return target.texture;
}

scene.environment = buildEnvironment();

const key = new THREE.DirectionalLight(0xfff3e4, 2.2);
key.position.set(40, 78, 96);
scene.add(key);

const rim = new THREE.DirectionalLight(0xc8dcff, 0.95);
rim.position.set(-70, 30, -80);
scene.add(rim);

scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x2e2220, 0.55));

/* ------------------------------------------------------------------ *
 * Model
 * ------------------------------------------------------------------ */

const root = new THREE.Group();
scene.add(root);

const teeth = new Map();      // fdi -> mesh
const gums = { upper: null, lower: null };
let archFilter = 'both';
let gumsOn = true;
let anatomy = {};             // fdi -> metadata from teeth.json
let currentCase = CASES[0];
let viewMode = 'patient';
let selected = null;
let hovered = null;

const GHOST_COLOR = new THREE.Color(0x8fa0b5);

function makeMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xf0ecdf,
    roughness: 0.26,
    metalness: 0.0,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
    sheen: 0.25,
    sheenColor: new THREE.Color(0xfff4e2),
    envMapIntensity: 1.15,
  });
}

// Single-file builds inline the model instead of fetching it, so the page can
// be published as one self-contained document. Normal builds fetch as usual.
function inlineBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function load() {
  const loader = new GLTFLoader();
  const [gltf, meta] = await Promise.all([
    window.__TEETH_GLB
      ? loader.parseAsync(inlineBuffer(window.__TEETH_GLB), '')
      : loader.loadAsync('./models/teeth.glb'),
    window.__TEETH_META
      ? Promise.resolve(window.__TEETH_META)
      : fetch('./models/teeth.json').then((r) => r.json()),
  ]);
  anatomy = meta.teeth;

  gltf.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const m = /^T(\d+)$/.exec(obj.name);
    if (m) {
      obj.material = makeMaterial();
      obj.userData.fdi = Number(m[1]);
      teeth.set(Number(m[1]), obj);
    } else {
      obj.material = new THREE.MeshPhysicalMaterial({
        color: 0xb85c5c,
        roughness: 0.78,
        metalness: 0.0,
        clearcoat: 0.1,
        clearcoatRoughness: 0.6,
        sheen: 0.35,
        sheenColor: new THREE.Color(0xff9b9b),
        envMapIntensity: 0.85,
      });
      gums[/Upper/.test(obj.name) ? 'upper' : 'lower'] = obj;
    }
  });

  root.add(gltf.scene);
  applyVisibility();
  document.getElementById('loader').classList.add('done');
  applyCase(currentCase);
}

/* ------------------------------------------------------------------ *
 * Applying a chart to the model
 * ------------------------------------------------------------------ */

function statusOf(fdi) {
  return currentCase.chart[fdi] || { status: 'sound', planned: false, note: '' };
}

function paint(fdi) {
  const mesh = teeth.get(fdi);
  if (!mesh) return;
  const entry = statusOf(fdi);
  const def = STATUS[entry.status] || STATUS.sound;
  const mat = mesh.material;

  if (viewMode === 'clinical') {
    mat.color.setHex(def.clinical);
    mat.metalness = 0;
    mat.roughness = 0.55;
    mat.clearcoat = 0.0;
    mat.envMapIntensity = 0.5;
  } else {
    const p = def.patient;
    mat.color.setHex(p.color);
    mat.metalness = p.metalness;
    mat.roughness = p.roughness;
    mat.clearcoat = p.clearcoat;
    mat.envMapIntensity = p.metalness > 0.5 ? 1.6 : 1.15;
  }

  const ghost = !!def.ghost;
  mat.transparent = ghost;
  mat.opacity = ghost ? (viewMode === 'clinical' ? 0.28 : 0.16) : 1;
  mat.depthWrite = !ghost;

  // Planned work glows faintly so a patient can see what is not there yet.
  const isSelected = selected === fdi;
  const isHovered = hovered === fdi;
  if (isSelected) {
    mat.emissive.setHex(0x4db6ac);
    mat.emissiveIntensity = 0.55;
  } else if (isHovered) {
    mat.emissive.setHex(0xffffff);
    mat.emissiveIntensity = 0.16;
  } else if (ghost) {
    mat.emissive.setHex(0x6f8cae);
    mat.emissiveIntensity = 0.7;
  } else if (entry.planned) {
    mat.emissive.setHex(0xe0a33c);
    mat.emissiveIntensity = 0.2;
  } else {
    mat.emissive.setHex(0x000000);
    mat.emissiveIntensity = 0;
  }
  mat.needsUpdate = true;
}

function repaint() {
  ALL_FDI.forEach(paint);
}

function applyCase(kase) {
  currentCase = kase;
  selected = null;
  repaint();
  renderSummary();
  renderDetail();
  document.getElementById('caseTitle').textContent = kase.title;
  document.getElementById('caseSummary').textContent = kase.summary;
  setCaption(kase.title, kase.summary);
}

/* ------------------------------------------------------------------ *
 * Panels
 * ------------------------------------------------------------------ */

function counts() {
  const out = {};
  for (const fdi of ALL_FDI) {
    const e = statusOf(fdi);
    if (!out[e.status]) out[e.status] = { total: 0, planned: 0 };
    out[e.status].total += 1;
    if (e.planned) out[e.status].planned += 1;
  }
  return out;
}

function renderSummary() {
  const c = counts();
  const missing = c.missing ? c.missing.total : 0;
  const planned = ALL_FDI.filter((f) => statusOf(f).planned).length;

  document.getElementById('presentCount').textContent = String(32 - missing);
  document.getElementById('planCount').textContent = String(planned);

  const host = document.getElementById('tallies');
  host.innerHTML = '';
  for (const status of SUMMARY_ORDER) {
    const n = c[status];
    if (!n || !n.total) continue;
    const def = STATUS[status];
    const row = document.createElement('div');
    row.className = 'tally';
    row.innerHTML =
      `<span class="dot" style="background:#${def.clinical.toString(16).padStart(6, '0')}"></span>` +
      `<span class="name">${def.label}</span>` +
      (n.planned ? `<span class="plan">${n.planned} planned</span>` : '') +
      `<span class="n">${n.total}</span>`;
    host.appendChild(row);
  }
  if (!host.children.length) {
    host.innerHTML = '<p class="empty">Nothing charted — every tooth is sound.</p>';
  }
}

function renderDetail() {
  const host = document.getElementById('detail');
  if (selected === null) {
    host.innerHTML = '<p class="empty">Click any tooth to see what it is and what is planned for it.</p>';
    return;
  }
  const info = anatomy[selected] || {};
  const entry = statusOf(selected);
  const def = STATUS[entry.status] || STATUS.sound;
  const hex = `#${def.clinical.toString(16).padStart(6, '0')}`;

  host.innerHTML =
    `<div class="head">
       <span class="fdi">${selected}</span>
       <span class="who">${info.name || ''}<small>Universal #${info.universal || '—'} &middot; ${info.roots || 1} root${info.roots > 1 ? 's' : ''}</small></span>
     </div>
     <span class="chip"><span class="dot" style="background:${hex}"></span>${def.label}${entry.planned ? ' &middot; planned' : ''}</span>
     ${def.blurb ? `<p class="blurb">${def.blurb}</p>` : ''}
     ${entry.note ? `<p class="note">${entry.note}</p>` : ''}`;
}

function setCaption(title, body) {
  const cap = document.getElementById('caption');
  cap.querySelector('h3').textContent = title;
  cap.querySelector('p').textContent = body;
}

/* ------------------------------------------------------------------ *
 * Picking
 * ------------------------------------------------------------------ */

const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt = null;

function pick(event) {
  pointer.x = (event.clientX / innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects([...teeth.values()].filter((m) => m.visible), false);
  return hits.length ? hits[0].object.userData.fdi : null;
}

renderer.domElement.addEventListener('pointermove', (e) => {
  const fdi = pick(e);
  if (fdi === hovered) return;
  const previous = hovered;
  hovered = fdi;
  if (previous !== null) paint(previous);
  if (fdi !== null) paint(fdi);
  renderer.domElement.style.cursor = fdi !== null ? 'pointer' : 'grab';
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  downAt = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  downAt = null;
  if (moved > 5) return;            // that was a drag, not a click

  const fdi = pick(e);
  const previous = selected;
  selected = fdi;
  if (previous !== null) paint(previous);
  if (fdi !== null) paint(fdi);
  renderDetail();

  if (fdi !== null) {
    const entry = statusOf(fdi);
    const def = STATUS[entry.status] || STATUS.sound;
    const info = anatomy[fdi] || {};
    setCaption(
      `${def.label}${entry.planned ? ' — planned' : ''} · ${info.short || ''}`,
      def.blurb || 'This tooth is healthy and needs no treatment.'
    );
  } else {
    setCaption(currentCase.title, currentCase.summary);
  }
});

/* ------------------------------------------------------------------ *
 * Arch isolation and camera presets
 * ------------------------------------------------------------------ */

function applyVisibility() {
  for (const [fdi, mesh] of teeth) {
    const which = (anatomy[fdi] || {}).arch;
    mesh.visible = archFilter === 'both' || which === archFilter;
  }
  for (const which of ['upper', 'lower']) {
    const g = gums[which];
    if (g) g.visible = gumsOn && (archFilter === 'both' || which === archFilter);
  }
}

// An occlusal view only works if the opposing arch is out of the way, which
// is exactly how these views are taken in the clinic.
const VIEWS = {
  front: { pos: [0, 3, 118], arch: 'both' },
  upper: { pos: [0, -128, 14], arch: 'upper' },
  lower: { pos: [0, 128, 14], arch: 'lower' },
  right: { pos: [-108, 6, 46], arch: 'both' },
  left: { pos: [108, 6, 46], arch: 'both' },
};

// Time based rather than per-frame, so the fly-to takes the same 0.9s on a
// fast GPU and on a laptop struggling with software rendering.
const FLY_SECONDS = 0.9;
let camFrom = null;
let camGoal = null;
let camT = 0;

function goTo(name) {
  const v = VIEWS[name];
  if (!v) return;
  camFrom = camera.position.clone();
  camGoal = new THREE.Vector3(...v.pos);
  camT = 0;
  archFilter = v.arch;
  applyVisibility();
}

const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/* ------------------------------------------------------------------ *
 * UI wiring
 * ------------------------------------------------------------------ */

const caseSelect = document.getElementById('caseSelect');
CASES.forEach((c, i) => {
  const opt = document.createElement('option');
  opt.value = String(i);
  opt.textContent = c.title;
  caseSelect.appendChild(opt);
});
caseSelect.addEventListener('change', () => applyCase(CASES[Number(caseSelect.value)]));

document.querySelectorAll('#viewMode button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#viewMode button').forEach((b) => b.classList.remove('on'));
    btn.classList.add('on');
    viewMode = btn.dataset.mode;
    repaint();
  });
});

document.querySelectorAll('#bottom button[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#bottom button[data-view]').forEach((b) => b.classList.remove('on'));
    btn.classList.add('on');
    goTo(btn.dataset.view);
  });
});

const gumBtn = document.getElementById('gumBtn');
gumBtn.addEventListener('click', () => {
  gumsOn = !gumBtn.classList.contains('on');
  gumBtn.classList.toggle('on', gumsOn);
  applyVisibility();
});

const spinBtn = document.getElementById('spinBtn');
spinBtn.addEventListener('click', () => {
  const on = !spinBtn.classList.contains('on');
  spinBtn.classList.toggle('on', on);
  controls.autoRotate = on;
  controls.autoRotateSpeed = 0.9;
});

const presentBtn = document.getElementById('presentBtn');
presentBtn.addEventListener('click', () => {
  const on = !document.body.classList.contains('present');
  document.body.classList.toggle('present', on);
  presentBtn.classList.toggle('on', on);
  presentBtn.textContent = on ? 'Exit' : 'Present';
});

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('present')) presentBtn.click();
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

setTimeout(() => { document.getElementById('hint').style.opacity = '0'; }, 6000);

/* ------------------------------------------------------------------ *
 * Loop
 * ------------------------------------------------------------------ */

// Exposed for debugging and for driving the viewer from automated checks.
window.__dental = { camera, controls, scene, teeth, goTo, get selected() { return selected; } };

renderer.setAnimationLoop(() => {
  if (camGoal) {
    // OrbitControls rebuilds the camera position from its own damped state
    // every update, so damping has to stand down while a preset is flying.
    controls.enableDamping = false;
    camT = Math.min(1, camT + clock.getDelta() / FLY_SECONDS);
    camera.position.lerpVectors(camFrom, camGoal, easeInOut(camT));
    if (camT >= 1) {
      camGoal = null;
      controls.enableDamping = true;
      clock.getDelta();
    }
  } else {
    clock.getDelta();
  }
  controls.update();
  renderer.render(scene, camera);
});

load().catch((err) => {
  console.error(err);
  document.getElementById('loader').innerHTML =
    '<p style="color:#8d97a6;font:14px sans-serif">Could not load the model. ' +
    'Serve this folder over http (see README) rather than opening the file directly.</p>';
});
