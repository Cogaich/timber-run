// The voxel grove, now floating: a handful of sky islands (grass tops, dirt/
// stone undersides, empty void between and below) in a bounded 64 x 48 x 64
// field. Generated as islands, meshed in 16 x 16 chunks, queried by player,
// creatures and camera.
import * as THREE from '../vendor/three.module.js';
import { BLOCK, BLOCKS, tileRect } from './blocks.js';
import { fbm, makeRng, clamp, smoothstep } from './noise.js';

export const SIZE = 64;
export const HEIGHT = 48;
export const CHUNK = 16;
export const WATER_LEVEL = 19;
export const MAGMA_LEVEL = 17;

// Islands: main + 3 satellites + 1 connector stepping-stone.
const ISLAND_DEFS = [
  { name: 'main',    cx: 30, cz: 32, r: 12.5, top: 23, depth: 11, seed: 1 },
  { name: 'ember',   cx: 47, cz: 16, r: 4.8,  top: 26, depth: 7,  seed: 2 },
  { name: 'grove',   cx: 15, cz: 44, r: 5.2,  top: 20, depth: 7,  seed: 3 },
  { name: 'stone',   cx: 46, cz: 45, r: 4.2,  top: 22, depth: 6,  seed: 4 },
  { name: 'stepping',cx: 39, cz: 24, r: 1.9,  top: 24, depth: 5,  seed: 5 },
];

const POND = { x: 30, z: 32, r: 5.0 };
const LAVA = { x: 41, z: 28, r: 3.4 };
const EMBER_MAGMA = { cx: 47, cz: 16, r: 2.2 };

const FACE_DEFS = [
  { dir: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] },
  { dir: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] },
  { dir: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] },
  { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] },
  { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] },
];

const TILE_INDEX = {
  turfTop: 0, turfSide: 1, loam: 2, granite: 3, cracked: 4, basalt: 5, sand: 6,
  logTop: 7, logSide: 8, leaves: 9, water: 10, magma: 11, planks: 12, keg: 13, apple: 14, brass: 15,
};

const AO_BRIGHTNESS = [0.52, 0.68, 0.84, 1.0];

export class World {
  constructor(atlasTexture, seed = 1337) {
    this.seed = seed;
    this.data = new Uint8Array(SIZE * HEIGHT * SIZE);
    this.group = new THREE.Group();
    this.chunkMeshes = new Map();
    this.treeSites = [];
    this.shrubSites = [];
    this.magmaSpots = [];
    this.waterSpots = [];
    this.islands = [];
    this.bridges = [];

    const mat = (opts) => new THREE.MeshLambertMaterial({ map: atlasTexture, vertexColors: true, ...opts });
    this.materialOpaque = mat({});
    this.materialWater = mat({
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: atlasTexture,
      emissiveIntensity: 0.4,
    });
    this.materialMagma = new THREE.MeshBasicMaterial({ map: atlasTexture, vertexColors: true });

    this.generate();
    this.buildAllChunks();
  }

