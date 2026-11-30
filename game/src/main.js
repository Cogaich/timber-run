// TIMBER RUN! — Phase 1 core MVP: a first-person voxel grove where the trees
// uproot and run when you reach for the axe, water turns magma to cold basalt,
// and the whole grove comes for whoever chops one of its cedars.
import * as THREE from '../vendor/three.module.js';
import { buildTextures } from './textures.js';
import { World, SIZE, HEIGHT, WATER_LEVEL } from './world.js';
import { BLOCK, BLOCKS, blockCubeMaterials } from './blocks.js';
import { Particles } from './particles.js';
import { LivingTree, StoneCreature, ElementalBlock } from './entities.js';
import { clamp, fbm, makeRng } from './noise.js';

const $ = (id) => document.getElementById(id);

/* ------------------------------------------------------------------ */
/* dom                                                                 */
/* ------------------------------------------------------------------ */

const dom = {
  canvas: $('game'),
  hud: $('hud'),
  menu: $('menu'),
  howto: $('howto'),
  pause: $('pause'),
  lose: $('lose'),
  victory: $('victory'),
  toast: $('toast'),
  hearts: $('hearts'),
  staminaFill: $('stamina-fill'),
  hotbar: $('hotbar'),
  itemName: $('item-name'),
  statTime: $('stat-time'),
  statScore: $('stat-score'),
  statWood: $('stat-wood'),
  statTrees: $('stat-trees'),
  statCooled: $('stat-cooled'),
  statBest: $('stat-best'),
  menuBest: $('menu-best'),
  questPanel: $('quest-panel'),
  questList: $('quest-list'),
  loseTitle: $('lose-title'),
  loseReason: $('lose-reason'),
  loseTrees: $('lose-trees'),
  loseTime: $('lose-time'),
  loseBest: $('lose-best'),
  loseScore: $('lose-score'),
  hurt: $('hurt'),
};

/* ------------------------------------------------------------------ */
/* renderer, scene, textures                                           */
/* ------------------------------------------------------------------ */

const renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 1200);
scene.add(camera);

// warm sunset sky dome with depth
const skyGeo = new THREE.SphereGeometry(480, 40, 20);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    topColor: { value: new THREE.Color(0x5b4a9e) },
    midColor: { value: new THREE.Color(0xd9738f) },
    botColor: { value: new THREE.Color(0xffb066) },
    sunDir: { value: new THREE.Vector3(0.55, 0.22, -0.8).normalize() },
  },
  vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'varying vec3 vW; uniform vec3 topColor; uniform vec3 midColor; uniform vec3 botColor; uniform vec3 sunDir; void main(){ vec3 d = normalize(vW); float h = clamp(d.y*0.5+0.5,0.0,1.0); vec3 col = mix(botColor, midColor, smoothstep(0.0,0.45,h)); col = mix(col, topColor, smoothstep(0.45,1.0,h)); float sun = pow(max(dot(d,sunDir),0.0), 64.0); col += vec3(1.0,0.7,0.4)*sun*0.9; float glow = pow(max(dot(d,sunDir),0.0), 6.0); col += vec3(1.0,0.55,0.3)*glow*0.25; gl_FragColor = vec4(col,1.0); }',
});
const skyDome = new THREE.Mesh(skyGeo, skyMat);
skyDome.renderOrder = -10;
scene.add(skyDome);

scene.fog = new THREE.Fog(0xe8a07a, 28, 150);

scene.add(new THREE.HemisphereLight(0xffc8a0, 0x3a2a1a, 0.85));
const sun = new THREE.DirectionalLight(0xffd29a, 1.7);
sun.position.set(40, 26, -30);
scene.add(sun);
const fill = new THREE.DirectionalLight(0x8fb8ff, 0.4);
fill.position.set(-24, 20, 30);
scene.add(fill);

// sun disc sprite
const sunCanvas = document.createElement('canvas'); sunCanvas.width = 128; sunCanvas.height = 128;
const sctx = sunCanvas.getContext('2d');
const grad = sctx.createRadialGradient(64,64,0,64,64,64);
grad.addColorStop(0,'rgba(255,240,200,1)'); grad.addColorStop(0.3,'rgba(255,180,90,0.9)'); grad.addColorStop(1,'rgba(255,120,60,0)');
sctx.fillStyle = grad; sctx.fillRect(0,0,128,128);
const sunTex = new THREE.CanvasTexture(sunCanvas);
const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
sunSprite.position.copy(skyMat.uniforms.sunDir.value.clone().multiplyScalar(380));
sunSprite.scale.setScalar(54);
sunSprite.renderOrder = -5;
scene.add(sunSprite);

// soft clouds
const cloudCanvas = document.createElement('canvas'); cloudCanvas.width = 256; cloudCanvas.height = 128;
const cctx = cloudCanvas.getContext('2d');
for (let i=0;i<6;i++){
  const x = 40 + Math.random()*180;
  const y = 40 + Math.random()*50;
  const r = 30 + Math.random()*30;
  const g = cctx.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,'rgba(255,240,230,0.7)'); g.addColorStop(1,'rgba(255,240,230,0)');
  cctx.fillStyle = g; cctx.beginPath(); cctx.arc(x,y,r,0,Math.PI*2); cctx.fill();
}
const cloudTex = new THREE.CanvasTexture(cloudCanvas);
for (let i=0;i<5;i++){
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.55, depthWrite: false }));
  const ang = Math.random()*Math.PI*2;
  const rad = 120 + Math.random()*180;
  sp.position.set(Math.cos(ang)*rad, 60 + Math.random()*30, Math.sin(ang)*rad);
  sp.scale.set(180 + Math.random()*120, 90 + Math.random()*60, 1);
  sp.renderOrder = -4;
  scene.add(sp);
}

const textures = buildTextures(1337);
const atlas = textures.atlas;
const tiles = textures.textures;
const particles = new Particles(scene, tiles, 220);

const EYE = 1.62;
const PLAYER_HALF = 0.3;
const PLAYER_HEIGHT = 1.75;
const GRAVITY = 26;

/* ------------------------------------------------------------------ */
/* hotbar                                                              */
/* ------------------------------------------------------------------ */

const SLOTS = [
  { key: 'axe', name: 'Woodsman Axe', icon: 'axe', kind: 'tool' },
  { key: 'pick', name: 'Quarry Pick', icon: 'pick', kind: 'tool' },
  { key: 'log', name: 'Timber Log', icon: 'log', kind: 'block', block: BLOCK.LOG, start: 24 },
  { key: 'turf', name: 'Turf Block', icon: 'turf', kind: 'block', block: BLOCK.TURF, start: 32 },
  { key: 'granite', name: 'Granite', icon: 'granite', kind: 'block', block: BLOCK.GRANITE, start: 18 },
  { key: 'water', name: 'Water Block', icon: 'water', kind: 'block', block: BLOCK.WATER, start: 12 },
  { key: 'magma', name: 'Magma Block', icon: 'magma', kind: 'block', block: BLOCK.MAGMA, start: 8 },
  { key: 'apple', name: 'Sweet Apple', icon: 'apple', kind: 'food', start: 3 },
];

for (const slot of SLOTS) slot.count = slot.start ?? 0;
let selected = 0;

function refreshHotbar() {
  dom.hotbar.innerHTML = '';
  SLOTS.forEach((slot, i) => {
    const el = document.createElement('div');
    el.className = 'slot' + (i === selected ? ' active' : '');
    el.innerHTML = `<span class="num">${i + 1}</span><span class="icon"></span>` +
      (slot.kind === 'block' || slot.kind === 'food' ? `<span class="count">${slot.count}</span>` : '');
    el.querySelector('.icon').style.backgroundImage = `url(${textures.icons[slot.icon]})`;
    el.addEventListener('click', () => selectSlot(i));
    dom.hotbar.appendChild(el);
  });
  selectItemName();
}

let itemNameTimer = 0;
function selectItemName() {
  dom.itemName.textContent = SLOTS[selected].name;
  dom.itemName.classList.add('show');
  clearTimeout(itemNameTimer);
  itemNameTimer = setTimeout(() => dom.itemName.classList.remove('show'), 1400);
}

function selectSlot(i) {
  selected = (i + SLOTS.length) % SLOTS.length;
  refreshHotbar();
  updateHeldModel();
}

/* ------------------------------------------------------------------ */
/* pixel hearts                                                        */
/* ------------------------------------------------------------------ */

for (let i = 0; i < 10; i++) {
  const heart = document.createElement('div');
  heart.className = 'heart';
  dom.hearts.appendChild(heart);
}
const heartEls = [...dom.hearts.children];
let shownHearts = -1;

function refreshHearts() {
  const halves = Math.max(0, Math.round((player.health / 20) * 20) / 1);
  if (halves === shownHearts) return;
  shownHearts = halves;
  heartEls.forEach((el, i) => {
    const value = halves - i * 2;
    const state = value >= 2 ? 'full' : value === 1 ? 'half' : 'empty';
    el.style.backgroundImage = `url(${textures.hearts[state]})`;
  });
}

