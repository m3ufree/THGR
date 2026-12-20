import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

// ============================================================
//  THE XORROR GAME REBIRTH (THGR v0.1.0)
//  Ночь. Лес. Сороконожка и Белый Змей.
// ============================================================

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (n) => Math.floor(Math.random() * n);

const WORLD_R = 46;          // радиус игровой зоны
const CANISTERS = 6;
const PLAYER_SPEED = 4.4;
const PLAYER_RUN = 7.0;
const EYE_HEIGHT = 1.65;

const IS_TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
if (IS_TOUCH) document.body.classList.add('touch');

// ---------- DOM ----------
const canvas = document.getElementById('game-canvas');
const hud = document.getElementById('hud');
const hpBar = document.getElementById('hp-bar');
const batBar = document.getElementById('bat-bar');
const objectiveEl = document.getElementById('objective');
const msgEl = document.getElementById('msg');
const dmgEl = document.getElementById('dmg');
const menuOverlay = document.getElementById('menu-overlay');
const deathOverlay = document.getElementById('death-overlay');
const winOverlay = document.getElementById('win-overlay');
const deathStat = document.getElementById('death-stat');
const winStat = document.getElementById('win-stat');
const joyBase = document.getElementById('joy-base');
const joyKnob = document.getElementById('joy-knob');

// ---------- State ----------
const S = { started: false, playing: false, hp: 100, battery: 100, light: true, cans: 0, genReady: false, dead: false, won: false, time: 0, msgT: 0 };

const player = {
  pos: new THREE.Vector3(0, EYE_HEIGHT, 14),
  yaw: Math.PI, pitch: 0,
  vy: 0, runT: 0,
};

// ---------- Renderer ----------
let renderer, scene, camera;
let flashlight, moonLight, ambient;
const clock = new THREE.Clock();

function initGL() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !IS_TOUCH, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_TOUCH ? 1.5 : 2));
  renderer.shadowMap.enabled = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04050a);
  scene.fog = new THREE.FogExp2(0x04050a, 0.055);
  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 120);

  ambient = new THREE.AmbientLight(0x1a2030, 0.55);
  moonLight = new THREE.DirectionalLight(0x405080, 0.5);
  moonLight.position.set(12, 30, -8);
  scene.add(ambient, moonLight);

  flashlight = new THREE.SpotLight(0xfff2d0, 60, 34, 0.44, 0.45, 1.4);
  flashlight.position.set(0, 0, 0);
  scene.add(flashlight, flashlight.target);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    checkRotate();
  });
  checkRotate();
}

function checkRotate() {
  const ro = document.getElementById('rotate-overlay');
  if (!ro) return;
  const portrait = window.innerHeight > window.innerWidth * 1.15;
  if (IS_TOUCH && portrait && S.started) ro.classList.remove('hidden');
  else ro.classList.add('hidden');
  S.playing = S.started && !portrait;
}

// ---------- World ----------
let groundMesh = null;
const colliders = [];  // { x, z, r }

function makeGroundTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0b120a';
  ctx.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 900; k++) {
    ctx.fillStyle = ['#0d150b', '#090f08', '#101a0c', '#0a100c'][randInt(4)];
    ctx.fillRect(rand(0, 256), rand(0, 256), rand(2, 5), rand(2, 5));
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(24, 24);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildWorld() {
  for (const m of [...scene.children]) {
    if (m === camera || m === flashlight || m === flashlight.target || m === ambient || m === moonLight) continue;
    scene.remove(m);
  }
  colliders.length = 0;

  groundMesh = new THREE.Mesh(
    new THREE.CircleGeometry(WORLD_R + 14, 40),
    new THREE.MeshStandardMaterial({ map: makeGroundTexture(), roughness: 1 })
  );
  groundMesh.rotation.x = -Math.PI / 2;
  scene.add(groundMesh);

  // мёртвые деревья
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x1c140e, roughness: 1 });
  const branchMat = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 1 });
  for (let k = 0; k < 90; k++) {
    const ang = rand(0, Math.PI * 2), r = rand(7, WORLD_R);
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
    if (Math.hypot(x, z - 14) < 6) continue; // спавн игрока чистый
    const tree = new THREE.Group();
    const h = rand(4, 8);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(rand(0.12, 0.3), rand(0.3, 0.5), h, 6), trunkMat);
    trunk.position.y = h / 2;
    trunk.rotation.z = rand(-0.12, 0.12);
    tree.add(trunk);
    for (let b = 0; b < randInt(4); b++) {
      const bl = rand(1, 2.4);
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, bl, 5), branchMat);
      br.position.y = rand(h * 0.45, h * 0.9);
      br.rotation.z = rand(0.7, 1.5) * (Math.random() < 0.5 ? 1 : -1);
      br.rotation.y = rand(0, Math.PI * 2);
      tree.add(br);
    }
    tree.position.set(x, 0, z);
    scene.add(tree);
    colliders.push({ x, z, r: 0.55 });
  }

  // камни
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 1 });
  for (let k = 0; k < 26; k++) {
    const ang = rand(0, Math.PI * 2), r = rand(8, WORLD_R);
    const s = rand(0.5, 1.6);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
    rock.position.set(Math.cos(ang) * r, s * 0.4, Math.sin(ang) * r);
    rock.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    scene.add(rock);
    colliders.push({ x: rock.position.x, z: rock.position.z, r: s * 0.8 });
  }

  // полуразвалившийся сарай у генератора
  const shack = new THREE.Group();
  const wallM = new THREE.MeshStandardMaterial({ color: 0x2c2018, roughness: 1 });
  const w1 = new THREE.Mesh(new THREE.BoxGeometry(6, 3.2, 0.3), wallM); w1.position.set(-3, 1.6, -2);
  const w2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.2, 4), wallM); w2.position.set(-6, 1.6, 0);
  const w3 = new THREE.Mesh(new THREE.BoxGeometry(6, 0.3, 4), wallM); w3.position.set(-3, 3.2, 0); w3.rotation.z = 0.06;
  shack.add(w1, w2, w3);
  shack.position.set(-10, 0, -6);
  scene.add(shack);
  colliders.push({ x: -10, z: -8.2, r: 3.4 });
  colliders.push({ x: -12.2, z: -6, r: 2.4 });

  // генератор в центре
  const gen = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.4), new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.7, metalness: 0.4 }));
  body.position.y = 0.7;
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.9, 8), new THREE.MeshStandardMaterial({ color: 0x222226 }));
  pipe.position.set(0.8, 1.8, 0);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x441111, emissive: 0xaa1a1a, emissiveIntensity: S.genReady ? 2.4 : 0.25 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), lampMat);
  lamp.position.set(-0.7, 1.5, 0.6);
  gen.add(body, pipe, lamp);
  gen.position.set(0, 0, -2);
  scene.add(gen);
  colliders.push({ x: 0, z: -2, r: 1.6 });
  scene.userData.genLamp = lamp;

  spawnCanisters();
  spawnMonsters();
}

// ---------- Канистры ----------
const canisters = [];
function spawnCanisters() {
  for (const c of canisters) scene.remove(c.mesh);
  canisters.length = 0;
  const mat = new THREE.MeshStandardMaterial({ color: 0xa81a1a, roughness: 0.5, emissive: 0x550a0a, emissiveIntensity: 0.7 });
  for (let k = 0; k < CANISTERS; k++) {
    const ang = (k / CANISTERS) * Math.PI * 2 + rand(-0.4, 0.4);
    const r = rand(18, WORLD_R - 4);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.32), mat);
    mesh.position.set(Math.cos(ang) * r, 0.35 + Math.sin(S.time * 2) * 0.06, Math.sin(ang) * r);
    scene.add(mesh);
    canisters.push({ mesh, taken: false, ph: rand(0, 6) });
  }
}

// ---------- Монстры ----------
// 1) СОРОКОНОЖКА — красная, из сегментов, быстро скользит по земле
// 2) БЕЛЫЙ ЗМЕЙ — белый, ветвистые отростки, нависает и змеится
const monsters = [];

