// Every pixel in TIMBER RUN! is painted here, on offscreen canvases, before the
// first frame. Nothing is downloaded and no image file ships with the game: the
// atlas, the entity textures, the hotbar icons and the pixel hearts all come out
// of a little 16x16 painter with a seeded brush.
import * as THREE from '../vendor/three.module.js';
import { makeRng } from './noise.js';

export const TILE = 16;
export const ATLAS_COLS = 4;

/* ------------------------------------------------------------------ */
/* painting primitives                                                 */
/* ------------------------------------------------------------------ */

function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const ctx2d = (c) => c.getContext('2d', { willReadFrequently: false });

function fill(ctx, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, TILE, TILE);
}

function px(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

function speckle(ctx, rng, colors, count, yMin = 0, yMax = TILE) {
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rng() * TILE);
    const y = yMin + Math.floor(rng() * (yMax - yMin));
    px(ctx, x, y, colors[Math.floor(rng() * colors.length)]);
  }
}

/* ------------------------------------------------------------------ */
/* the sixteen tiles                                                   */
/* ------------------------------------------------------------------ */

function turfTop(ctx, rng) {
  fill(ctx, '#3fbf6e');
  speckle(ctx, rng, ['#37ad60', '#4ece7d', '#2f9c55', '#57d98a'], 46);
  // little clover clusters
  for (let i = 0; i < 4; i++) {
    const x = 1 + Math.floor(rng() * 13);
    const y = 1 + Math.floor(rng() * 13);
    px(ctx, x, y, '#1f8b4c');
    px(ctx, x + 1, y, '#2aa55a');
    px(ctx, x, y + 1, '#2aa55a');
  }
}

function turfSide(ctx, rng) {
  fill(ctx, '#8a5230');
  speckle(ctx, rng, ['#7a4628', '#995c36', '#6d3d22', '#a4683f'], 40, 5);
  // grass cap with a scalloped lower edge
  for (let x = 0; x < TILE; x++) {
    const depth = 4 + (rng() > 0.55 ? 1 : 0) + (rng() > 0.86 ? 1 : 0);
    ctx.fillStyle = '#3fbf6e';
    ctx.fillRect(x, 0, 1, depth);
    ctx.fillStyle = '#2f9c55';
    ctx.fillRect(x, depth - 1, 1, 1);
  }
  speckle(ctx, rng, ['#4ece7d', '#37ad60'], 10, 0, 4);
}

function loam(ctx, rng) {
  fill(ctx, '#7f4a2a');
  speckle(ctx, rng, ['#6f3f22', '#8d5631', '#63381f', '#9a6039'], 58);
  speckle(ctx, rng, ['#4f2c17'], 6);
}

function granite(ctx, rng) {
  fill(ctx, '#8f939b');
  speckle(ctx, rng, ['#7b7f88', '#a3a7b0', '#6d717a', '#b2b6be'], 52);
  // a couple of warm flecks keep the stone from reading as flat grey
  speckle(ctx, rng, ['#b08e6a', '#8b7a63'], 4);
}

function cracked(ctx, rng) {
  granite(ctx, rng);
  ctx.fillStyle = '#4b4f58';
  let x = 3;
  let y = 1;
  while (y < 15) {
    px(ctx, x, y, '#4b4f58');
    if (rng() > 0.45) x += rng() > 0.5 ? 1 : -1;
    x = Math.max(0, Math.min(15, x));
    y += 1;
  }
  ctx.fillStyle = '#5d616a';
  for (let i = 0; i < 6; i++) px(ctx, Math.floor(rng() * 14) + 1, 6 + Math.floor(rng() * 8), '#5d616a');
}

function basalt(ctx, rng) {
  fill(ctx, '#38313f');
  speckle(ctx, rng, ['#2b2531', '#46405a', '#57506b', '#241f2a'], 50);
  ctx.fillStyle = '#5f5872';
  ctx.fillRect(0, 6, 16, 1);
}