/* ------------------------------------------------------------------ */
/* held view model                                                     */
/* ------------------------------------------------------------------ */

const heldGroup = new THREE.Group();
heldGroup.position.set(0.34, -0.3, -0.62);
heldGroup.rotation.set(0.1, -0.45, 0.28);
heldGroup.scale.setScalar(0.52);
camera.add(heldGroup);

const heldModels = {};

function buildHeldModels() {
  const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a33 });
  const brass = new THREE.MeshLambertMaterial({ color: 0xf0b03c });
  const steel = new THREE.MeshLambertMaterial({ color: 0xc3c8d2 });

  const axe = new THREE.Group();
  const axeHandle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.62, 0.055), wood);
  axeHandle.position.set(0, 0.05, 0);
  axe.add(axeHandle);
  const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.09), brass);
  axeHead.position.set(0.05, 0.32, 0.02);
  axe.add(axeHead);
  const axeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.055), steel);
  axeEdge.position.set(0.17, 0.32, 0.02);
  axe.add(axeEdge);

  const pick = new THREE.Group();
  const pickHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.66, 0.05), wood);
  pickHandle.position.set(0, 0.05, 0);
  pick.add(pickHandle);
  const pickHead = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.08), steel);
  pickHead.position.set(0, 0.38, 0);
  pick.add(pickHead);
  const pickTip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.08), steel);
  pickTip.position.set(0.21, 0.32, 0);
  pick.add(pickTip);

  const apple = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshLambertMaterial({ color: 0xe0453c }));

  heldModels.axe = axe;
  heldModels.pick = pick;
  heldModels.apple = apple;
  for (const slot of SLOTS) {
    if (slot.kind !== 'block') continue;
    const def = BLOCKS[slot.block];
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), blockCubeMaterials(tiles, def.tiles));
    cube.position.set(0, 0.12, 0);
    heldModels[slot.key] = cube;
  }
  for (const [key, model] of Object.entries(heldModels)) {
    model.userData.key = key;
    heldGroup.add(model);
  }
}

function updateHeldModel() {
  const slot = SLOTS[selected];
  for (const [key, model] of Object.entries(heldModels)) model.visible = key === slot.key;
}

/* ------------------------------------------------------------------ */
/* third-person woodsman avatar                                        */
/* ------------------------------------------------------------------ */

const avatar = new THREE.Group();
const avatarParts = {};
scene.add(avatar);
avatar.visible = false;

function buildAvatar() {
  const skin = new THREE.MeshLambertMaterial({ color: 0xd9a066 });
  const shirt = new THREE.MeshLambertMaterial({ color: 0x2f7d4f });
  const vest = new THREE.MeshLambertMaterial({ color: 0x8a4a2c });
  const pants = new THREE.MeshLambertMaterial({ color: 0x3d3a55 });
  const boots = new THREE.MeshLambertMaterial({ color: 0x4a2f1b });
  const hair = new THREE.MeshLambertMaterial({ color: 0x5a3a22 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.62, 0.34), shirt);
  torso.position.y = 1.06;
  avatar.add(torso);
  const jacket = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.3, 0.38), vest);
  jacket.position.y = 1.16;
  avatar.add(jacket);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44), skin);
  head.position.y = 1.62;
  avatar.add(head);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.22, 0.47), hair);
  cap.position.y = 1.78;
  avatar.add(cap);

  const legGeo = new THREE.BoxGeometry(0.22, 0.66, 0.26);
  const bootGeo = new THREE.BoxGeometry(0.24, 0.2, 0.32);
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.15, 0.76, 0);
    const leg = new THREE.Mesh(legGeo, pants);
    leg.position.y = -0.33;
    hip.add(leg);
    const boot = new THREE.Mesh(bootGeo, boots);
    boot.position.set(0, -0.68, -0.03);
    hip.add(boot);
    avatar.add(hip);
    avatarParts[side < 0 ? 'legL' : 'legR'] = hip;
  }

  const armGeo = new THREE.BoxGeometry(0.17, 0.54, 0.2);
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.39, 1.32, 0);
    const arm = new THREE.Mesh(armGeo, shirt);
    arm.position.y = -0.26;
    shoulder.add(arm);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.18), skin);
    hand.position.y = -0.56;
    shoulder.add(hand);
    avatar.add(shoulder);
    avatarParts[side < 0 ? 'armL' : 'armR'] = shoulder;
  }

  // a slightly oversized axe so the brass head reads clearly in a 3/4 shot
  const axe = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.06), new THREE.MeshLambertMaterial({ color: 0x8a5a33 }));
  handle.position.y = -0.24;
  axe.add(handle);
  const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.19, 0.09), new THREE.MeshLambertMaterial({ color: 0xf0b03c }));
  axeHead.position.set(0.08, 0.04, 0);
  axe.add(axeHead);
  const axeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.19, 0.06), new THREE.MeshLambertMaterial({ color: 0xd7dbe4 }));
  axeEdge.position.set(0.22, 0.04, 0);
  axe.add(axeEdge);
  axe.scale.setScalar(1.3);
  axe.rotation.x = 0.55;
  axe.position.set(0, -0.52, 0.02);
  avatarParts.axe = axe;
  avatarParts.armR.add(axe);
}

function updateAvatar() {
  const show = thirdPerson && state === 'playing';
  avatar.visible = show;
  if (!show) return;
  avatar.position.copy(player.pos);
  avatar.rotation.y = player.yaw;
  const moving = Math.hypot(player.vel.x, player.vel.z) > 0.6;
  const stride = moving ? Math.sin(player.bob) * 0.55 : 0;
  avatarParts.legL.rotation.x = stride;
  avatarParts.legR.rotation.x = -stride;
  avatarParts.armL.rotation.x = -stride * 0.8;
  const axeOut = SLOTS[selected].key === 'axe';
  if (axeOut) {
    // right arm raised ~40 degrees forward and out, axe head clear of the torso
    avatarParts.armR.rotation.x = 0.68 + Math.sin(player.bob) * 0.035;
    avatarParts.armR.rotation.z = 0.28;
    avatarParts.axe.rotation.x = -0.52;
    avatarParts.axe.rotation.z = -0.12;
  } else {
    avatarParts.armR.rotation.x = stride * 0.8 - 0.25;
    avatarParts.armR.rotation.z = 0;
  }
}

buildAvatar();

/* ------------------------------------------------------------------ */
/* game state                                                          */
/* ------------------------------------------------------------------ */

let state = 'menu'; // menu | playing | paused | lost | victory
let world = null;
let mode = 'endless';
let elapsed = 0;
let seed = 1;
let cooldown = 0;
let swing = 0;
let hurtFlash = 0;
let coolTimer = 0;
let hudTimer = 0;
let toastTimer = 0;
let thirdPerson = false;
let stageTick = null;
let frozen = false;
let stagedCamera = false;
let best = 0;
let reachedEmber = false;
let boss = null;
let bossSpawned = false;
let bossDefeated = false;
let bossTimer = 0;
try { best = Number(localStorage.getItem('timberrun.best')) || 0; } catch { best = 0; }

const stats = { trees: 0, stones: 0, cooled: 0 };
const badges = new Set();
function awardBadge(name) {
  if (badges.has(name)) return;
  badges.add(name);
  showToast(`Badge unlocked: ${name}`);
  const slot = document.getElementById('badge-slot');
  if (slot) { slot.classList.remove('hidden'); slot.textContent = name; }
}
const entities = [];
const keys = {};
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
  new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.85 }),
);
highlight.visible = false;
scene.add(highlight);

const player = {
  pos: new THREE.Vector3(),
  vel: new THREE.Vector3(),
  yaw: 0,
  pitch: -0.12,
  onGround: false,
  inWater: false,
  inMagma: false,
  stamina: 100,
  health: 20,
  bob: 0,
  hurtCooldown: 0,
};

const eyePos = new THREE.Vector3();
const forward = new THREE.Vector3();
const desiredCam = new THREE.Vector3();
const orbit = { angle: 0 };

/* ------------------------------------------------------------------ */
/* ui helpers                                                          */
/* ------------------------------------------------------------------ */

function showToast(text, ms = 2200) {
  dom.toast.textContent = text;
  dom.toast.classList.remove('hidden');
  dom.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.classList.remove('show');
    toastTimer = setTimeout(() => dom.toast.classList.add('hidden'), 260);
  }, ms);
}