function buildCentipede() {
  const g = new THREE.Group();
  const segMat = new THREE.MeshStandardMaterial({ color: 0xb01818, roughness: 0.55, emissive: 0x2a0404, emissiveIntensity: 0.5 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x7a0e0e, roughness: 1 });
  const chain = [];
  // голова — отдельная группа, ориентирована по направлению движения
  const headG = new THREE.Group();
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 9, 8), segMat);
  head.scale.set(1.1, 0.85, 1.25);
  headG.add(head);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffd8a0, emissive: 0xffb040, emissiveIntensity: 2.2 });
  for (const ex of [-0.18, 0.18]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), eyeMat);
    eye.position.set(ex, 0.11, 0.45);
    headG.add(eye);
  }
  const mandM = new THREE.MeshStandardMaterial({ color: 0x2a0808, roughness: 0.4 });
  for (const mx of [-0.2, 0.2]) {
    const mand = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.4, 5), mandM);
    mand.rotation.x = Math.PI / 2;
    mand.position.set(mx, -0.05, 0.55);
    headG.add(mand);
  }
  g.add(headG);
  chain.push({ seg: headG, legs: [] });
  const N = 14;
  for (let i = 0; i < N; i++) {
    const s = 0.42 - i * 0.014;
    const seg = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 7), segMat);
    seg.scale.set(1.25, 0.75, 1);
    const pair = [];
    for (const lx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.05, 0.5, 5), legMat);
      leg.position.set(lx * 0.42, -0.18, 0);
      leg.rotation.z = lx * 0.9;
      seg.add(leg);
      pair.push(leg);
    }
    g.add(seg);
    chain.push({ seg, legs: pair });
  }
  g.userData.chain = chain;
  return g;
}

function buildSerpent() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.7, emissive: 0x202028, emissiveIntensity: 0.35 });
  const tendrilMat = new THREE.MeshStandardMaterial({ color: 0xc8c4bc, roughness: 0.8 });
  const chain = [];
  // голова
  const headG = new THREE.Group();
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 9, 8), bodyMat);
  head.scale.set(0.9, 1.15, 1.25);
  headG.add(head);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf0f0ff, emissiveIntensity: 2.6 });
  for (const ex of [-0.16, 0.16]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), eyeMat);
    eye.position.set(ex, 0.17, 0.45);
    headG.add(eye);
  }
  g.add(headG);
  chain.push({ seg: headG, tendrils: [] });
  const N = 9;
  for (let i = 0; i < N; i++) {
    const s = 0.5 - i * 0.03;
    const seg = new THREE.Mesh(new THREE.SphereGeometry(s, 9, 8), bodyMat);
    // ветвистые отростки вместо рук/ног — дети сегмента
    const tendrils = [];
    for (const tx of [-1, 1]) {
      const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.09, rand(0.9, 1.5), 5), tendrilMat);
      t1.position.set(tx * 0.5, -0.25, 0);
      t1.rotation.z = tx * rand(1.0, 1.7);
      t1.rotation.x = rand(-0.5, 0.5);
      seg.add(t1);
      const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, rand(0.5, 0.9), 5), tendrilMat);
      t2.position.set(tx * (0.5 + rand(0.3, 0.6)), -0.55 + rand(0, 0.4), rand(-0.2, 0.2));
      t2.rotation.z = tx * rand(1.4, 2.2);
      seg.add(t2);
      tendrils.push(t1, t2);
    }
    g.add(seg);
    chain.push({ seg, tendrils });
  }
  g.userData.chain = chain;
  return g;
}

function spawnMonsters() {
  for (const m of monsters) scene.remove(m.mesh);
  monsters.length = 0;
  // сороконожка
  let cm = buildCentipede();
  scene.add(cm);
  monsters.push({ mesh: cm, headPos: new THREE.Vector3(24, 0, 20), kind: 'centipede', dir: rand(0, 6.28), t: 0, speed: 5.4, dmg: 12, hitCd: 0, animT: 0 });
  // белый змей
  let sm = buildSerpent();
  scene.add(sm);
  monsters.push({ mesh: sm, headPos: new THREE.Vector3(-26, 0, -18), kind: 'serpent', dir: rand(0, 6.28), t: 0, speed: 4.4, dmg: 18, hitCd: 0, animT: 0 });
  for (const m of monsters) initChain(m);
}

function initChain(m) {
  const chain = m.mesh.userData.chain;
  const spacing = m.kind === 'centipede' ? 0.68 : 0.9;
  const hy = m.kind === 'centipede' ? 0.32 : 0.85;
  for (let i = 0; i < chain.length; i++) {
    chain[i].seg.position.set(
      m.headPos.x - Math.sin(m.dir) * i * spacing,
      hy - i * 0.01,
      m.headPos.z - Math.cos(m.dir) * i * spacing
    );
    chain[i].seg.rotation.y = m.dir;
  }
}