function sand(ctx, rng) {
  fill(ctx, '#e8d29b');
  speckle(ctx, rng, ['#d9c085', '#f5e7bd', '#cdb377'], 44);
}

function logTop(ctx, rng) {
  fill(ctx, '#a97642');
  const rings = ['#8a5a33', '#c39458', '#7d4f2b', '#a97642'];
  for (let i = 0; i < rings.length; i++) {
    const r = 6 - i;
    ctx.strokeStyle = rings[i];
    ctx.lineWidth = 1;
    ctx.strokeRect(8 - r, 8 - r, r * 2, r * 2);
  }
  ctx.fillStyle = '#6d4327';
  ctx.strokeRect(0.5, 0.5, 15, 15);
  px(ctx, 8, 8, '#ffe0a8');
}

function logSide(ctx, rng) {
  fill(ctx, '#8b5a33');
  // vertical cedar ridges
  const shades = ['#7a4c2a', '#9d6a3f', '#6e4423', '#8b5a33', '#a5744a'];
  for (let x = 0; x < TILE; x++) {
    ctx.fillStyle = shades[(x * 7 + Math.floor(rng() * 2)) % shades.length];
    ctx.fillRect(x, 0, 1, TILE);
  }
  speckle(ctx, rng, ['#5c3819', '#b48254'], 16);
  // knots
  for (let k = 0; k < 2; k++) {
    const kx = 3 + Math.floor(rng() * 9);
    const ky = 3 + Math.floor(rng() * 10);
    px(ctx, kx, ky, '#4e2f14');
    px(ctx, kx + 1, ky, '#5c3819');
    px(ctx, kx, ky + 1, '#5c3819');
  }
}

function leaves(ctx, rng) {
  fill(ctx, '#2fa35c');
  speckle(ctx, rng, ['#3fc273', '#268a4c', '#57d98a', '#1e7c46'], 70);
  for (let i = 0; i < 7; i++) px(ctx, Math.floor(rng() * 16), Math.floor(rng() * 16), '#17643a');
  speckle(ctx, rng, ['#8ff0a4'], 3);
}

function water(ctx, rng) {
  fill(ctx, '#2a7fff');
  for (let i = 0; i < 5; i++) {
    const x = Math.floor(rng() * 10);
    const y = 2 + Math.floor(rng() * 12);
    ctx.fillStyle = '#8fdcff';
    ctx.fillRect(x, y, 3, 1);
  }
  speckle(ctx, rng, ['#1552c9', '#5cc6f2', '#c8f2ff'], 26);
}

function magma(ctx, rng) {
  fill(ctx, '#ef6a17');
  for (let i = 0; i < 9; i++) {
    const x = Math.floor(rng() * 14);
    const y = Math.floor(rng() * 14);
    const w = 1 + Math.floor(rng() * 3);
    ctx.fillStyle = rng() > 0.5 ? '#ffb020' : '#ffd447';
    ctx.fillRect(x, y, w, 1 + Math.floor(rng() * 2));
  }
  speckle(ctx, rng, ['#b83c0c', '#ffedaa'], 16);
}

function planks(ctx, rng) {
  fill(ctx, '#a5733f');
  for (let row = 0; row < 4; row++) {
    ctx.fillStyle = row % 2 ? '#9a6a39' : '#ab7a45';
    ctx.fillRect(0, row * 4, 16, 3);
    ctx.fillStyle = '#6d4327';
    ctx.fillRect(0, row * 4 + 3, 16, 1);
    // staggered nail seams
    const seam = row % 2 ? 5 : 11;
    ctx.fillRect(seam, row * 4, 1, 3);
  }
  speckle(ctx, rng, ['#8a5c31', '#c08a52'], 12);
}