function setScreens(which) {
  for (const name of ['menu', 'howto', 'pause', 'lose', 'victory']) {
    dom[name].classList.toggle('hidden', name !== which);
  }
  dom.hud.classList.toggle('hidden', which !== null && which !== 'pause');
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function currentScore() {
  return stats.trees * 25 + stats.stones * 20 + stats.cooled * 15 + Math.floor(elapsed) * 2;
}

function refreshBestLabel() {
  dom.menuBest.textContent = best > 0 ? `best score ${best}` : 'no run yet';
  dom.statBest.textContent = String(best);
}

refreshBestLabel();

/* ------------------------------------------------------------------ */
/* world setup                                                         */
/* ------------------------------------------------------------------ */

function clearEntities() {
  for (const e of entities) {
    if (e.alive) {
      e.alive = false;
      e.group.visible = false;
      scene.remove(e.group);
    }
  }
  entities.length = 0;
}

function placeCreatures() {
  const treeSites = [...world.treeSites];
  // every tree the generator remembers becomes a creature that can run
  for (const site of treeSites) {
    const tree = new LivingTree(scene, tiles, site.x + 0.5, site.z + 0.5);
    tree.place(world);
    entities.push(tree);
  }
  for (let i = 0; i < 7; i++) {
    const spot = findSurfaceSpot(6 + Math.random() * (SIZE - 12), 6 + Math.random() * (SIZE - 12));
    if (!spot) continue;
    const stone = new StoneCreature(scene, tiles, spot.x, spot.z);
    stone.place(world);
    entities.push(stone);
  }
  // living water/magma blocks wander the main island
  for (const [x, z, el] of [[28, 34, 'water'], [41, 28, 'magma'], [33, 30, 'water'], [44, 30, 'magma']]) {
    const e = new ElementalBlock(scene, tiles, x, z, el);
    e.place(world);
    entities.push(e);
  }
}

function findSurfaceSpot(x, z) {
  const gy = world.surfaceY(x, z);
  if (!Number.isFinite(gy) || gy <= WATER_LEVEL + 1 || gy >= HEIGHT - 4) return null;
  const top = world.get(Math.floor(x), Math.floor(gy) - 1, Math.floor(z));
  if (top !== BLOCK.TURF && top !== BLOCK.SAND && top !== BLOCK.GRANITE) return null;
  return { x, z };
}

function makeWorld(newSeed) {
  if (world) {
    scene.remove(world.group);
    world.dispose();
  }
  clearEntities();
  seed = newSeed;
  world = new World(atlas, newSeed);
  scene.add(world.group);
  placeCreatures();
}

function spawnGrove() {
  let spawned = 0;
  for (let i = 0; i < 8 && spawned < 3; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 5 + Math.random() * 5;
    const spot = findSurfaceSpot(player.pos.x + Math.cos(angle) * radius, player.pos.z + Math.sin(angle) * radius);
    if (!spot) continue;
    const tree = new LivingTree(scene, tiles, spot.x, spot.z);
    tree.place(world);
    tree.state = 'flee';
    tree.showAlert('bang');
    entities.push(tree);
    spawned++;
  }
  showToast(spawned > 0 ? 'A grove wakes up!' : 'No room for a grove here');
}

/* ------------------------------------------------------------------ */
/* runs                                                                */
/* ------------------------------------------------------------------ */

function resetPlayer() {
  player.pos.set(world.spawn.x, world.spawn.y + 0.1, world.spawn.z);
  player.vel.set(0, 0, 0);
  player.yaw = Math.atan2(world.spawn.x - SIZE / 2, world.spawn.z - SIZE / 2);
  player.pitch = -0.1;
  player.stamina = 100;
  player.health = 20;
  player.onGround = false;
  player.inWater = false;
  player.inMagma = false;
  player.hurtCooldown = 0;
  player.bob = 0;
}

function resetRunStats() {
  reachedEmber = false;
  if (boss) { boss.alive = false; if (boss.group) { boss.group.visible = false; scene.remove(boss.group); } }
  boss = null; bossSpawned = false; bossDefeated = false; bossTimer = 0;
  elapsed = 0;
  stats.trees = 0;
  stats.stones = 0;
  stats.cooled = 0;
  cooldown = 0;
  swing = 0;
  hurtFlash = 0;
  player.health = 20;
  player.stamina = 100;
  for (const slot of SLOTS) slot.count = slot.start ?? 0;
  selected = 0;
  shownHearts = -1;
  refreshHotbar();
  updateHeldModel();
  refreshHearts();
  dom.hurt.style.opacity = '0';
  dom.questPanel.classList.toggle('hidden', mode !== 'story');
  renderQuests();
}

function startRun(newMode, newSeed = (Math.random() * 1e9) | 0, options = {}) {
  mode = newMode;
  thirdPerson = false;
  frozen = false;
  stagedCamera = false;
  document.body.classList.remove('shot');
  makeWorld(newSeed);
  resetPlayer();
  resetRunStats();
  state = 'playing';
  setScreens(null);
  updateHud(true);
  showToast(newMode === 'story' ? 'The grove remembers you…' : 'Timber Run! The trees are watching.');
  if (options.lock !== false) lockPointer();
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  setScreens('pause');
  if (document.pointerLockElement) document.exitPointerLock();
}

function resumeGame() {
  if (state !== 'paused') return;
  state = 'playing';
  setScreens(null);
  lockPointer();
}

function toMenu() {
  state = 'menu';
  if (document.pointerLockElement) document.exitPointerLock();
  setScreens('menu');
  refreshBestLabel();
}

function recordBest() {
  const score = currentScore();
  if (score > best) {
    best = score;
    try { localStorage.setItem('timberrun.best', String(best)); } catch { /* storage unavailable */ }
  }
  return score;
}

function endRun(title, reason) {
  if (state === 'lost' || state === 'victory') return;
  state = 'lost';
  const score = recordBest();
  dom.loseTitle.textContent = title;
  dom.loseReason.textContent = reason;
  dom.loseTrees.textContent = String(stats.trees);
  dom.loseTime.textContent = formatTime(elapsed);
  dom.loseBest.textContent = String(best);
  dom.loseScore.textContent = String(score);
  setScreens('lose');
  dom.hud.classList.add('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
}

function winStory() {
  state = 'victory';
  recordBest();
  showToast('The Grove\'s Heart is Yours!');
  setScreens('victory');
  dom.hud.classList.add('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
}

function spawnBoss() {
  if (boss || bossSpawned) return;
  bossSpawned = true;
  const x = 24;
  const z = 38;
  const t = new LivingTree(scene, tiles, x, z);
  t.place(world);
  t.group.scale.setScalar(2.4);
  t.hp = 450;
  t.radius = 1.9;
  t.centerY = 3.6;
  t.state = 'rooted';
  t.setEnraged(true);
  entities.push(t);
  boss = t;
  bossTimer = 2.5;
  showToast('The Grove Guardian awakens!');
}

function onBossKilled() {
  bossDefeated = true;
  boss = null;
  awardBadge('Boss Defeated');
  showToast('The Guardian falls! +500');
  setTimeout(() => { if (state === 'playing') winStory(); }, 900);
}

function hurt(amount, reason = 'The grove got you!') {
  if (state !== 'playing') return;
  player.health = Math.max(0, player.health - amount);
  hurtFlash = 1;
  if (player.health <= 0) endRun('THE FOREST GOT YOU!', reason);
}

/* ------------------------------------------------------------------ */
/* quests (story mode)                                                 */
/* ------------------------------------------------------------------ */

const QUESTS = [
  { id: 'chop', label: 'Chop down 3 living trees', hint: 'Hold the axe and left-click a runner.', goal: 3, progress: () => stats.trees },
  { id: 'cool', label: 'Cool 2 magma blocks with water', hint: 'Place Water Block beside magma.', goal: 2, progress: () => stats.cooled },
  { id: 'reach', label: 'Reach the Ember Isle', hint: 'Bridge or jump across the void to the far island.', goal: 1, progress: () => reachedEmber ? 1 : 0 },
];

function renderQuests() {
  if (mode !== 'story') return;
  dom.questList.innerHTML = '';
  let allDone = true;
  for (const quest of QUESTS) {
    const value = Math.min(quest.goal, quest.progress());
    const done = value >= quest.goal;
    if (!done) allDone = false;
    const li = document.createElement('li');
    li.className = done ? 'done' : '';
    li.innerHTML = `<span class="tick">${done ? '✓' : '•'}</span><span><b>${quest.label}</b><em>${done ? 'done' : `${value} / ${quest.goal} — ${quest.hint}`}</em></span>`;
    dom.questList.appendChild(li);
  }
  if (allDone && state === 'playing') {
    if (mode === 'story' && !bossSpawned) spawnBoss();
    else if (mode === 'story' && bossDefeated) { awardBadge('Boss Defeated'); winStory(); }
  }
}

/* ------------------------------------------------------------------ */
/* input                                                               */
/* ------------------------------------------------------------------ */

function lockPointer() {
  const request = dom.canvas.requestPointerLock();
  if (request && typeof request.catch === 'function') request.catch(() => {});
}

document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && state === 'playing') pauseGame();
});

document.addEventListener('mousemove', (e) => {
  if (state !== 'playing' || document.pointerLockElement !== dom.canvas) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch -= e.movementY * 0.0022;
  player.pitch = clamp(player.pitch, -1.5, 1.5);
});