function chainFollow(m, spacing, headY) {
  const chain = m.mesh.userData.chain;
  // голова — первый элемент цепи, весь остальной хвост тянется за ней
  const head = chain[0].seg;
  head.position.set(m.headPos.x, headY, m.headPos.z);
  head.rotation.y = m.dir;
  let prev = head.position;
  for (let i = 1; i < chain.length; i++) {
    const seg = chain[i].seg;
    const dx = prev.x - seg.position.x, dz = prev.z - seg.position.z;
    const d = Math.hypot(dx, dz);
    if (d > spacing) {
      const k = (d - spacing) / d;
      seg.position.x += dx * k;
      seg.position.z += dz * k;
      seg.rotation.y = Math.atan2(dx, dz);
    }
    seg.position.y = (m.kind === 'centipede' ? 0.3 : 0.8) - i * 0.01 + Math.sin(m.animT * 3 - i * 0.55) * 0.05;
    prev = seg.position;
  }
}

function updateMonsters(dt) {
  for (const m of monsters) {
    m.animT += dt * (m.kind === 'centipede' ? 10 : 6);
    m.hitCd = Math.max(0, m.hitCd - dt);
    const dx = player.pos.x - m.headPos.x;
    const dz = player.pos.z - m.headPos.z;
    const d = Math.hypot(dx, dz);
    const sees = d < 17 || (S.light && d < 30);
    let speed = sees ? m.speed : 1.4;
    if (S.light && d < 26) speed *= 0.45; // свет замедляет
    if (sees) {
      m.dir = Math.atan2(dx, dz);
    } else {
      m.t -= dt;
      if (m.t <= 0) { m.dir = rand(0, Math.PI * 2); m.t = rand(1.5, 4); }
    }
    // не заходить в деревья (грубо)
    const step = speed * dt;
    const nx = m.headPos.x + Math.sin(m.dir) * step;
    const nz = m.headPos.z + Math.cos(m.dir) * step;
    const rr = Math.hypot(nx, nz);
    if (rr < WORLD_R - 2) { m.headPos.x = nx; m.headPos.z = nz; }
    else m.dir += 2.2;
    for (const c of colliders) {
      if (Math.hypot(nx - c.x, nz - c.z) < c.r + 0.6) { m.dir += rand(1.5, 2.5); break; }
    }

    const headY = m.kind === 'centipede' ? 0.32 : 0.85 + Math.sin(m.animT * 0.7) * 0.25;
    chainFollow(m, m.kind === 'centipede' ? 0.68 : 0.9, headY);

    // анимация конечностей
    const chain = m.mesh.userData.chain;
    for (let i = 0; i < chain.length; i++) {
      const sw = Math.sin(m.animT - i * 0.6);
      if (m.kind === 'centipede') {
        if (chain[i].legs[0]) chain[i].legs[0].rotation.x = sw * 0.5;
        if (chain[i].legs[1]) chain[i].legs[1].rotation.x = -sw * 0.5;
      } else if (chain[i].tendrils.length) {
        chain[i].tendrils[0].rotation.x = sw * 0.35;
        chain[i].tendrils[2].rotation.x = -sw * 0.45;
      }
    }

    // атака
    if (d < 1.5 && m.hitCd <= 0 && !S.dead) {
      m.hitCd = 1.6;
      damagePlayer(m.dmg);
      player.pos.x -= (dx / (d || 1)) * 2.4;
      player.pos.z -= (dz / (d || 1)) * 2.4;
      playScream();
      S.shakeT = 0.5;
    }
  }
}

