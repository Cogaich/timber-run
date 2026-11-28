// TIMBER RUN! — Phase 1 core MVP: a first-person voxel grove where the trees
// uproot and run when you reach for the axe, water turns magma to cold basalt,
// and the whole grove comes for whoever chops one of its cedars.
import * as THREE from '../vendor/three.module.js';
import { buildTextures } from './textures.js';
import { World, SIZE, HEIGHT, WATER_LEVEL } from './world.js';
import { BLOCK, BLOCKS, blockCubeMaterials } from './blocks.js';
import { Particles } from './particles.js';
import { LivingTree, StoneCreature } from './entities.js';
import { clamp } from './noise.js';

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

const SKY = 0x8ecfe6;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 42, 118);

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 240);
scene.add(camera);

scene.add(new THREE.HemisphereLight(0xd6efff, 0x466b3a, 1.15));
const sun = new THREE.DirectionalLight(0xfff2cf, 1.65);
sun.position.set(30, 62, 18);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xbcd9ff, 0.35);
fill.position.set(-24, 20, -30);
scene.add(fill);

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

  const axe = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.05), new THREE.MeshLambertMaterial({ color: 0x8a5a33 }));
  handle.position.y = -0.2;
  axe.add(handle);
  const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.07), new THREE.MeshLambertMaterial({ color: 0xf0b03c }));
  axeHead.position.set(0.05, 0.02, 0);
  axe.add(axeHead);
  axe.position.set(0, -0.5, 0);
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
  avatarParts.armR.rotation.x = stride * 0.8 - 0.25;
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
let best = 0;
try { best = Number(localStorage.getItem('timberrun.best')) || 0; } catch { best = 0; }

const stats = { trees: 0, stones: 0, cooled: 0 };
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