dom.canvas.addEventListener('mousedown', (e) => {
  if (state !== 'playing') return;
  if (document.pointerLockElement !== dom.canvas) {
    lockPointer();
    return;
  }
  if (e.button === 0) usePrimary();
  else if (e.button === 2) useSecondary();
});

dom.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (state !== 'playing') return;
  const code = e.code;
  if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'].includes(code)) e.preventDefault();
  keys[code] = true;
  if (code === 'KeyC') thirdPerson = !thirdPerson;
  if (code === 'KeyH') dom.hud.classList.toggle('cleaned');
  if (code === 'KeyR') spawnGrove();
  if (code.startsWith('Digit')) {
    const n = Number(code.slice(5));
    if (n >= 1 && n <= SLOTS.length) selectSlot(n - 1);
  }
});

window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k of Object.keys(keys)) keys[k] = false; });

window.addEventListener('wheel', (e) => {
  if (state !== 'playing') return;
  selectSlot(selected + (e.deltaY > 0 ? 1 : -1));
}, { passive: true });

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing') pauseGame();
});

/* ------------------------------------------------------------------ */
/* buttons                                                             */
/* ------------------------------------------------------------------ */

$('btn-play').addEventListener('click', () => startRun('endless'));
$('btn-story').addEventListener('click', () => startRun('story'));
$('btn-howto').addEventListener('click', () => setScreens('howto'));
$('btn-howto-close').addEventListener('click', () => setScreens('menu'));
$('btn-resume').addEventListener('click', resumeGame);
$('btn-pause-reset').addEventListener('click', () => startRun(mode));
$('btn-pause-menu').addEventListener('click', toMenu);
$('btn-respawn').addEventListener('click', () => startRun(mode, seed));
$('btn-lose-reset').addEventListener('click', () => startRun(mode));
$('btn-lose-menu').addEventListener('click', toMenu);
$('btn-continue').addEventListener('click', () => startRun('endless'));
$('btn-victory-menu').addEventListener('click', toMenu);

/* ------------------------------------------------------------------ */
/* player physics                                                      */
/* ------------------------------------------------------------------ */

function overlaps(px, py, pz) {
  const x0 = Math.floor(px - PLAYER_HALF);
  const x1 = Math.floor(px + PLAYER_HALF);
  const y0 = Math.floor(py + 0.02);
  const y1 = Math.floor(py + PLAYER_HEIGHT);
  const z0 = Math.floor(pz - PLAYER_HALF);
  const z1 = Math.floor(pz + PLAYER_HALF);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        if (world.isSolid(x, y, z)) return true;
      }
    }
  }
  return false;
}

function moveHorizontal(axis, delta) {
  if (delta === 0) return;
  const before = player.pos[axis];
  player.pos[axis] += delta;
  if (!overlaps(player.pos.x, player.pos.y, player.pos.z)) return;
  if (player.onGround || player.inWater) {
    player.pos.y += 1.02;
    if (!overlaps(player.pos.x, player.pos.y, player.pos.z)) {
      player.onGround = false;
      return;
    }
    player.pos.y -= 1.02;
  }
  player.pos[axis] = before;
  player.vel[axis] = 0;
}

function moveVertical(delta) {
  if (delta === 0) return;
  player.pos.y += delta;
  if (!overlaps(player.pos.x, player.pos.y, player.pos.z)) return;
  player.pos.y -= delta;
  if (delta < 0) player.onGround = true;
  player.vel.y = 0;
}

function updatePlayer(dt) {
  const feetX = Math.floor(player.pos.x);
  const feetZ = Math.floor(player.pos.z);
  player.inWater = world.isWater(feetX, Math.floor(player.pos.y + 0.8), feetZ);
  player.inMagma = world.isMagma(feetX, Math.floor(player.pos.y + 0.2), feetZ);

  player.onGround = overlaps(player.pos.x, player.pos.y - 0.08, player.pos.z);

  const fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const strafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const wantSprint = (keys.ShiftLeft || keys.ShiftRight) && (fwd !== 0 || strafe !== 0);
  const sprinting = wantSprint && player.stamina > 2 && !player.inWater;
  if (sprinting) player.stamina = Math.max(0, player.stamina - 24 * dt);
  else player.stamina = Math.min(100, player.stamina + (player.inWater ? 8 : 15) * dt);

  let speed = sprinting ? 7.3 : 4.7;
  if (player.inWater) speed = 3.1;
  if (player.inMagma) speed *= 0.6;

  const sin = Math.sin(player.yaw);
  const cos = Math.cos(player.yaw);
  let mx = (-sin * fwd) + (cos * strafe);
  let mz = (-cos * fwd) + (-sin * strafe);
  const len = Math.hypot(mx, mz);
  if (len > 0) {
    mx = (mx / len) * speed;
    mz = (mz / len) * speed;
    player.bob += dt * (sprinting ? 11 : 7.5);
  } else {
    player.bob += dt * 2;
  }
  player.vel.x = mx;
  player.vel.z = mz;

  if (player.inWater) {
    player.vel.y = Math.max(player.vel.y - 8 * dt, -3.6);
    if (keys.Space) player.vel.y = 4.4;
  } else {
    player.vel.y -= GRAVITY * dt;
    if (player.vel.y < -34) player.vel.y = -34;
    if (keys.Space && player.onGround) {
      player.vel.y = 8.6;
      player.onGround = false;
    }
  }

  const steps = Math.max(1, Math.ceil((Math.abs(player.vel.x) + Math.abs(player.vel.z) + Math.abs(player.vel.y)) * dt / 0.2));
  const sdt = dt / steps;
  for (let i = 0; i < steps; i++) {
    moveHorizontal('x', player.vel.x * sdt);
    moveHorizontal('z', player.vel.z * sdt);
    moveVertical(player.vel.y * sdt);
    if (player.onGround && player.vel.y < 0) player.vel.y = 0;
  }

  if (player.pos.y < 2) {
    player.health = Math.max(0, player.health - 2);
    hurtFlash = 1;
    dom.hurt.style.opacity = '0.9';
    if (player.health <= 0) { endRun('THE SKY SWALLOWED YOU', 'You fell into the void.'); return; }
    showToast('The void takes a heart — respawned');
    resetPlayer();
    return;
  }

  if (!reachedEmber && Math.hypot(player.pos.x - 47, player.pos.z - 16) < 6.5) {
    reachedEmber = true;
    showToast('Reached the Ember Isle!');
    if (mode === 'story') renderQuests();
  }

  player.hurtCooldown = Math.max(0, player.hurtCooldown - dt);
  if (player.inMagma && player.hurtCooldown <= 0) {
    player.hurtCooldown = 0.7;
    hurt(3, 'The magma was hungry.');
    if (state !== 'playing') return;
    player.vel.y = 7;
  }
}

/* ------------------------------------------------------------------ */
/* aiming, breaking, placing                                           */
/* ------------------------------------------------------------------ */

function aimRay() {
  eyePos.set(player.pos.x, player.pos.y + EYE, player.pos.z);
  const euler = new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ');
  forward.set(0, 0, -1).applyEuler(euler);
}

function pickEntity(maxDist) {
  let best = null;
  for (const e of entities) {
    if (!e.alive) continue;
    const center = e.center();
    const toX = center.x - eyePos.x;
    const toY = center.y - eyePos.y;
    const toZ = center.z - eyePos.z;
    const t = toX * forward.x + toY * forward.y + toZ * forward.z;
    if (t < 0 || t > maxDist) continue;
    const d2 = toX * toX + toY * toY + toZ * toZ - t * t;
    const r = e.radius;
    if (d2 > r * r) continue;
    const dist = Math.max(0.1, t - Math.sqrt(r * r - d2));
    if (!best || dist < best.dist) best = { entity: e, dist };
  }
  return best;
}

function hitParticles(position, tile) {
  particles.spawn({ position, tile, count: 12, speed: 3.4, life: 0.8, size: 0.15 });
}

function enrageNearby(source, radius) {
  for (const e of entities) {
    if (!e.alive || e === source || e.kind !== 'tree') continue;
    const dx = e.group.position.x - source.group.position.x;
    const dz = e.group.position.z - source.group.position.z;
    if (dx * dx + dz * dz <= radius * radius) e.enrage();
  }
}

function onTreeKilled(tree) {
  stats.trees += 1;
  if (stats.trees === 1) awardBadge('First Tree Fled');
  SLOTS[2].count += 4;
  refreshHotbar();
  hitParticles(tree.center(), 'logSide');
  particles.spawn({ position: tree.center(), tile: 'leaves', count: 14, speed: 4, life: 1, size: 0.18 });
  showToast(`Timber! ${stats.trees} felled · +25`);
  enrageNearby(tree, 16);
  if (mode === 'story') renderQuests();
}