// ---------- Звук (WebAudio, всё синтез) ----------
let AC = null, master = null;
function initAudio() {
  if (AC) return;
  AC = new (window.AudioContext || window.webkitAudioContext)();
  master = AC.createGain();
  master.gain.value = 0.5;
  master.connect(AC.destination);
  // ветер
  const buf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const wind = AC.createBufferSource();
  wind.buffer = buf; wind.loop = true;
  const wf = AC.createBiquadFilter();
  wf.type = 'lowpass'; wf.frequency.value = 320;
  const wg = AC.createGain(); wg.gain.value = 0.045;
  wind.connect(wf); wf.connect(wg); wg.connect(master);
  wind.start();
}
function playScream() {
  if (!AC) return;
  const t = AC.currentTime;
  const o = AC.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(rand(600, 900), t);
  o.frequency.exponentialRampToValueAtTime(rand(120, 200), t + 0.4);
  const g = AC.createGain();
  g.gain.setValueAtTime(0.3, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + 0.5);
}
function playHiss() {
  if (!AC) return;
  const t = AC.currentTime;
  const buf = AC.createBuffer(1, AC.sampleRate * 0.4, AC.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = AC.createBufferSource(); src.buffer = buf;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3800; f.Q.value = 0.8;
  const g = AC.createGain(); g.gain.value = 0.22;
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t);
}
let beatT = 0;
function playHeartbeat(dt, intensity) {
  if (!AC || intensity <= 0) return;
  beatT -= dt * (0.8 + intensity * 1.6);
  if (beatT <= 0) {
    beatT = 1;
    const t = AC.currentTime;
    for (const [off, vol] of [[0, 0.28], [0.16, 0.2]]) {
      const o = AC.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(58, t + off);
      o.frequency.exponentialRampToValueAtTime(38, t + off + 0.1);
      const g = AC.createGain();
      g.gain.setValueAtTime(vol, t + off);
      g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.12);
      o.connect(g); g.connect(master);
      o.start(t + off); o.stop(t + off + 0.14);
    }
  }
}

// ---------- Управление ----------
const keys = {};
window.addEventListener('keydown', (e) => {
  if (!S.started) return;
  keys[e.code] = true;
  if (e.code === 'KeyF') toggleLight();
  if (e.code === 'KeyE') tryInteract();
  if (e.code === 'Escape' && S.playing) { S.playing = false; }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

canvas.addEventListener('click', () => {
  if (!S.started || S.playing || IS_TOUCH) return;
  canvas.requestPointerLock();
});
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && S.started && !IS_TOUCH) S.playing = false;
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas) {
    player.yaw -= e.movementX * 0.0023;
    player.pitch = clamp(player.pitch - e.movementY * 0.0023, -1.35, 1.35);
  } else if (mouseDrag.on && S.playing) {
    // запасной вариант: осмотр с зажатой ЛКМ, если pointer lock не сработал
    player.yaw -= (e.clientX - mouseDrag.x) * 0.004;
    player.pitch = clamp(player.pitch - (e.clientY - mouseDrag.y) * 0.004, -1.35, 1.35);
    mouseDrag.x = e.clientX; mouseDrag.y = e.clientY;
  }
});
const mouseDrag = { on: false, x: 0, y: 0 };
window.addEventListener('mousedown', (e) => { if (S.playing && e.button === 0) { mouseDrag.on = true; mouseDrag.x = e.clientX; mouseDrag.y = e.clientY; } });
window.addEventListener('mouseup', () => { mouseDrag.on = false; });

// touch — слушаем window, иначе джойстик-див перехватывает касания и канвас их не видит
const touchInput = { moveId: null, lookId: null, mx: 0, mz: 0, lx: 0, ly: 0 };
const JOY_R = 46;
let joyCenter = { x: 0, y: 0 };
window.addEventListener('touchstart', (e) => {
  if (!S.started || !S.playing) return;
  for (const t of e.changedTouches) {
    if (t.target.closest && t.target.closest('.tbtn, .menu-btn, .overlay')) continue;
    e.preventDefault();
    const r = joyBase.getBoundingClientRect();
    joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    if (touchInput.moveId === null && Math.hypot(t.clientX - joyCenter.x, t.clientY - joyCenter.y) < 150) {
      touchInput.moveId = t.identifier;
    } else if (touchInput.lookId === null) {
      touchInput.lookId = t.identifier;
      touchInput.lx = t.clientX; touchInput.ly = t.clientY;
    }
  }
}, { passive: false });
window.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === touchInput.moveId) {
      e.preventDefault();
      const dx = t.clientX - joyCenter.x, dy = t.clientY - joyCenter.y;
      const d = Math.hypot(dx, dy) || 1;
      const m = Math.min(d, JOY_R);
      touchInput.mx = (dx / d) * (m / JOY_R);
      touchInput.mz = (dy / d) * (m / JOY_R);
      joyKnob.style.left = 38 + (dx / d) * m * 0.8 + 'px';
      joyKnob.style.top = 38 + (dy / d) * m * 0.8 + 'px';
    } else if (t.identifier === touchInput.lookId) {
      e.preventDefault();
      player.yaw -= (t.clientX - touchInput.lx) * 0.0042;
      player.pitch = clamp(player.pitch - (t.clientY - touchInput.ly) * 0.0042, -1.35, 1.35);
      touchInput.lx = t.clientX; touchInput.ly = t.clientY;
    }
  }
}, { passive: false });
window.addEventListener('touchend', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === touchInput.moveId) {
      touchInput.moveId = null; touchInput.mx = 0; touchInput.mz = 0;
      joyKnob.style.left = '38px'; joyKnob.style.top = '38px';
    }
    if (t.identifier === touchInput.lookId) touchInput.lookId = null;
  }
});