function keg(ctx, rng) {
  fill(ctx, '#5a3a24');
  speckle(ctx, rng, ['#4b2f1c', '#6b472b'], 22);
  ctx.fillStyle = '#d99b2b';
  ctx.fillRect(0, 3, 16, 2);
  ctx.fillRect(0, 11, 16, 2);
  speckle(ctx, rng, ['#ffd98a', '#a06d12'], 10, 3, 5);
  speckle(ctx, rng, ['#ffd98a', '#a06d12'], 10, 11, 13);
  ctx.fillStyle = '#331f10';
  ctx.fillRect(6, 6, 4, 4);
  px(ctx, 7, 7, '#f0b03c');
}

function appleTile(ctx, rng) {
  fill(ctx, '#2c1a10');
  speckle(ctx, rng, ['#3a2517', '#22140b'], 20);
}

function brass(ctx, rng) {
  fill(ctx, '#d99b2b');
  speckle(ctx, rng, ['#f0bd5c', '#a06d12', '#ffe9ae'], 34);
  ctx.fillStyle = '#ffe9ae';
  ctx.fillRect(0, 0, 16, 2);
  ctx.fillStyle = '#8a5c10';
  ctx.fillRect(0, 14, 16, 2);
}

const PAINTERS = {
  turfTop, turfSide, loam, granite, cracked, basalt, sand,
  logTop, logSide, leaves, water, magma, planks, keg, apple: appleTile, brass,
};

export const TILE_NAMES = Object.keys(PAINTERS);

/* ------------------------------------------------------------------ */
/* hotbar / tool icons                                                 */
/* ------------------------------------------------------------------ */

function blockIcon(ctx, topColor, faceColor, sideColor, edgeColor) {
  ctx.clearRect(0, 0, 16, 16);
  // top face (trapezoid)
  for (let y = 2; y <= 5; y++) {
    const sh = 5 - y;
    ctx.fillStyle = y < 4 ? topColor : shade(topColor, 0.9);
    ctx.fillRect(1 + sh, y, 14 - sh * 2, 1);
  }
  // front + side faces
  ctx.fillStyle = faceColor;
  ctx.fillRect(1, 6, 9, 9);
  ctx.fillStyle = sideColor;
  ctx.fillRect(10, 6, 5, 9);
  // outline
  ctx.strokeStyle = edgeColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 5.5, 14, 10);
  ctx.fillStyle = shade(topColor, 0.7);
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(2 + ((i * 5) % 9), 7 + ((i * 7) % 7), 1, 1);
  }
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * amount);
  const g = Math.round(((n >> 8) & 255) * amount);
  const b = Math.round((n & 255) * amount);
  return `rgb(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)})`;
}

function drawAxe(ctx, enraged = false) {
  ctx.clearRect(0, 0, 16, 16);
  // cedar handle
  ctx.fillStyle = '#8a5a33';
  for (let i = 0; i < 12; i++) ctx.fillRect(3 + Math.floor(i * 0.7), 3 + i, 2, 1);
  ctx.fillStyle = '#6d4327';
  ctx.fillRect(11, 3, 1, 3);
  // brass-and-steel head: a warm wedge, never a real-world axe silhouette
  const head = enraged ? '#ffcf5a' : '#f0b03c';
  ctx.fillStyle = head;
  ctx.fillRect(6, 2, 8, 4);
  ctx.fillRect(9, 1, 5, 2);
  ctx.fillStyle = '#ffe9ae';
  ctx.fillRect(7, 3, 6, 1);
  ctx.fillStyle = '#a06d12';
  ctx.fillRect(6, 5, 9, 1);
  ctx.fillRect(13, 2, 1, 3);
}

function drawPick(ctx) {
  ctx.clearRect(0, 0, 16, 16);
  ctx.fillStyle = '#8a5a33';
  for (let i = 0; i < 12; i++) ctx.fillRect(7, 3 + i, 2, 1);
  ctx.fillStyle = '#b9bdc6';
  ctx.fillRect(2, 3, 12, 2);
  ctx.fillRect(1, 4, 2, 3);
  ctx.fillRect(13, 4, 2, 3);
  ctx.fillStyle = '#e6eaef';
  ctx.fillRect(4, 3, 8, 1);
  ctx.fillStyle = '#7b7f88';
  ctx.fillRect(2, 5, 10, 1);
}