function onStoneKilled(stone) {
  stats.stones += 1;
  SLOTS[4].count += 3;
  refreshHotbar();
  hitParticles(stone.center(), 'granite');
  showToast(`Granite scuttled off · +20`);
}

function usePrimary() {
  if (cooldown > 0) return;
  cooldown = 0.24;
  swing = 1;
  aimRay();
  const blockHit = world.raycast(eyePos, forward, 6);
  const entHit = pickEntity(6);

  if (entHit && (!blockHit || entHit.dist < blockHit.t)) {
    const entity = entHit.entity;
    const slot = SLOTS[selected];
    const strong = (entity.kind === 'tree' && slot.key === 'axe') || (entity.kind === 'stone' && slot.key === 'pick');
    const damage = strong ? 52 : 18;
    hitParticles(entity.center(), entity.kind === 'tree' ? 'logSide' : 'granite');
    const dead = entity.hit(damage);
    if (entity.kind === 'tree') enrageNearby(entity, 11);
    if (dead) {
      if (entity === boss) onBossKilled();
      else if (entity.kind === 'tree') onTreeKilled(entity);
      else onStoneKilled(entity);
    } else {
      showToast(strong ? 'It staggers and turns on you!' : `Use the ${entity.kind === 'tree' ? 'axe' : 'pick'} to break it`);
    }
    return;
  }

  if (!blockHit) return;
  const def = BLOCKS[blockHit.id];
  const x = blockHit.x;
  const y = blockHit.y;
  const z = blockHit.z;
  world.edit(x, y, z, BLOCK.AIR);
  hitParticles(new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5), def.tiles[2] ?? def.tiles[0]);
  if (blockHit.id === BLOCK.LOG) {
    SLOTS[2].count += 1;
    refreshHotbar();
  }
  if (blockHit.id === BLOCK.MAGMA) showToast('The magma bites back!');
}

function blockIntersectsPlayer(x, y, z) {
  const minX = player.pos.x - PLAYER_HALF;
  const maxX = player.pos.x + PLAYER_HALF;
  const minY = player.pos.y;
  const maxY = player.pos.y + PLAYER_HEIGHT;
  const minZ = player.pos.z - PLAYER_HALF;
  const maxZ = player.pos.z + PLAYER_HALF;
  return x + 1 > minX && x < maxX && y + 1 > minY && y < maxY && z + 1 > minZ && z < maxZ;
}

function coolAt(x, y, z) {
  if (world.get(x, y, z) !== BLOCK.MAGMA) return false;
  world.edit(x, y, z, BLOCK.BASALT);
  stats.cooled += 1;
  if (stats.cooled === 1) awardBadge('First Magma Cooled');
  const p = new THREE.Vector3(x + 0.5, y + 0.6, z + 0.5);
  particles.spawn({ position: p, tile: 'steam', count: 14, speed: 2.6, life: 1.1, size: 0.2, gravity: 2 });
  particles.spawn({ position: p, tile: 'basalt', count: 5, speed: 2, life: 0.6, size: 0.12 });
  showToast(`Magma cooled to basalt · ${stats.cooled} cooled · +15`);
  if (mode === 'story') renderQuests();
  return true;
}

/** A newly placed water block cools every magma block it touches. */
function tryCool(x, y, z) {
  const neighbours = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const [dx, dy, dz] of neighbours) coolAt(x + dx, y + dy, z + dz);
}

function useSecondary() {
  if (cooldown > 0) return;
  cooldown = 0.22;
  swing = 1;
  const slot = SLOTS[selected];
  if (slot.kind === 'tool') return;

  if (slot.kind === 'food') {
    if (slot.count <= 0) {
      showToast('No apples left');
      return;
    }
    if (player.health >= 20) {
      showToast('You are not hungry');
      return;
    }
    slot.count -= 1;
    player.health = Math.min(20, player.health + 6);
    refreshHotbar();
    showToast('Crunch. +3 hearts');
    return;
  }

  if (slot.count <= 0) {
    showToast(`Out of ${slot.name.toLowerCase()}s`);
    return;
  }

  aimRay();
  const hit = world.raycast(eyePos, forward, 6);
  if (!hit) return;
  const x = hit.x + hit.normal[0];
  const y = hit.y + hit.normal[1];
  const z = hit.z + hit.normal[2];
  if (!world.inside(x, y, z)) return;
  const existing = world.get(x, y, z);
  if (existing !== BLOCK.AIR && !BLOCKS[existing].liquid) return;
  if (blockIntersectsPlayer(x, y, z)) return;

  world.edit(x, y, z, slot.block);
  slot.count -= 1;
  refreshHotbar();
  hitParticles(new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5), BLOCKS[slot.block].tiles[0]);
  if (slot.block === BLOCK.WATER) tryCool(x, y, z);
}

/* ------------------------------------------------------------------ */
/* living motion: dust, leaves, embers                                 */
/* ------------------------------------------------------------------ */

const fxPos = new THREE.Vector3();

function emitTreeMotion(tree, dt) {
  tree.fxTimer = (tree.fxTimer ?? 0) - dt;
  if (tree.fxTimer > 0) return;
  const p = tree.group.position;
  if (Math.hypot(p.x - player.pos.x, p.z - player.pos.z) > 32) {
    tree.fxTimer = 0.2;
    return;
  }

  const running = tree.state === 'flee' || tree.state === 'charge';
  if (!running) {
    tree.fxTimer = 0.2;
    return;
  }

  tree.fxTimer = tree.state === 'charge' ? 0.1 : 0.13;
  const yaw = tree.group.rotation.y;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const sx = fz;
  const sz = -fx;
  for (const side of [-1, 1]) {
    fxPos.set(p.x - fx * 0.38 + sx * side * 0.27, p.y + 0.13, p.z - fz * 0.38 + sz * side * 0.27);
    particles.spawn({ position: fxPos, tile: 'loam', count: 2, speed: 1.5, life: 0.55, gravity: -2, size: 0.25, spread: 0.55, up: 0.4 });
    particles.spawn({ position: fxPos, tile: 'sand', count: 1, speed: 1.2, life: 0.5, gravity: -2, size: 0.17, spread: 0.4, up: 0.55 });
    if (particles.rng() < 0.55) {
      particles.spawn({ position: fxPos, tile: 'steam', count: 1, speed: 0.9, life: 0.42, gravity: -0.4, size: 0.15, spread: 0.35, up: 0.5 });
    }
  }

  if (particles.rng() < 0.5) {
    fxPos.set(p.x - fx * 0.8, p.y + 3.25, p.z - fz * 0.8);
    particles.spawn({ position: fxPos, tile: 'leaves', count: 2, speed: 0.9, life: 1.3, gravity: -3.2, size: 0.17, spread: 0.8, up: 0.25 });
  }

  if (tree.state === 'charge' && particles.rng() < 0.6) {
    fxPos.set(p.x, p.y + 4.2, p.z);
    particles.spawn({ position: fxPos, tile: 'crimson', count: 1, speed: 0.7, life: 0.7, gravity: 1.2, size: 0.1, spread: 0.5, up: 1.4 });
  }
}

function emitElementMotion(element, dt) {
  element.fxTimer = (element.fxTimer ?? 0) - dt;
  if (element.fxTimer > 0) return;
  element.fxTimer = element.element === 'magma' ? 0.2 : 0.3;
  const p = element.group.position;
  fxPos.set(p.x, p.y + element.body.position.y + 0.55, p.z);
  if (element.element === 'magma') {
    particles.spawn({ position: fxPos, tile: 'ember', count: 1, speed: 0.7, life: 0.7, gravity: 1.6, size: 0.1, spread: 0.55, up: 1.5 });
  } else {
    particles.spawn({ position: fxPos, tile: 'steam', count: 1, speed: 0.8, life: 0.6, gravity: 0.6, size: 0.12, spread: 0.5, up: 1.1 });
  }
}

/* ------------------------------------------------------------------ */
/* world pulse: water cooling, entity updates, contact damage          */
/* ------------------------------------------------------------------ */