function toggleLight() {
  if (S.battery <= 0 && !S.light) return;
  S.light = !S.light;
  playHiss();
  showMsg(S.light ? '🔦 Фонарь включён' : '🌑 Фонарь выключен');
}
document.getElementById('btn-light').addEventListener('touchstart', (e) => { e.preventDefault(); toggleLight(); });
document.getElementById('btn-light').addEventListener('click', toggleLight);

// бег на телефоне — кнопка-переключатель
let touchRun = false;
const btnRun = document.getElementById('btn-run');
btnRun.addEventListener('touchstart', (e) => { e.preventDefault(); touchRun = !touchRun; btnRun.style.borderColor = touchRun ? '#d8c81a' : 'rgba(200,200,200,0.3)'; });

// ---------- Геймплей ----------
function showMsg(text) {
  msgEl.textContent = text;
  msgEl.style.opacity = 1;
  S.msgT = 2.4;
}
function damagePlayer(amount) {
  if (S.dead || S.won) return;
  S.hp = Math.max(0, S.hp - amount);
  updateHud();
  dmgEl.style.transition = 'none';
  dmgEl.style.opacity = 0.85;
  requestAnimationFrame(() => {
    dmgEl.style.transition = 'opacity 0.7s';
    dmgEl.style.opacity = 0;
  });
  if (S.hp <= 0) die();
}
function die() {
  S.dead = true;
  S.playing = false;
  document.exitPointerLock && document.exitPointerLock();
  jumpscare();
  setTimeout(() => {
    deathStat.textContent = 'канистры: ' + S.cans + '/' + CANISTERS + ' · продержался: ' + Math.floor(S.time) + ' сек';
    deathOverlay.classList.remove('hidden');
  }, 1000);
  if (AC) { master.gain.value = 0.12; setTimeout(() => master && (master.gain.value = 0.5), 1200); }
}
// ---------- СКРИМЕР 💀 ----------
const scareOverlay = document.getElementById('scare-overlay');
const scareImg = document.getElementById('scare-img');
let scareT = 0;
let scareCd = rand(25, 45);
let scareFaceURL = null;
let firstScare = true; // первый близкий контакт — скример гарантированно

function buildScareFace() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 512, 512);
  // бледное лицо
  ctx.fillStyle = '#cfc8be';
  ctx.beginPath(); ctx.ellipse(256, 270, 150, 205, 0.03, 0, Math.PI * 2); ctx.fill();
  const grad = ctx.createRadialGradient(256, 270, 60, 256, 270, 215);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.8)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.ellipse(256, 270, 150, 205, 0.03, 0, Math.PI * 2); ctx.fill();
  // провалы глазниц
  ctx.fillStyle = '#000';
  ctx.beginPath(); ctx.ellipse(194, 215, 36, 50, 0.12, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(318, 215, 36, 50, -0.12, 0, Math.PI * 2); ctx.fill();
  // зрачки-точки
  ctx.fillStyle = '#fff';
  ctx.fillRect(190, 209, 8, 8);
  ctx.fillRect(314, 209, 8, 8);
  // разинутый рваный рот
  ctx.fillStyle = '#050202';
  ctx.beginPath(); ctx.ellipse(256, 365, 54, 88, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#b8ac9c';
  for (let i = 0; i < 6; i++) ctx.fillRect(214 + i * 16, 288 + (i % 2 ? 7 : 0), 9, 17);
  // потёки
  ctx.strokeStyle = '#7a0e0e';
  ctx.lineWidth = 6;
  for (let i = 0; i < 8; i++) {
    const x = rand(120, 395);
    ctx.beginPath();
    ctx.moveTo(x, rand(300, 380));
    ctx.lineTo(x + rand(-9, 9), rand(435, 505));
    ctx.stroke();
  }
  // шум
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let i = 0; i < 700; i++) ctx.fillRect(rand(0, 512), rand(0, 512), 2, 2);
  return c.toDataURL();
}