  index(x, y, z) { return (y * SIZE + z) * SIZE + x; }
  inside(x, y, z) { return x >= 0 && x < SIZE && y >= 0 && y < HEIGHT && z >= 0 && z < SIZE; }
  get(x, y, z) {
    if (x < 0 || x >= SIZE || z < 0 || z >= SIZE || y < 0 || y >= HEIGHT) return BLOCK.AIR;
    return this.data[this.index(x, y, z)];
  }
  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return false;
    this.data[this.index(x, y, z)] = id;
    return true;
  }
  isOpaque(x, y, z) { const id = this.get(x, y, z); return id !== BLOCK.AIR && BLOCKS[id].opaque; }
  isSolid(x, y, z) { const id = this.get(x, y, z); return id !== BLOCK.AIR && BLOCKS[id].solid; }
  isWater(x, y, z) { return this.get(x, y, z) === BLOCK.WATER; }
  isMagma(x, y, z) { return this.get(x, y, z) === BLOCK.MAGMA; }

  /* ------------------------------------------------------------------ */
  /* generation                                                          */
  /* ------------------------------------------------------------------ */

  islandAt(x, z) {
    for (const isl of ISLAND_DEFS) {
      const dx = x - isl.cx;
      const dz = z - isl.cz;
      const dist = Math.hypot(dx, dz);
      const wobble = 1 + fbm(x * 0.15, z * 0.15, isl.seed * 97, 2) * 0.18;
      if (dist <= isl.r * wobble) return { def: isl, dist };
    }
    return null;
  }

  /** Top solid block y for this column (or -1 if void). */
  heightAt(x, z) {
    const info = this.islandAt(x, z);
    if (!info) return -1;
    const isl = info.def;
    const dist = info.dist;
    const edge = dist / isl.r;
    let top = Math.round(isl.top + (fbm(x * 0.06, z * 0.06, isl.seed * 13, 2) - 0.5) * 1.8);
    if (edge > 0.65) top -= Math.round((edge - 0.65) * 6);
    top = clamp(top, 6, HEIGHT - 8);
    return top;
  }

  surfaceY(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    if (ix < 0 || ix >= SIZE || iz < 0 || iz >= SIZE) return -Infinity;
    const h = this.heightAt(ix, iz);
    if (h < 0) return -Infinity;
    return h + 1;
  }

  generate() {
    const s = this.seed;
    const rng = makeRng(s ^ 0x9e3779b9);

    // islands
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const info = this.islandAt(x, z);
        if (!info) continue;
        const isl = info.def;
        const dist = info.dist;
        const edge = dist / isl.r;
        const top = this.heightAt(x, z);
        const depth = Math.max(2, Math.round(isl.depth * (1 - edge * 0.72)));
        const bottom = top - depth + 1;
        for (let y = bottom; y <= top; y++) {
          let id = BLOCK.GRANITE;
          if (y === bottom) id = BLOCK.BASALT;
          else if (y >= top - 2) id = BLOCK.LOAM;
          else if (fbm(x * 0.19, z * 0.19, s + isl.seed * 41, 2) > 0.63) id = BLOCK.CRACKED;
          if (y === top) id = BLOCK.TURF;
          this.set(x, y, z, id);
        }
        this.islands.push ? null : null;
      }
    }
    this.islands = ISLAND_DEFS.map((d) => ({ ...d }));

    // pond on main island (carved depression + water)
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const d = Math.hypot(x - POND.x, z - POND.z);
        if (d > POND.r + 3) continue;
        const top = this.heightAt(x, z);
        if (top < 0) continue;
        // lower the bowl
        const bowlTop = Math.round(top - smoothstep(POND.r + 3, POND.r - 2, d) * 5);
        for (let y = bowlTop + 1; y < top; y++) {
          if (this.get(x, y, z) !== BLOCK.AIR) this.set(x, y, z, BLOCK.AIR);
        }
        for (let y = bowlTop + 1; y <= WATER_LEVEL; y++) {
          if (this.get(x, y, z) === BLOCK.AIR) this.set(x, y, z, BLOCK.WATER);
        }
        if (d < POND.r + 1.5) {
          const gy = this.heightAt(x, z);
          if (gy >= 0) this.set(x, gy, z, d < POND.r - 1 ? BLOCK.SAND : BLOCK.TURF);
        }
      }
    }

    // magma pool on main island
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const d = Math.hypot(x - LAVA.x, z - LAVA.z);
        if (d > LAVA.r + 3) continue;
        const top = this.heightAt(x, z);
        if (top < 0) continue;
        for (let y = top + 1; y <= MAGMA_LEVEL; y++) {
          if (this.get(x, y, z) === BLOCK.AIR) this.set(x, y, z, BLOCK.MAGMA);
        }
        if (d < LAVA.r + 1) {
          const gy = this.heightAt(x, z);
          if (gy >= 0) this.set(x, gy, z, BLOCK.BASALT);
        }
      }
    }

    // ember island magma vent (puzzle target)
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const d = Math.hypot(x - EMBER_MAGMA.cx, z - EMBER_MAGMA.cz);
        if (d > EMBER_MAGMA.r + 2) continue;
        const top = this.heightAt(x, z);
        if (top < 0) continue;
        for (let y = top + 1; y <= MAGMA_LEVEL + 2; y++) {
          if (this.get(x, y, z) === BLOCK.AIR) this.set(x, y, z, BLOCK.MAGMA);
        }
        if (d < EMBER_MAGMA.r) {
          const gy = this.heightAt(x, z);
          if (gy >= 0) this.set(x, gy, z, BLOCK.BASALT);
        }
      }
    }

    // stranded magma vent near pond
    const ventX = 38;
    const ventZ = 26;
    const ventH = this.heightAt(ventX, ventZ);
    if (ventH >= 0) {
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]] ) {
        this.set(ventX + dx, ventH, ventZ + dz, BLOCK.MAGMA);
      }
    }

    // bridges of stepping stones between main and ember
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const x = Math.round(39 + t * 4);
      const z = Math.round(24 - t * 4);
      const h = this.heightAt(x, z);
      if (h < 0) {
        const by = 22;
        for (let y = 19; y <= 22; y++) this.set(x, y, z, y === 22 ? BLOCK.TURF : BLOCK.GRANITE);
      }
    }

    // remember living spots
    for (let z = 2; z < SIZE - 2; z++) {
      for (let x = 2; x < SIZE - 2; x++) {
        const h = this.heightAt(x, z);
        if (h < 0) continue;
        const top = this.get(x, h, z);
        if (top === BLOCK.MAGMA) this.magmaSpots.push({ x, y: h, z });
        if (top === BLOCK.WATER || this.get(x, h + 1, z) === BLOCK.WATER) {
          if (rng() < 0.12) this.waterSpots.push({ x, y: WATER_LEVEL, z });
        }
      }
    }

    // shrubs
    for (let i = 0; i < 70; i++) {
      const x = 3 + Math.floor(rng() * (SIZE - 6));
      const z = 3 + Math.floor(rng() * (SIZE - 6));
      const h = this.heightAt(x, z);
      if (h < 0) continue;
      if (this.get(x, h, z) !== BLOCK.TURF) continue;
      this.set(x, h + 1, z, BLOCK.LEAVES);
      if (rng() > 0.55) this.set(x + 1, h + 1, z, BLOCK.LEAVES);
      if (rng() > 0.75) this.set(x, h + 2, z, BLOCK.LEAVES);
      this.shrubSites.push({ x, y: h + 1, z });
    }

    // tree sites
    const placed = [];
    let attempts = 0;
    while (placed.length < 14 && attempts < 1200) {
      attempts++;
      const x = 4 + Math.floor(rng() * (SIZE - 8));
      const z = 4 + Math.floor(rng() * (SIZE - 8));
      const h = this.heightAt(x, z);
      if (h < 0) continue;
      const top = this.get(x, h, z);
      if (top !== BLOCK.TURF) continue;
      if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 3) continue;
      if (Math.hypot(x - LAVA.x, z - LAVA.z) < LAVA.r + 3) continue;
      if (Math.hypot(x - EMBER_MAGMA.cx, z - EMBER_MAGMA.cz) < EMBER_MAGMA.r + 3) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 6)) continue;
      const site = {
        x, z, y: h + 1,
        trunk: 3 + Math.floor(rng() * 3),
        canopy: 2 + Math.floor(rng() * 2),
        seed: Math.floor(rng() * 1e6),
      };
      this.set(x, h + 1, z, BLOCK.AIR);
      placed.push(site);
      this.treeSites.push(site);
    }

    // spawn on main island, open turf
    this.spawn = this.findSpawn();
  }

  findSpawn() {
    let best = { x: ISLAND_DEFS[0].cx, y: 30, z: ISLAND_DEFS[0].cz };
    let bestScore = -Infinity;
    const main = ISLAND_DEFS[0];
    for (let z = main.cx - 8; z <= main.cx + 8; z += 1) {
      for (let x = main.cz - 8; x <= main.cz + 8; x += 1) {
        if (x < 0 || x >= SIZE || z < 0 || z >= SIZE) continue;
        const h = this.heightAt(x, z);
        if (h < 0) continue;
        const top = this.get(x, h, z);
        if (top !== BLOCK.TURF) continue;
        let open = 0;
        for (let dz = -2; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (this.get(x + dx, h, z + dz) === BLOCK.TURF) open++;
          }
        }
        const dPond = Math.hypot(x - POND.x, z - POND.z);
        const score = open * 2 - Math.abs(dPond - 7);
        if (score > bestScore) {
          bestScore = score;
          best = { x: x + 0.5, y: h + 1, z: z + 0.5 };
        }
      }
    }
    return best;
  }

  /* ------------------------------------------------------------------ */
  /* meshing                                                             */
  /* ------------------------------------------------------------------ */

  aoBrightness(x, y, z, faceIndex, cornerIndex) {
    const f = FACE_DEFS[faceIndex];
    const n = f.dir;
    const c = f.corners[cornerIndex];
    const axes = n[0] !== 0 ? [1, 2] : n[1] !== 0 ? [0, 2] : [0, 1];
    const ax = axes[0];
    const az = axes[1];
    const sA = c[ax] * 2 - 1;
    const sB = c[az] * 2 - 1;

    const side1 = this.isOpaque(x + n[0] + (ax === 0 ? sA : 0), y + n[1] + (ax === 1 ? sA : 0), z + n[2] + (ax === 2 ? sA : 0)) ? 1 : 0;
    const side2 = this.isOpaque(x + n[0] + (az === 0 ? sB : 0), y + n[1] + (az === 1 ? sB : 0), z + n[2] + (az === 2 ? sB : 0)) ? 1 : 0;
    const corner = this.isOpaque(
      x + n[0] + (ax === 0 ? sA : 0) + (az === 0 ? sB : 0),
      y + n[1] + (ax === 1 ? sA : 0) + (az === 1 ? sB : 0),
      z + n[2] + (ax === 2 ? sA : 0) + (az === 2 ? sB : 0),
    ) ? 1 : 0;

    const level = side1 && side2 ? 0 : 3 - (side1 + side2 + corner);
    const faceTint = faceIndex === 2 ? 1 : faceIndex === 3 ? 0.78 : 0.92;
    return AO_BRIGHTNESS[level] * faceTint;
  }

  buildChunkGeometry(cx, cz) {
    const buckets = {
      opaque: { pos: [], norm: [], uv: [], col: [], idx: [] },
      water: { pos: [], norm: [], uv: [], col: [], idx: [] },
      magma: { pos: [], norm: [], uv: [], col: [], idx: [] },
    };

    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;

    for (let y = 0; y < HEIGHT; y++) {
      for (let z = z0; z < z0 + CHUNK; z++) {
        for (let x = x0; x < x0 + CHUNK; x++) {
          const id = this.get(x, y, z);
          if (id === BLOCK.AIR) continue;
          const def = BLOCKS[id];
          if (!def.channel) continue;
          const bucket = buckets[def.channel];

          for (let f = 0; f < 6; f++) {
            const n = FACE_DEFS[f].dir;
            const nb = this.get(x + n[0], y + n[1], z + n[2]);
            if (nb !== BLOCK.AIR) {
              const ndef = BLOCKS[nb];
              if (ndef.opaque) continue;
              if (nb === id) continue;
            }

            const rect = tileRect(TILE_INDEX[def.tiles[f]]);
            const base = bucket.pos.length / 3;
            const corners = FACE_DEFS[f].corners;

            for (let i = 0; i < 4; i++) {
              const c = corners[i];
              bucket.pos.push(x + c[0], y + c[1], z + c[2]);
              bucket.norm.push(n[0], n[1], n[2]);
              const uv = FACE_DEFS[f].uvs[i];
              bucket.uv.push(rect.u0 + (rect.u1 - rect.u0) * uv[0], rect.v0 + (rect.v1 - rect.v0) * uv[1]);
              let b;
              if (def.channel === 'opaque') b = this.aoBrightness(x, y, z, f, i);
              else b = f === 2 ? 1 : f === 3 ? 0.8 : 0.92;
              bucket.col.push(b, b, b);
            }
            bucket.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }

    const make = (b) => {
      if (b.idx.length === 0) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      g.setIndex(b.idx);
      g.computeBoundingSphere();
      return g;
    };

    return { opaque: make(buckets.opaque), water: make(buckets.water), magma: make(buckets.magma) };
  }

  buildChunk(cx, cz) {
    const key = `${cx},${cz}`;
    const existing = this.chunkMeshes.get(key);
    if (existing) {
      for (const mesh of Object.values(existing)) {
        if (!mesh) continue;
        mesh.geometry.dispose();
        this.group.remove(mesh);
      }
    }

    const geos = this.buildChunkGeometry(cx, cz);
    const meshes = {};
    const materials = { opaque: this.materialOpaque, water: this.materialWater, magma: this.materialMagma };
    for (const channel of ['opaque', 'water', 'magma']) {
      const g = geos[channel];
      if (!g) continue;
      const mesh = new THREE.Mesh(g, materials[channel]);
      mesh.castShadow = channel === 'opaque';
      mesh.receiveShadow = channel === 'opaque';
      mesh.renderOrder = channel === 'water' ? 2 : 0;
      mesh.frustumCulled = true;
      meshes[channel] = mesh;
      this.group.add(mesh);
    }
    this.chunkMeshes.set(key, meshes);
  }

  buildAllChunks() {
    const n = SIZE / CHUNK;
    for (let cz = 0; cz < n; cz++) {
      for (let cx = 0; cx < n; cx++) this.buildChunk(cx, cz);
    }
  }

  edit(x, y, z, id) {
    if (!this.set(x, y, z, id)) return false;
    const chunks = new Set();
    const own = [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];
    chunks.add(own.join(','));
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nx >= SIZE || nz < 0 || nz >= SIZE) continue;
      chunks.add(`${Math.floor(nx / CHUNK)},${Math.floor(nz / CHUNK)}`);
    }
    for (const key of chunks) {
      const [cx, cz] = key.split(',').map(Number);
      this.buildChunk(cx, cz);
    }
    return true;
  }

  raycast(origin, direction, maxDist = 6.5) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);

    const tDeltaX = stepX !== 0 ? Math.abs(1 / direction.x) : Infinity;
    const tDeltaY = stepY !== 0 ? Math.abs(1 / direction.y) : Infinity;
    const tDeltaZ = stepZ !== 0 ? Math.abs(1 / direction.z) : Infinity;

    const nextBoundary = (o, i, step) => (step > 0 ? i + 1 - o : o - i);
    let tMaxX = stepX !== 0 ? nextBoundary(origin.x, x, stepX) * tDeltaX : Infinity;
    let tMaxY = stepY !== 0 ? nextBoundary(origin.y, y, stepY) * tDeltaY : Infinity;
    let tMaxZ = stepZ !== 0 ? nextBoundary(origin.z, z, stepZ) * tDeltaZ : Infinity;

    let normal = [0, 0, 0];
    let t = 0;

    while (t <= maxDist) {
      const id = this.get(x, y, z);
      if (id !== BLOCK.AIR && BLOCKS[id].solid) {
        return { x, y, z, id, t, normal };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; t = tMaxX; tMaxX += tDeltaX; normal = [-stepX, 0, 0];
      } else if (tMaxY < tMaxZ) {
        y += stepY; t = tMaxY; tMaxY += tDeltaY; normal = [0, -stepY, 0];
      } else {
        z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; normal = [0, 0, -stepZ];
      }
    }
    return null;
  }

  dispose() {
    for (const meshes of this.chunkMeshes.values()) {
      for (const mesh of Object.values(meshes)) {
        if (!mesh) continue;
        mesh.geometry.dispose();
        this.group.remove(mesh);
      }
    }
    this.chunkMeshes.clear();
  }
}