function worldPulse(dt) {
  if (boss && boss.alive) {
    bossTimer -= dt;
    if (bossTimer <= 0 && boss.state !== 'charge') {
      boss.state = 'charge';
      boss.chargeLeft = 2.4;
      boss.showAlert('angry');
      showToast('The Guardian charges!');
      bossTimer = 7;
    }
  }
  // steam and sparks from the pool wake up any magma the player has not cooled
  coolTimer -= dt;
  if (coolTimer <= 0) {
    coolTimer = 0.5;
    for (const spot of world.magmaSpots) {
      if (world.get(spot.x, spot.y, spot.z) !== BLOCK.MAGMA) continue;
      if (world.get(spot.x, spot.y, spot.z + 1) === BLOCK.WATER ||
          world.get(spot.x, spot.y, spot.z - 1) === BLOCK.WATER ||
          world.get(spot.x + 1, spot.y, spot.z) === BLOCK.WATER ||
          world.get(spot.x - 1, spot.y, spot.z) === BLOCK.WATER ||
          world.get(spot.x, spot.y + 1, spot.z) === BLOCK.WATER) {
        coolAt(spot.x, spot.y, spot.z);
      }
    }
  }

  const ctx = {
    world,
    player: player.pos,
    armedAxe: SLOTS[selected].key === 'axe',
    armedPick: SLOTS[selected].key === 'pick',
  };

  for (const e of entities) {
    if (!e.alive) continue;
    e.update(dt, ctx);
    if (e.kind === 'tree') emitTreeMotion(e, dt);
    else if (e.kind === 'element') emitElementMotion(e, dt);
    if (e.kind === 'tree' && e.state === 'charge') {
      const dx = e.group.position.x - player.pos.x;
      const dz = e.group.position.z - player.pos.z;
      if (dx * dx + dz * dz < 1.8 * 1.8 && player.hurtCooldown <= 0) {
        player.hurtCooldown = 1.1;
        hurt(3, 'Trampled by a furious cedar.');
        if (state !== 'playing') return;
        player.vel.x += dx * 4;
        player.vel.z += dz * 4;
        player.vel.y = Math.max(player.vel.y, 4.5);
        e.state = 'flee';
        e.showAlert('sweat');
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* camera                                                              */
/* ------------------------------------------------------------------ */

function updateCamera(dt) {
  aimRay();
  const euler = new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ');

  if (stagedCamera) {
    updateAvatar();
    return;
  }

  if (thirdPerson) {
    // over-the-shoulder 3/4 action angle: camera sits right and low behind the
    // woodsman, so the avatar frames the left third and the held axe stays clear
    const back = new THREE.Vector3(0, 0, 1).applyEuler(euler);
    const right = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, player.yaw, 0));
    const shoulder = right.clone();
    const hit = world.raycast(eyePos, back, 5.4);
    let dist = 4.6;
    if (hit) dist = Math.max(0.85, hit.t - 0.35);
    desiredCam.copy(eyePos).addScaledVector(back, dist).addScaledVector(shoulder, 1.12);
    desiredCam.y += 0.42;
    camera.position.copy(desiredCam);
    camera.lookAt(
      eyePos.x + forward.x * 5.2 - shoulder.x * 0.5,
      eyePos.y + forward.y * 5.2 + 0.3,
      eyePos.z + forward.z * 5.2 - shoulder.z * 0.5,
    );
  } else {
    const moving = Math.hypot(player.vel.x, player.vel.z) > 0.5 && player.onGround;
    const bobY = moving ? Math.sin(player.bob) * 0.05 : 0;
    const bobX = moving ? Math.cos(player.bob * 0.5) * 0.03 : 0;
    camera.position.set(eyePos.x + bobX, eyePos.y + bobY, eyePos.z);
    camera.quaternion.setFromEuler(euler);
  }

  camera.updateMatrixWorld();
  updateAvatar();
  const showHeld = state === 'playing' && !thirdPerson;
  heldGroup.visible = showHeld;
  if (showHeld) {
    swing = Math.max(0, swing - dt * 5.5);
    heldGroup.rotation.x = 0.1 + Math.sin(swing * Math.PI) * -0.9;
    heldGroup.rotation.z = 0.28 + Math.sin(swing * Math.PI) * 0.35;
    heldGroup.position.y = -0.34 + Math.sin(swing * Math.PI) * 0.06;
  }
}

function updateMenuCamera(dt) {
  if (stagedCamera) return;
  orbit.angle += dt * 0.07;
  const cx = SIZE / 2;
  const cz = SIZE / 2;
  camera.position.set(cx + Math.cos(orbit.angle) * 32, 27, cz + Math.sin(orbit.angle) * 32);
  camera.lookAt(cx, 15, cz);
  camera.updateMatrixWorld();
  heldGroup.visible = false;
}

/* ------------------------------------------------------------------ */
/* HUD                                                                 */
/* ------------------------------------------------------------------ */

function updateHud(force = false) {
  if (elapsed >= 60) awardBadge('Survived 60s');
  if (elapsed >= 120) awardBadge('Survived 120s');
  dom.statTime.textContent = formatTime(elapsed);
  dom.statScore.textContent = String(currentScore());
  dom.statWood.textContent = String(SLOTS[2].count);
  dom.statTrees.textContent = String(stats.trees);
  dom.statCooled.textContent = String(stats.cooled);
  dom.statBest.textContent = String(Math.max(best, currentScore()));
  dom.staminaFill.style.width = `${Math.round(player.stamina)}%`;
  refreshHearts();
  if (force) refreshHotbar();
  if (mode === 'story') renderQuests();
}

function updateAimHighlight() {
  aimRay();
  const hit = world.raycast(eyePos, forward, 6);
  if (hit) {
    highlight.visible = true;
    highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  } else {
    highlight.visible = false;
  }
}

/* ------------------------------------------------------------------ */
/* loop                                                                */
/* ------------------------------------------------------------------ */

let lastTime = performance.now();

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;

  if (frozen) {
    // screenshot staging locks the whole simulation on one crisp action frame
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
    return;
  }

  if (state === 'playing') {
    elapsed += dt;
    updatePlayer(dt);
    if (state === 'playing') {
      worldPulse(dt);
      if (stageTick) stageTick(dt);
      cooldown = Math.max(0, cooldown - dt);
      updateCamera(dt);
      updateAimHighlight();
      hudTimer -= dt;
      if (hudTimer <= 0) {
        hudTimer = 0.1;
        updateHud();
      }
    }
    particles.update(dt);
    hurtFlash = Math.max(0, hurtFlash - dt * 2.4);
    dom.hurt.style.opacity = String(hurtFlash * 0.9);
  } else if (state === 'menu' || state === 'howto') {
    updateMenuCamera(dt);
    particles.update(dt);
  } else {
    // paused / lost / victory: the grove holds its breath
    particles.update(dt * 0.25);
    hurtFlash = Math.max(0, hurtFlash - dt * 2);
    dom.hurt.style.opacity = String(hurtFlash);
  }

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
}
window.addEventListener('resize', onResize);

buildHeldModels();
makeWorld(20271128);
setScreens('menu');
updateHeldModel();
refreshHotbar();
refreshHearts();

/* ------------------------------------------------------------------ */
/* deterministic screenshot staging                                    */
/*                                                                     */
/* Everything below is opt-in: normal gameplay never touches it.       */
/*   ?shot=menu|hero|elemental|defeat                                  */
/*   window.__stageShot('hero')  -> Promise (resolves after two frames) */
/*   window.__setFrozen(true)    -> locks the simulation on this frame  */
/* ------------------------------------------------------------------ */

let stageRng = makeRng(0x51ce5eed);
particles.rng = () => stageRng();

function seededBuild(fn) {
  const saved = Math.random;
  Math.random = stageRng;
  try {
    return fn();
  } finally {
    Math.random = saved;
  }
}

const fwdOf = (yaw) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
const rightOf = (yaw) => ({ x: Math.cos(yaw), z: -Math.sin(yaw) });

/** Yaw that turns a tree's face (local +Z) toward a world point. */
const yawTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);


function surfaceAt(x, z) {
  const y = world.surfaceY(x, z);
  return Number.isFinite(y) ? y : player.pos.y;
}

let stageFrame = null;

function setStageCamera(px, py, pz, tx, ty, tz) {
  camera.position.set(px, py, pz);
  camera.lookAt(tx, ty, tz);
  camera.updateMatrixWorld();
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  dir.y = 0;
  dir.normalize();
  stageFrame = { x: px, y: py, z: pz, fx: dir.x, fz: dir.z, rx: -dir.z, rz: dir.x };
  stagedCamera = true;
  heldGroup.visible = false;
}

/** A grounding spot measured from the stage camera: d along the view, s right. */
function stageSpot(d, s) {
  return { x: stageFrame.x + stageFrame.fx * d + stageFrame.rx * s, z: stageFrame.z + stageFrame.fz * d + stageFrame.rz * s };
}

function beginStageWorld(seed) {
  seededBuild(() => {
    mode = 'endless';
    thirdPerson = false;
    makeWorld(seed);
    // staged scenes cast their own players: no stray rooted trees or stones may
    // wander through the frame while it is locked
    clearEntities();
    resetPlayer();
    resetRunStats();
  });
}

/** A few quiet, rooted trees to give a staged scene depth beyond the actors. */
function stageBackdrop(x, z, yaw, specs) {
  const f = fwdOf(yaw);
  const r = rightOf(yaw);
  for (const spec of specs) {
    const tree = stageTreeAt(x + f.x * spec.d + r.x * spec.l, z + f.z * spec.d + r.z * spec.l, {
      phase: 0,
      lean: 0,
      facing: spec.turn ?? 0,
      alert: null,
    });
    tree.state = 'rooted';
    tree.body.rotation.x = 0;
    tree.body.position.y = 0.64;
    tree.legs[0].rotation.x = 0;
    tree.legs[1].rotation.x = 0;
    tree.head.rotation.y = 0;
  }
}