function jumpscare() {
  if (S.dead && !scareT) { /* смерть уже скримерит */ }
  if (!scareFaceURL) scareFaceURL = buildScareFace();
  scareImg.src = scareFaceURL;
  scareImg.style.animation = 'none';
  void scareImg.offsetWidth;
  scareImg.style.animation = '';
  scareOverlay.classList.remove('hidden');
  playScareScream();
  S.shakeT = 1.2;
  scareT = 0.9;
  if (navigator.vibrate) { try { navigator.vibrate([150, 60, 350]); } catch (e) {} }
}

function playScareScream() {
  if (!AC) return;
  const t = AC.currentTime;
  for (let k = 0; k < 5; k++) {
    const o = AC.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(rand(700, 1250), t);
    o.frequency.exponentialRampToValueAtTime(rand(80, 170), t + 0.75);
    const g = AC.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.9);
  }
  const buf = AC.createBuffer(1, AC.sampleRate * 0.5, AC.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 1.4);
  const src = AC.createBufferSource();
  src.buffer = buf;
  const f = AC.createBiquadFilter();
  f.type = 'highpass'; f.frequency.value = 850;
  const g = AC.createGain();
  g.gain.value = 0.55;
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t);
}

function win() {
  S.won = true;
  S.playing = false;
  document.exitPointerLock && document.exitPointerLock();
  winStat.textContent = 'продержался: ' + Math.floor(S.time) + ' сек · здоровье: ' + Math.floor(S.hp) + '%';
  winOverlay.classList.remove('hidden');
}
function tryInteract() {
  if (!S.playing) return;
  // подбор канистр теперь автоматический — эта функция осталась для E-совместимости
  collectNearby();
}

function collectNearby() {
  for (const c of canisters) {
    if (c.taken) continue;
    if (c.mesh.position.distanceTo(player.pos) < 1.9) {
      c.taken = true;
      c.mesh.visible = false;
      S.cans++;
      playHiss();
      updateHud();
      if (S.cans >= CANISTERS) {
        S.genReady = true;
        showMsg('⚙ ВСЕ КАНИСТРЫ СОБРАНЫ! Беги к генератору в центре!');
        playScream();
      } else {
        showMsg('🪙 Канистра ' + S.cans + '/' + CANISTERS + ' ... они услышали.');
      }
      return;
    }
  }
  if (S.genReady && Math.hypot(player.pos.x, player.pos.z + 2) < 2.6) {
    playScream();
    win();
  }
}
function updateHud() {
  hpBar.style.width = S.hp + '%';
  batBar.style.width = S.battery + '%';
  objectiveEl.textContent = S.genReady
    ? '⚙ ГЕНЕРАТОР В ЦЕНТРЕ — ПОДХОДИ ВПЛОТНУЮ'
    : '🪙 КАНИСТРЫ: ' + S.cans + '/' + CANISTERS;
}

function collides(x, z) {
  for (const c of colliders) if (Math.hypot(x - c.x, z - c.z) < c.r + 0.45) return true;
  return Math.hypot(x, z) > WORLD_R;
}

function updatePlayer(dt) {
  let mx = 0, mz = 0;
  if (keys.KeyW || keys.ArrowUp) mz -= 1;
  if (keys.KeyS || keys.ArrowDown) mz += 1;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  mx += touchInput.mx;
  mz += touchInput.mz;
  const len = Math.hypot(mx, mz);
  const running = (keys.ShiftLeft || keys.ShiftRight || touchRun) && len > 0;
  const speed = running ? PLAYER_RUN : PLAYER_SPEED;
  if (len > 0.01) {
    mx /= Math.max(1, len); mz /= Math.max(1, len);
    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    const wx = (mx * cos - mz * sin) * speed * dt;
    const wz = (mz * cos + mx * sin) * speed * dt;
    const nx = player.pos.x + wx, nz = player.pos.z + wz;
    if (!collides(nx, player.pos.z)) player.pos.x = nx;
    if (!collides(player.pos.x, nz)) player.pos.z = nz;
  }
  player.pos.y = EYE_HEIGHT + Math.sin(S.time * (running ? 13 : 8)) * (len > 0.01 ? 0.035 : 0.008);

  // фонарь
  if (S.light && S.battery > 0) {
    S.battery = Math.max(0, S.battery - dt * 0.9);
    if (S.battery <= 0) { S.light = false; showMsg('🔋 Батарея села...'); playHiss(); }
  }
  updateHud();
}