function startRun(newMode, newSeed = (Math.random() * 1e9) | 0) {
  mode = newMode;
  thirdPerson = false;
  makeWorld(newSeed);
  resetPlayer();
  resetRunStats();
  state = 'playing';
  setScreens(null);
  updateHud(true);
  showToast(newMode === 'story' ? 'The grove remembers you…' : 'Timber Run! The trees are watching.');
  lockPointer();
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
  setScreens('victory');
  dom.hud.classList.add('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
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
  { id: 'cool', label: 'Cool 2 magma blocks with water', hint: 'Pick Water Block and right-click beside magma.', goal: 2, progress: () => stats.cooled },
  { id: 'survive', label: 'Survive for 90 seconds', hint: 'The grove gets angrier the longer you stay.', goal: 90, progress: () => Math.floor(elapsed) },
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
  if (allDone && state === 'playing') winStory();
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

  if (player.pos.y < -12) {
    endRun('A LONG WAY DOWN', 'You stepped off the edge of the grove.');
    return;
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
      if (entity.kind === 'tree') onTreeKilled(entity);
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
/* world pulse: water cooling, entity updates, contact damage          */
/* ------------------------------------------------------------------ */

function worldPulse(dt) {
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

  if (thirdPerson) {
    const back = new THREE.Vector3(0, 0, 1).applyEuler(euler);
    const right = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, player.yaw, 0));
    const hit = world.raycast(eyePos, back, 5.2);
    let dist = 4.2;
    if (hit) dist = Math.max(0.8, hit.t - 0.35);
    desiredCam.copy(eyePos).addScaledVector(back, dist).addScaledVector(right, 0.55);
    desiredCam.y += 0.3;
    camera.position.copy(desiredCam);
    camera.lookAt(eyePos.x + forward.x * 4, eyePos.y + forward.y * 4, eyePos.z + forward.z * 4);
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
  dom.statTime.textContent = formatTime(elapsed);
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

/* TEMP screenshot staging: ?shot=02|03|04 */
function lookFrom(px, py, pz, tx, ty, tz) {
  const dx = tx - px;
  const dy = ty - py;
  const dz = tz - pz;
  const flat = Math.hypot(dx, dz) || 0.001;
  player.yaw = Math.atan2(-dx, -dz);
  player.pitch = Math.atan2(dy, flat);
}

function stageScreenshot(tag) {
  if (tag === '01') return;
  startRun('endless', 20271128);
  dom.toast.classList.remove('show');
  dom.toast.classList.add('hidden');

  if (tag === '02') {
    selectSlot(0);
    thirdPerson = true;
    player.pitch = -0.16;
    player.yaw = Math.atan2(-(SIZE / 2 - player.pos.x), -(SIZE / 2 - player.pos.z));
    const runners = [];
    for (let i = 0; i < 5; i++) {
      const tree = new LivingTree(scene, tiles, player.pos.x, player.pos.z - 8);
      tree.place(world);
      tree.state = 'flee';
      tree.showAlert('bang');
      entities.push(tree);
      runners.push(tree);
    }
    // pin the runners in view every rendered frame: legs churn, loam flies,
    // and the nearest three glance back at the axe
    const specs = [
      { a: -0.58, d: 6.6 }, { a: -0.29, d: 4.9 }, { a: 0.01, d: 6.9 }, { a: 0.31, d: 5.2 }, { a: 0.58, d: 7.3 },
    ];
    stageTick = () => {
      runners.forEach((tree, i) => {
        if (!tree.alive) return;
        const spec = specs[i];
        const angle = player.yaw + spec.a;
        const x = player.pos.x - Math.sin(angle) * spec.d;
        const z = player.pos.z - Math.cos(angle) * spec.d;
        const gy = world.surfaceY(x, z);
        const groundY = Number.isFinite(gy) ? gy : player.pos.y;
        tree.group.position.set(x, groundY, z);
        tree.state = 'flee';
        tree.showAlert('bang');
        if (i < 3) tree.group.rotation.y = Math.atan2(player.pos.x - x, player.pos.z - z);
        if (Math.random() < 0.22) {
          particles.spawn({
            position: new THREE.Vector3(x, groundY + 0.06, z),
            tile: 'loam', count: 1, speed: 0.8, life: 0.45, gravity: -3, size: 0.1, spread: 0.45, up: 0.25,
          });
        }
      });
    };
  } else if (tag === '03') {
    // Water hunts the stranded magma vent: blocks crowd in from the pond side, the
    // rims they lean on cool to basalt, and steam climbs off the meeting line.
    const toPond = new THREE.Vector2(26 - 38, 34 - 26).normalize();
    let vent = null;
    let bestD = Infinity;
    for (const s of world.magmaSpots) {
      const d = Math.hypot(s.x - 38, s.z - 26);
      if (d < bestD) { bestD = d; vent = s; }
    }
    if (vent) {
      const level = vent.y;
      const magma = [];
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (world.get(vent.x + dx, level, vent.z + dz) === BLOCK.MAGMA) magma.push({ x: vent.x + dx, z: vent.z + dz });
        }
      }
      // water sites just off the vent, on the ground: flank the magma so it stays in view
      const sites = [];
      for (const m of magma) {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const x = m.x + dx;
          const z = m.z + dz;
          if (world.get(x, level, z) !== BLOCK.AIR) continue;
          if (world.get(x, level - 1, z) === BLOCK.AIR) continue;
          if (sites.some((s) => s.x === x && s.z === z)) continue;
          const along = (x - vent.x) * toPond.x + (z - vent.z) * toPond.y;
          const lateral = Math.abs((x - vent.x) * -toPond.y + (z - vent.z) * toPond.x);
          if (along < -1.5) continue;
          sites.push({ x, y: level, z, lateral });
        }
      }
      sites.sort((a, b) => b.lateral - a.lateral);
      const water = [];
      for (const s of sites) {
        world.edit(s.x, level, s.z, BLOCK.WATER);
        water.push(s);
        if (water.length >= 3) break;
      }
      // the magma each water block leans on turns to cold basalt
      const steamAt = [];
      let cooled = 0;
      for (const w of water) {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (cooled >= 2) break;
          if (coolAt(w.x + dx, level, w.z + dz)) {
            cooled++;
            steamAt.push(new THREE.Vector3(w.x + dx + 0.5, level + 0.9, w.z + dz + 0.5));
          }
        }
      }

      // stand a few paces off on the pond side, held a little above the slope so the
      // view down onto the vent is clear (first-person: the feet are never in frame)
      const target = new THREE.Vector3(vent.x + 0.5, level + 0.5, vent.z + 0.5);
      let stand = null;
      for (let d = 6; d <= 8 && !stand; d += 0.5) {
        for (let k = 0; k <= 6 && !stand; k++) {
          for (const sign of k === 0 ? [1] : [1, -1]) {
            if (stand) break;
            const a = Math.atan2(toPond.y, toPond.x) + sign * k * 0.18;
            const sx = vent.x + 0.5 + Math.cos(a) * d;
            const sz = vent.z + 0.5 + Math.sin(a) * d;
            const gy = world.surfaceY(sx, sz);
            if (!Number.isFinite(gy) || gy <= WATER_LEVEL + 1 || gy >= HEIGHT - 2) continue;
            if (world.get(Math.floor(sx), gy, Math.floor(sz)) !== BLOCK.AIR) continue;
            const feetY = Math.max(gy + 0.05, level + 0.55);
            const eye = new THREE.Vector3(sx, feetY + EYE, sz);
            // clear line to the vent's top face, not the aim point inside the block
            const surface = new THREE.Vector3(vent.x + 0.5, level + 1.05, vent.z + 0.5);
            const dir = surface.sub(eye);
            const dist = dir.length();
            dir.normalize();
            const hit = world.raycast(eye, dir, dist);
            if (hit && hit.t < dist - 0.5) continue;
            stand = { x: sx, y: feetY, z: sz };
          }
        }
      }
      if (stand) {
        player.pos.set(stand.x, stand.y, stand.z);
        player.vel.set(0, 0, 0);
        lookFrom(stand.x, stand.y + EYE, stand.z, target.x, target.y, target.z);
      }
      selectSlot(5);

      document.title = `diag vent=${vent.x},${vent.y},${vent.z} water=${water.length} cooled=${cooled} stand=${stand ? `${stand.x.toFixed(1)},${stand.y.toFixed(1)},${stand.z.toFixed(1)}` : 'none'} sites=${sites.length}`;
      for (const w of water.slice(0, 2)) steamAt.push(new THREE.Vector3(w.x + 0.5, w.y + 0.9, w.z + 0.5));
      let steamFrame = 0;
      stageTick = () => {
        if (stand) {
          player.pos.set(stand.x, stand.y, stand.z);
          player.vel.set(0, 0, 0);
        }
        if (steamFrame++ % 3 !== 0) return;
        for (const p of steamAt) {
          particles.spawn({ position: p, tile: 'steam', count: 1, speed: 0.9, life: 0.9, size: 0.13, gravity: 1.5, up: 1.2 });
        }
      };
    }
  } else if (tag === '04') {
    // stand the player at the spawn looking over the grove before the run ends, so the
    // lose screen sits over a real frame rather than the unpositioned opening camera
    const spawn = world.spawn;
    player.pos.set(spawn.x, spawn.y + 0.05, spawn.z);
    player.vel.set(0, 0, 0);
    lookFrom(player.pos.x, player.pos.y + EYE, player.pos.z, 26.5, 15.5, 34.5);
    updateCamera(1 / 60);
    stats.trees = 4;
    stats.stones = 2;
    stats.cooled = 2;
    elapsed = 83;
    endRun('THE FOREST GOT YOU!', 'Trampled by a furious cedar.');
  }
}

const shotTag = new URLSearchParams(location.search).get('shot');
if (shotTag) stageScreenshot(shotTag);

requestAnimationFrame(frame);