function stageTreeAt(x, z, { phase = 1.2, lean = 0.5, facing = 0, alert = 'bang', enraged = false } = {}) {
  const tree = seededBuild(() => {
    const t = new LivingTree(scene, tiles, x, z);
    t.place(world);
    entities.push(t);
    return t;
  });
  tree.group.rotation.y = facing;
  tree.state = enraged ? 'charge' : 'flee';
  if (enraged) tree.setEnraged(true);
  tree.poseSprint(phase, lean);
  if (alert) tree.showAlert(alert);
  return tree;
}

function stageElementalAt(x, z, element, { phase = 1.0, lean = 0.14, facing = 0 } = {}) {
  const creature = seededBuild(() => {
    const e = new ElementalBlock(scene, tiles, x, z, element);
    e.place(world);
    entities.push(e);
    return e;
  });
  creature.faceYaw(facing);
  creature.poseHop(phase, lean);
  return creature;
}

/**
 * Raise a ring of overlapping, rounded turf mounds beyond a staged meadow.
 * A continuous embankment reads as contour terracing; discrete mounds give
 * the lumpy, layered skyline of rolling wooded hills.
 */
function stageHills(cx, cz, yaw, { base, mounds, seed = 0x51ce } = {}) {
  const f = fwdOf(yaw);
  const r = rightOf(yaw);
  const field = new Map();
  for (const m of mounds) {
    const mx = cx + f.x * m.d + r.x * m.l;
    const mz = cz + f.z * m.d + r.z * m.l;
    const x0 = Math.floor(mx - m.r);
    const x1 = Math.ceil(mx + m.r);
    const z0 = Math.floor(mz - m.r);
    const z1 = Math.ceil(mz + m.r);
    for (let x = Math.max(2, x0); x <= Math.min(SIZE - 3, x1); x++) {
      for (let z = Math.max(2, z0); z <= Math.min(SIZE - 3, z1); z++) {
        const dist = Math.hypot(x - mx, z - mz);
        if (dist > m.r) continue;
        const lift = Math.sin((1 - dist / m.r) * Math.PI / 2);
        const wobble = 0.88 + 0.24 * fbm(x * 0.27, z * 0.27, seed, 2);
        const peak = base + Math.round(m.h * lift * lift * wobble);
        const key = x * 128 + z;
        if (peak > (field.get(key) ?? -Infinity)) field.set(key, peak);
      }
    }
  }
  let raised = 0;
  for (const [key, peak] of field) {
    const x = Math.floor(key / 128);
    const z = key % 128;
    const sy = Math.round(world.surfaceY(x, z));
    if (!Number.isFinite(sy) || peak <= sy) continue;
    for (let y = sy; y < peak; y++) {
      // turf the crest so the hills read green instead of as bare dirt steps
      world.set(x, y, z, y >= peak - 2 ? BLOCK.TURF : BLOCK.LOAM);
    }
    raised++;
  }
  if (raised) world.buildAllChunks();
  return raised;
}

function treeDustBurst(tree, count = 4) {
  const p = tree.group.position;
  const yaw = tree.group.rotation.y;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const sx = fz;
  const sz = -fx;
  for (const side of [-1, 1]) {
    const foot = new THREE.Vector3(
      p.x - fx * 0.42 + sx * side * 0.27,
      p.y + 0.14,
      p.z - fz * 0.42 + sz * side * 0.27,
    );
    particles.spawn({ position: foot, tile: 'loam', count: Math.max(3, count), speed: 2.1, life: 0.7, gravity: -2, size: 0.34, spread: 0.7, up: 0.5 });
    particles.spawn({ position: foot, tile: 'sand', count: 3, speed: 1.7, life: 0.6, gravity: -2, size: 0.24, spread: 0.55, up: 0.65 });
    particles.spawn({ position: foot, tile: 'steam', count: 3, speed: 1.2, life: 0.5, gravity: -0.3, size: 0.2, spread: 0.45, up: 0.8 });
  }
  const canopy = new THREE.Vector3(p.x - fx * 0.9, p.y + 3.3, p.z - fz * 0.9);
  particles.spawn({ position: canopy, tile: 'leaves', count: 3, speed: 0.9, life: 1.25, gravity: -3.2, size: 0.18, spread: 0.8, up: 0.2 });
}

function enragedSparks(tree) {
  const p = tree.group.position;
  const top = new THREE.Vector3(p.x, p.y + 4.25, p.z);
  particles.spawn({ position: top, tile: 'crimson', count: 5, speed: 0.9, life: 0.85, gravity: 1.1, size: 0.11, spread: 0.75, up: 1.7 });
  particles.spawn({ position: top, tile: 'ember', count: 3, speed: 0.7, life: 0.8, gravity: 1.4, size: 0.1, spread: 0.6, up: 1.9 });
}

function steamPuff(x, y, z, count = 6) {
  particles.spawn({
    position: new THREE.Vector3(x, y, z),
    tile: 'steam', count, speed: 0.9, life: 1.25, gravity: 1.4, size: 0.22, spread: 0.55, up: 1.5,
  });
}

function placeBasaltBlock(x, z) {
  const gy = surfaceAt(x, z);
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  const by = Math.floor(gy) - 1;
  if (by < 1) return null;
  world.edit(bx, by, bz, BLOCK.BASALT);
  return new THREE.Vector3(bx + 0.5, by + 1.05, bz + 0.5);
}

function warmParticles(steps = 8) {
  for (let i = 0; i < steps; i++) particles.update(1 / 60);
}

/**
 * Level a meadow patch under a staged scene, using the real block world, so
 * legs, dust and grounded props read without a terrain ledge cutting them off.
 */
function flattenStageClearing(cx, cz, halfW, halfD, yaw) {
  const f = fwdOf(yaw);
  const r = rightOf(yaw);
  const skirt = 9;
  const cells = [];
  // Walk the clearing's axis-aligned bounding box and test each whole column
  // against the rotated footprint. Stepping along f/r and rounding instead
  // visits some columns twice and skips others, which punched the repeating
  // 1x1 holes through an otherwise levelled meadow.
  const reachX = Math.abs(f.x) * halfD + Math.abs(r.x) * halfW;
  const reachZ = Math.abs(f.z) * halfD + Math.abs(r.z) * halfW;
  let top = -Infinity;
  for (let x = Math.floor(cx - reachX - skirt); x <= Math.ceil(cx + reachX + skirt); x++) {
    for (let z = Math.floor(cz - reachZ - skirt); z <= Math.ceil(cz + reachZ + skirt); z++) {
      if (x < 1 || x >= SIZE - 1 || z < 1 || z >= SIZE - 1) continue;
      const dx = x - cx;
      const dz = z - cz;
      const over = Math.max(Math.abs(dx * f.x + dz * f.z) - halfD, Math.abs(dx * r.x + dz * r.z) - halfW);
      if (over > 0 && over > skirt) continue;
      const sy = surfaceAt(x, z);
      if (over <= 0 && Number.isFinite(sy)) top = Math.max(top, Math.round(sy));
      cells.push([x, z, over]);
    }
  }
  if (!Number.isFinite(top)) top = Math.round(surfaceAt(cx, cz));
  top = Math.max(2, Math.min(HEIGHT - 6, top));

  for (const [x, z, over] of cells) {
    // Level the clearing itself, then blend its edge back into the natural
    // terrain over the skirt so the meadow never ends in a plateau cliff.
    let target = top;
    if (over > 0) {
      const natural = Math.round(world.heightAt(x, z));
      target = Math.round(top + (natural - top) * (over / skirt));
    }
    target = Math.max(2, Math.min(HEIGHT - 6, target));
    // carve everything above the stage height, then fill down to the first
    // solid block so the clearing is one supported, fully turfed surface
    for (let y = target + 1; y < HEIGHT; y++) {
      if (world.get(x, y, z) !== BLOCK.AIR) world.set(x, y, z, BLOCK.AIR);
    }
    for (let y = target; y >= 0; y--) {
      if (world.get(x, y, z) !== BLOCK.AIR) break;
      world.set(x, y, z, y === target ? BLOCK.TURF : BLOCK.LOAM);
    }
    world.set(x, target, z, BLOCK.TURF);
  }
  world.buildAllChunks();
  return top + 1;
}