function updateCamera(dt) {
  camera.position.copy(player.pos);
  camera.rotation.set(player.pitch, player.yaw, 0);
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
  flashlight.position.copy(camera.position).addScaledVector(dir, 0.2);
  flashlight.position.y -= 0.25;
  flashlight.target.position.copy(camera.position).addScaledVector(dir, 12);
  let intensity = S.light && S.battery > 0 ? 60 : 0;
  if (S.light && S.battery > 0 && S.battery < 20) {
    intensity *= 0.4 + Math.abs(Math.sin(S.time * 22)) * 0.6; // мигает
  }
  flashlight.intensity = intensity;
  const near = Math.min(...monsters.map(m => Math.hypot(m.headPos.x - player.pos.x, m.headPos.z - player.pos.z)));
  playHeartbeat(dt, near < 13 ? 1 - near / 13 : 0);
  if (near < 9 && Math.random() < dt * 0.5) playHiss();
  // 💀 скример: первый близкий контакт — гарантированно, дальше — случайно
  if (firstScare && near < 10) {
    firstScare = false;
    jumpscare();
  }
  scareCd -= dt;
  if (scareCd <= 0) {
    scareCd = rand(60, 120);
    if (near < 12 && Math.random() < 0.75) jumpscare();
  }
  // тряска камеры
  if (S.shakeT > 0) {
    S.shakeT = Math.max(0, S.shakeT - dt);
    camera.position.x += (Math.random() - 0.5) * S.shakeT * 0.55;
    camera.position.y += (Math.random() - 0.5) * S.shakeT * 0.55;
    camera.rotation.z = (Math.random() - 0.5) * S.shakeT * 0.09;
  } else {
    camera.rotation.z = 0;
  }
}

// ---------- Цикл ----------
let running = false;
function animate() {
  if (!running) return;
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  if (S.playing && !S.dead && !S.won) {
    S.time += dt;
    if (scareT > 0) {
      scareT -= dt;
      if (scareT <= 0) scareOverlay.classList.add('hidden');
    }
    updatePlayer(dt);
    updateMonsters(dt);
    updateCamera(dt);
    collectNearby();
    for (const c of canisters) {
      if (!c.taken) c.mesh.position.y = 0.35 + Math.sin(S.time * 2 + c.ph) * 0.08;
    }
    if (scene.userData.genLamp) {
      scene.userData.genLamp.material.emissiveIntensity = S.genReady ? 2 + Math.sin(S.time * 9) * 1.2 : 0.25 + Math.sin(S.time * 1.2) * 0.1;
    }
    if (S.msgT > 0) { S.msgT -= dt; if (S.msgT <= 0) msgEl.style.opacity = 0; }
  }
  renderer.render(scene, camera);
}

// ---------- Старт ----------
function startGame() {
  initAudio();
  firstScare = true;
  scareCd = rand(25, 45);
  scareOverlay.classList.add('hidden');
  scareT = 0;
  S.started = true; S.playing = true;
  S.hp = 100; S.battery = 100; S.light = true;
  S.cans = 0; S.genReady = false; S.dead = false; S.won = false; S.time = 0;
  player.pos.set(0, EYE_HEIGHT, 14);
  player.yaw = Math.PI; player.pitch = 0;
  buildWorld();
  updateHud();
  menuOverlay.classList.add('hidden');
  deathOverlay.classList.add('hidden');
  winOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  showMsg('Найди 6 канистр. Не дай им подойти вплотную.');
  if (!IS_TOUCH) canvas.requestPointerLock();
  checkRotate();
  if (!running) { running = true; clock.getDelta(); animate(); }
}
document.getElementById('btn-start').addEventListener('click', startGame);
document.getElementById('btn-retry').addEventListener('click', startGame);
document.getElementById('btn-again').addEventListener('click', startGame);

initGL();
animate();
