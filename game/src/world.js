// The voxel grove: a 64 x 48 x 64 field of blocks, generated from noise, meshed
// in 16 x 16 chunks with baked corner shadows, and queried by the player, the
// creatures and the camera.
import * as THREE from '../vendor/three.module.js';
import { BLOCK, BLOCKS, tileRect } from './blocks.js';
import { fbm, makeRng, clamp, smoothstep } from './noise.js';

export const SIZE = 64;
export const HEIGHT = 48;
export const CHUNK = 16;
export const WATER_LEVEL = 14;
export const MAGMA_LEVEL = 12;

const POND = { x: 26, z: 34, r: 9.5 };
const LAVA = { x: 46, z: 29, r: 5.6 };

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

    const mat = (opts) => new THREE.MeshLambertMaterial({ map: atlasTexture, vertexColors: true, ...opts });
    this.materialOpaque = mat({});
    this.materialWater = mat({ transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide });
    this.materialMagma = new THREE.MeshBasicMaterial({ map: atlasTexture, vertexColors: true });

    this.generate();
    this.buildAllChunks();
  }

  index(x, y, z) {
    return (y * SIZE + z) * SIZE + x;
  }

  inside(x, y, z) {
    return x >= 0 && x < SIZE && y >= 0 && y < HEIGHT && z >= 0 && z < SIZE;
  }

  get(x, y, z) {
    if (x < 0 || x >= SIZE || z < 0 || z >= SIZE || y < 0 || y >= HEIGHT) return BLOCK.AIR;
    return this.data[this.index(x, y, z)];
  }

  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return false;
    this.data[this.index(x, y, z)] = id;
    return true;
  }

  isOpaque(x, y, z) {
    const id = this.get(x, y, z);
    return id !== BLOCK.AIR && BLOCKS[id].opaque;
  }

  isSolid(x, y, z) {
    const id = this.get(x, y, z);
    return id !== BLOCK.AIR && BLOCKS[id].solid;
  }

  isWater(x, y, z) { return this.get(x, y, z) === BLOCK.WATER; }
  isMagma(x, y, z) { return this.get(x, y, z) === BLOCK.MAGMA; }

  /* ------------------------------------------------------------------ */
  /* generation                                                          */
  /* ------------------------------------------------------------------ */

  /** Raw noise height, before the anti-pit pass below. */
  rawHeightAt(x, z) {
    const s = this.seed;
    let h = 17 + fbm(x * 0.032, z * 0.032, s, 4) * 13;
    h += (fbm(x * 0.075, z * 0.075, s + 91, 3) - 0.5) * 2.2;

    const dp = Math.hypot(x - POND.x, z - POND.z);
    h -= smoothstep(POND.r + 4, POND.r - 4, dp) * 7.5;

    const dl = Math.hypot(x - LAVA.x, z - LAVA.z);
    h -= smoothstep(LAVA.r + 3, LAVA.r - 2.5, dl) * 6.5;

    return clamp(Math.round(h), 4, HEIGHT - 12);
  }

  /**
   * Terrain height with single-column spikes and sinkholes removed: a lone
   * column may never stand above its highest neighbour or sink below its
   * lowest one. Rounding high-frequency noise used to leave scattered 1x1 pits
   * that read as a checkerboard of holes punched in the turf; clamped this way
   * the meadow stays solid, continuous and walkable, with only real slopes.
   */
  heightAt(x, z) {
    const h = this.rawHeightAt(x, z);
    const n1 = this.rawHeightAt(x + 1, z);
    const n2 = this.rawHeightAt(x - 1, z);
    const n3 = this.rawHeightAt(x, z + 1);
    const n4 = this.rawHeightAt(x, z - 1);
    return clamp(h, Math.min(n1, n2, n3, n4), Math.max(n1, n2, n3, n4));
  }

  generate() {
    const s = this.seed;
    const rng = makeRng(s ^ 0x9e3779b9);

    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const h = this.heightAt(x, z);
        const shore = h <= WATER_LEVEL + 1;
        for (let y = 0; y <= h; y++) {
          let id = BLOCK.GRANITE;
          if (y <= 1) id = BLOCK.BASALT;
          else if (y > h - 3) id = BLOCK.LOAM;
          else if (fbm(x * 0.19, z * 0.19, s + 41, 2) > 0.63) id = BLOCK.CRACKED;
          if (y === h) id = shore ? BLOCK.SAND : BLOCK.TURF;
          this.set(x, y, z, id);
        }
      }
    }

    // pond
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const d = Math.hypot(x - POND.x, z - POND.z);
        if (d > POND.r + 3) continue;
        const h = this.heightAt(x, z);
        for (let y = h + 1; y <= WATER_LEVEL; y++) {
          if (this.get(x, y, z) === BLOCK.AIR) this.set(x, y, z, BLOCK.WATER);
        }
        if (d < POND.r + 1.5 && h <= WATER_LEVEL + 1) this.set(x, h, z, BLOCK.SAND);
      }
    }

    // magma pool
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const d = Math.hypot(x - LAVA.x, z - LAVA.z);
        if (d > LAVA.r + 3) continue;
        const h = this.heightAt(x, z);
        for (let y = h + 1; y <= MAGMA_LEVEL; y++) {
          if (this.get(x, y, z) === BLOCK.AIR) this.set(x, y, z, BLOCK.MAGMA);
        }
        if (d < LAVA.r + 1 && h <= MAGMA_LEVEL + 1) this.set(x, h, z, BLOCK.BASALT);
      }
    }

    // a small stranded magma vent on the pond's far shore, so water and magma
    // start the round already within each other's reach
    const ventX = 38;
    const ventZ = 26;
    const ventH = this.heightAt(ventX, ventZ);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dz) > 1) continue;
        this.set(ventX + dx, ventH, ventZ + dz, BLOCK.MAGMA);
      }
    }

    // remember where the living things begin
    for (let z = 2; z < SIZE - 2; z++) {
      for (let x = 2; x < SIZE - 2; x++) {
        const h = this.heightAt(x, z);
        const top = this.get(x, h, z);
        if (top === BLOCK.MAGMA) this.magmaSpots.push({ x, y: h, z });
        if (top === BLOCK.WATER || this.get(x, h + 1, z) === BLOCK.WATER) {
          if (rng() < 0.12) this.waterSpots.push({ x, y: WATER_LEVEL, z });
        }
      }
    }

    // shrubs: little leaf tufts that make the grass read as a meadow
    for (let i = 0; i < 90; i++) {
      const x = 3 + Math.floor(rng() * (SIZE - 6));
      const z = 3 + Math.floor(rng() * (SIZE - 6));
      const h = this.heightAt(x, z);
      if (this.get(x, h, z) !== BLOCK.TURF) continue;
      this.set(x, h + 1, z, BLOCK.LEAVES);
      if (rng() > 0.55) this.set(x + 1, h + 1, z, BLOCK.LEAVES);
      if (rng() > 0.75) this.set(x, h + 2, z, BLOCK.LEAVES);
      this.shrubSites.push({ x, y: h + 1, z });
    }

    // tree sites: spread out, on dry turf, away from the pools
    const placed = [];
    let attempts = 0;
    while (placed.length < 16 && attempts < 800) {
      attempts++;
      const x = 5 + Math.floor(rng() * (SIZE - 10));
      const z = 5 + Math.floor(rng() * (SIZE - 10));
      const h = this.heightAt(x, z);
      const top = this.get(x, h, z);
      if (top !== BLOCK.TURF) continue;
      if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 4) continue;
      if (Math.hypot(x - LAVA.x, z - LAVA.z) < LAVA.r + 4) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue;
      const site = {
        x, z, y: h + 1,
        trunk: 3 + Math.floor(rng() * 3),
        canopy: 2 + Math.floor(rng() * 2),
        seed: Math.floor(rng() * 1e6),
      };
      // clear shrub clutter at the foot of the tree
      this.set(x, h + 1, z, BLOCK.AIR);
      placed.push(site);
      this.treeSites.push(site);
    }

    this.spawn = this.findSpawn();
  }

  findSpawn() {
    let best = { x: SIZE / 2, y: 30, z: SIZE / 2 };
    let bestScore = -Infinity;
    for (let z = 8; z < SIZE - 8; z += 2) {
      for (let x = 8; x < SIZE - 8; x += 2) {
        const h = this.heightAt(x, z);
        const top = this.get(x, h, z);
        if (top !== BLOCK.TURF) continue;
        // a dry, open patch with the pond and the vent both in view
        let open = 0;
        for (let dz = -2; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (this.get(x + dx, h, z + dz) === BLOCK.TURF) open++;
          }
        }
        const dPond = Math.hypot(x - POND.x, z - POND.z);
        const dVent = Math.hypot(x - 38, z - 26);
        const score = open * 2 - Math.abs(dPond - 9) - Math.abs(dVent - 12);
        if (score > bestScore) {
          bestScore = score;
          best = { x: x + 0.5, y: h + 1, z: z + 0.5 };
        }
      }
    }
    return best;
  }

  /** Highest non-air block at this column, as a walkable height. */
  surfaceY(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    if (ix < 0 || ix >= SIZE || iz < 0 || iz >= SIZE) return -Infinity;
    for (let y = HEIGHT - 1; y >= 0; y--) {
      if (this.get(ix, y, iz) !== BLOCK.AIR) return y + 1;
    }
    return 0;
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

  /** Edits a block and re-meshes only the chunks that touch it. */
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

  /* ------------------------------------------------------------------ */
  /* picking                                                             */
  /* ------------------------------------------------------------------ */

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