/* 1. MENU: drone/top-down cover over the floating islands. */
function stageMenu() {
  stageRng = makeRng(0x4d3e17);
  beginStageWorld(20271128);
  state = 'menu';
  setScreens('menu');
  dom.hud.classList.add('hidden');

  const cx = SIZE / 2;
  const cz = SIZE / 2;
  if (scene.fog) scene.fog.far = 300;
  setStageCamera(cx + 20, 62, cz + 32, cx - 2, 18, cz - 2);

  // place runners on the main island
  const main = world.islands[0];
  const sites = world.treeSites.slice(0, 4);
  for (const site of sites) {
    const tree = stageTreeAt(site.x + 0.5, site.z + 0.5, { phase: 1.1, lean: 0.5, facing: Math.random() * 6, alert: 'bang' });
    tree.glanceAt(cx, cz);
    treeDustBurst(tree, 4);
  }
  // elementals on main island magma/water
  for (const spot of world.magmaSpots.slice(0, 2)) {
    const e = stageElementalAt(spot.x + 0.5, spot.z + 0.5, 'magma', { phase: 0.6, lean: 0.18 });
    e.faceYaw(Math.atan2(cx - e.group.position.x, cz - e.group.position.z));
  }
  warmParticles(8);
  return;
}

/* 2. HERO: third-person avatar with axe, wide view over the living islands. */
function stageHero() {
  stageRng = makeRng(0x8a17e3);
  beginStageWorld(20271128);
  state = 'playing';
  setScreens(null);
  thirdPerson = true;
  selectSlot(0);

  const spawn = world.spawn;
  player.pos.set(spawn.x, spawn.y + 0.02, spawn.z);
  player.yaw = Math.atan2(-(SIZE / 2 - spawn.x), -(SIZE / 2 - spawn.z));
  player.pitch = -0.06;
  player.vel.set(0, 0, 0);
  player.bob = 1.3;
  const f = fwdOf(player.yaw);
  const r = rightOf(player.yaw);

  elapsed = 78;
  stats.trees = 6;
  stats.stones = 2;
  stats.cooled = 3;
  best = 420;
  updateHud(true);

  const camX = player.pos.x - f.x * 8.5 + r.x * 3.2;
  const camZ = player.pos.z - f.z * 8.5 + r.z * 3.2;
  setStageCamera(
    camX,
    player.pos.y + 5.2,
    camZ,
    player.pos.x + f.x * 7.0,
    player.pos.y + 1.0,
    player.pos.z + f.z * 7.0,
  );
  updateAvatar();

  // runners ahead of the avatar, all standing on real island turf
  const specs = [
    { d: 5.5, s: -2.2, phase: 1.1, turn: 1.15 },
    { d: 6.5, s: 1.8, phase: 2.5, turn: -1.25 },
    { d: 8.5, s: -0.5, phase: 0.6, turn: 1.05 },
    { d: 9.0, s: 3.4, phase: 3.1, turn: -1.15 },
  ];
  for (const spec of specs) {
    const x = player.pos.x + f.x * spec.d + r.x * spec.s;
    const z = player.pos.z + f.z * spec.d + r.z * spec.s;
    if (!Number.isFinite(world.surfaceY(x, z))) continue;
    const tree = stageTreeAt(x, z, {
      phase: spec.phase,
      lean: 0.48,
      facing: yawTo(x, z, camX, camZ) + spec.turn,
    });
    tree.glanceAt(camX, camZ);
    treeDustBurst(tree, 4);
  }

  // the elemental chase on the pond side
  for (const [x, z, el] of [[25, 35, 'water'], [40, 29, 'magma'], [27, 36, 'water']]) {
    if (!Number.isFinite(world.surfaceY(x, z))) continue;
    const e = stageElementalAt(x, z, el, { phase: 0.9, lean: 0.2 });
    e.faceYaw(Math.atan2(camX - x, camZ - z));
  }
  const p = placeBasaltBlock(34, 30);
  if (p) steamPuff(p.x, p.y, p.z, 5);
  warmParticles(8);
}

/* 3. ELEMENTAL: close 3/4 on water hunting magma over the island edge. */
function stageElemental() {
  stageRng = makeRng(0x3f0a12);
  beginStageWorld(20271128);
  state = 'playing';
  setScreens(null);
  selectSlot(5);

  elapsed = 34;
  stats.trees = 2;
  stats.cooled = 5;
  best = 420;
  updateHud(true);

  const base = world.spawn;
  const camX = base.x - 8.5;
  const camZ = base.z + 9.5;
  setStageCamera(camX, base.y + 3.4, camZ, base.x + 2.0, base.y + 0.6, base.z - 1.0);

  const spots = [
    [-1.5, 1.4, 'magma', 0.5, 0.24],
    [-0.6, 1.1, 'water', 1.45, 0.32],
    [0.6, -1.6, 'magma', 2.25, 0.18],
    [1.3, -1.2, 'water', 0.75, 0.26],
    [2.4, 2.2, 'magma', 1.7, 0.22],
  ];
  for (const [dx, dz, el, phase, lean] of spots) {
    const x = base.x + dx;
    const z = base.z + dz;
    if (!Number.isFinite(world.surfaceY(x, z))) continue;
    const e = stageElementalAt(x, z, el, { phase, lean });
    e.faceYaw(Math.atan2(camX - x, camZ - z));
    if (el === 'magma') {
      particles.spawn({
        position: new THREE.Vector3(x, e.group.position.y + 1.35, z),
        tile: 'ember', count: 3, speed: 0.7, life: 0.75, gravity: 1.5, size: 0.1, spread: 0.6, up: 1.7,
      });
    } else {
      steamPuff(x, e.group.position.y + 0.95, z, 4);
    }
  }

  for (const [x, z] of [[base.x - 2, base.z + 3], [base.x + 3, base.z - 2], [base.x - 3, base.z - 1]]) {
    const p = placeBasaltBlock(x, z);
    if (p) steamPuff(p.x, p.y + 0.15, p.z, 7);
  }

  // runners on the surviving grove behind the hunt
  for (const [dx, dz, phase, turn] of [[-5, 4, 1.2, 1.1], [4, 5, 2.6, -1.2], [6, 2, 0.7, 1.05]]) {
    const x = base.x + dx;
    const z = base.z + dz;
    if (!Number.isFinite(world.surfaceY(x, z))) continue;
    const tree = stageTreeAt(x, z, { phase, lean: 0.46, facing: yawTo(x, z, camX, camZ) + turn });
    tree.glanceAt(camX, camZ);
    treeDustBurst(tree, 3);
  }
  warmParticles(8);
}

/* 4. DEFEAT: the lose modal with enraged cedars looming over the island. */
function stageDefeat() {
  stageRng = makeRng(0x0defea7);
  beginStageWorld(20271128);

  const spawn = world.spawn;
  player.pos.set(spawn.x, spawn.y + 0.02, spawn.z);
  player.yaw = Math.atan2(-(SIZE / 2 - spawn.x), -(SIZE / 2 - spawn.z));
  const f = fwdOf(player.yaw);
  const r = rightOf(player.yaw);

  const camX = player.pos.x - f.x * 1.2;
  const camZ = player.pos.z - f.z * 1.2;
  setStageCamera(camX, player.pos.y + 3.2, camZ, player.pos.x + f.x * 5.0, player.pos.y + 2.4, player.pos.z + f.z * 5.0);

  for (const [d, l, phase, scale] of [[6.2, 3.8, 1.4, 1.18], [7.0, -3.8, 2.9, 1.08]]) {
    const x = player.pos.x + f.x * d + r.x * l;
    const z = player.pos.z + f.z * d + r.z * l;
    if (!Number.isFinite(world.surfaceY(x, z))) continue;
    const tree = stageTreeAt(x, z, {
      phase,
      lean: 0.5,
      facing: yawTo(x, z, camX, camZ),
      alert: 'angry',
      enraged: true,
    });
    tree.group.scale.setScalar(scale);
    tree.glanceAt(camX, camZ);
    enragedSparks(tree);
    treeDustBurst(tree, 3);
  }

  stats.trees = 4;
  stats.stones = 2;
  stats.cooled = 2;
  elapsed = 83;
  state = 'playing';
  endRun('THE FOREST GOT YOU!', 'Trampled by a furious cedar.');
  warmParticles(6);
}

const STAGE_PRESETS = {
  menu: stageMenu,
  hero: stageHero,
  elemental: stageElemental,
  defeat: stageDefeat,
};

function stageShot(name) {
  const preset = STAGE_PRESETS[name];
  if (!preset) return false;
  frozen = false;
  stagedCamera = false;
  stageTick = null;
  particles.clear();
  document.body.classList.add('shot');
  preset();
  frozen = true;
  window.__stageName = name;
  window.__shotReady = true;
  window.dispatchEvent(new CustomEvent('timberrun:shot', { detail: { name } }));
  return true;
}

window.__stageShot = async (name) => {
  const ok = stageShot(name);
  if (!ok) return false;
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return true;
};

window.__setFrozen = (value) => {
  frozen = value !== false;
  lastTime = performance.now();
  return frozen;
};

window.__stagePresets = Object.keys(STAGE_PRESETS);
window.__debugScene = { scene, camera, entities, world, THREE, player };

const rawShot = new URLSearchParams(location.search).get('shot');
if (rawShot) {
  const aliases = { '01': 'menu', '02': 'hero', '03': 'elemental', '04': 'defeat' };
  stageShot(aliases[rawShot] ?? rawShot);
}

requestAnimationFrame(frame);