function drawApple(ctx) {
  ctx.clearRect(0, 0, 16, 16);
  ctx.fillStyle = '#e0453c';
  ctx.fillRect(4, 5, 8, 8);
  ctx.fillRect(3, 7, 10, 5);
  ctx.fillRect(5, 4, 6, 9);
  ctx.fillStyle = '#ff7b6b';
  ctx.fillRect(5, 6, 3, 3);
  ctx.fillStyle = '#8d1f16';
  ctx.fillRect(11, 10, 2, 3);
  ctx.fillStyle = '#5b3a1e';
  ctx.fillRect(8, 2, 1, 3);
  ctx.fillStyle = '#5fcf6a';
  ctx.fillRect(9, 2, 3, 2);
  ctx.fillStyle = '#3ea44e';
  ctx.fillRect(11, 3, 1, 1);
}

const ICON_PAINTERS = {
  axe: (ctx) => drawAxe(ctx, false),
  axeGolden: (ctx) => drawAxe(ctx, true),
  pick: drawPick,
  log: (ctx) => {
    blockIcon(ctx, '#c39458', '#8b5a33', '#6e4423', '#3d2515');
    ctx.fillStyle = '#a97642';
    ctx.fillRect(2, 7, 7, 7);
    ctx.strokeStyle = '#6d4327';
    ctx.strokeRect(2.5, 7.5, 6, 6);
  },
  turf: (ctx) => blockIcon(ctx, '#3fbf6e', '#5aa06a', '#3d7b4d', '#1d3b24'),
  granite: (ctx) => blockIcon(ctx, '#a3a7b0', '#8f939b', '#6d717a', '#3a3d44'),
  water: (ctx) => blockIcon(ctx, '#8fdcff', '#2a7fff', '#1552c9', '#0b2a6b'),
  magma: (ctx) => blockIcon(ctx, '#ffd447', '#ef6a17', '#b83c0c', '#5c1a05'),
  keg: (ctx) => {
    blockIcon(ctx, '#6b472b', '#5a3a24', '#3f2716', '#2a170c');
    ctx.fillStyle = '#d99b2b';
    ctx.fillRect(1, 8, 14, 2);
    ctx.fillRect(1, 12, 14, 2);
  },
  apple: drawApple,
};

function iconCanvas(name) {
  const c = newCanvas(16, 16);
  (ICON_PAINTERS[name] ?? drawApple)(ctx2d(c));
  return c;
}

/* ------------------------------------------------------------------ */
/* pixel hearts                                                        */
/* ------------------------------------------------------------------ */

const HEART = [
  '.XX.XX.',
  'XXXXXXX',
  'XXXXXXX',
  'XXXXXXX',
  '.XXXXX.',
  '..XXX..',
  '...X...',
];

function heartCanvas(state) {
  const c = newCanvas(7, 7);
  const ctx = ctx2d(c);
  for (let y = 0; y < HEART.length; y++) {
    for (let x = 0; x < HEART[y].length; x++) {
      if (HEART[y][x] !== 'X') continue;
      const half = x > 2;
      let color;
      if (state === 'empty') color = y === 0 ? '#4a3324' : '#33221a';
      else if (state === 'half' && half) color = y === 0 ? '#4a3324' : '#33221a';
      else color = y === 0 || (x === 1 && y === 1) ? '#ff9a86' : y >= 5 ? '#a52a1e' : '#e6483c';
      px(ctx, x, y, color);
    }
  }
  return c;
}

/* ------------------------------------------------------------------ */
/* tiny sprite canvases for entity emotes                              */
/* ------------------------------------------------------------------ */

export function alertSprite(kind) {
  const c = newCanvas(16, 16);
  const ctx = ctx2d(c);
  if (kind === 'bang') {
    ctx.fillStyle = '#2a1808';
    ctx.fillRect(6, 1, 4, 10);
    ctx.fillRect(6, 13, 4, 3);
    ctx.fillStyle = '#ffcf5a';
    ctx.fillRect(7, 2, 2, 8);
    ctx.fillRect(7, 14, 2, 1);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(7, 2, 1, 4);
  } else if (kind === 'sweat') {
    ctx.fillStyle = '#1c3d55';
    ctx.fillRect(6, 4, 4, 4);
    ctx.fillRect(7, 2, 2, 3);
    ctx.fillRect(7, 8, 2, 3);
    ctx.fillRect(8, 11, 1, 2);
    ctx.fillStyle = '#7fd4ff';
    ctx.fillRect(7, 5, 3, 3);
    ctx.fillRect(8, 3, 1, 2);
    ctx.fillStyle = '#d8f6ff';
    ctx.fillRect(7, 5, 1, 2);
  } else {
    // anger mark
    ctx.fillStyle = '#ff3b30';
    ctx.fillRect(3, 3, 4, 2);
    ctx.fillRect(3, 3, 2, 4);
    ctx.fillRect(9, 9, 4, 2);
    ctx.fillRect(11, 5, 2, 4);
    ctx.fillStyle = '#ffb3a8';
    ctx.fillRect(4, 3, 1, 1);
    ctx.fillRect(11, 10, 1, 1);
  }
  return c;
}

/* ------------------------------------------------------------------ */
/* public build                                                        */
/* ------------------------------------------------------------------ */

function configureTexture(tex, pixelated = true) {
  tex.magFilter = pixelated ? THREE.NearestFilter : THREE.LinearFilter;
  tex.minFilter = pixelated ? THREE.NearestMipmapLinearFilter : THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = pixelated;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Each tile sits in the middle of a cell filled by repeating it, so that every
// mip level still samples this tile's own pixels instead of its neighbour's.
export const PAD = 16;
export const CELL = TILE + PAD * 2;
export const ATLAS_SIZE = CELL * ATLAS_COLS;

export function buildTextures(seed = 1337) {
  const tiles = {};
  TILE_NAMES.forEach((name, i) => {
    const c = newCanvas(TILE, TILE);
    PAINTERS[name](ctx2d(c), makeRng(seed + i * 7919));
    tiles[name] = c;
  });

  const atlasCanvas = newCanvas(ATLAS_SIZE, ATLAS_SIZE);
  const actx = ctx2d(atlasCanvas);
  actx.imageSmoothingEnabled = false;
  TILE_NAMES.forEach((name, i) => {
    const ox = (i % ATLAS_COLS) * CELL;
    const oy = Math.floor(i / ATLAS_COLS) * CELL;
    for (let ty = 0; ty < 3; ty++) {
      for (let tx = 0; tx < 3; tx++) actx.drawImage(tiles[name], ox + tx * TILE, oy + ty * TILE);
    }
  });

  const atlas = configureTexture(new THREE.CanvasTexture(atlasCanvas));
  const map = {};
  for (const [name, canvas] of Object.entries(tiles)) {
    map[name] = configureTexture(new THREE.CanvasTexture(canvas));
  }

  const icons = {};
  for (const name of Object.keys(ICON_PAINTERS)) icons[name] = iconCanvas(name).toDataURL('image/png');

  const hearts = {
    full: heartCanvas('full').toDataURL('image/png'),
    half: heartCanvas('half').toDataURL('image/png'),
    empty: heartCanvas('empty').toDataURL('image/png'),
  };

  return { atlas, atlasCanvas, tiles, textures: map, icons, hearts, tileIndex: tileIndexMap() };
}

export function tileIndexMap() {
  const idx = {};
  TILE_NAMES.forEach((name, i) => { idx[name] = i; });
  return idx;
}
