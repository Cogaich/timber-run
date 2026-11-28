// The block table: what a block is made of, which tile paints each of its six
// faces, and whether it stops you. Order matters: the atlas is laid out in this
// order, so an index here is a tile there.
import * as THREE from '../vendor/three.module.js';
import { TILE_NAMES, CELL, ATLAS_SIZE } from './textures.js';

export const BLOCK = {
  AIR: 0,
  TURF: 1,
  LOAM: 2,
  GRANITE: 3,
  CRACKED: 4,
  BASALT: 5,
  SAND: 6,
  LOG: 7,
  LEAVES: 8,
  WATER: 9,
  MAGMA: 10,
};

// tiles: [+x, -x, +y, -y, +z, -z]
export const BLOCKS = [
  { id: 0, key: 'air', name: 'Air', solid: false, opaque: false, channel: null },

  { id: 1, key: 'turf', name: 'Turf Block', solid: true, opaque: true, channel: 'opaque',
    tiles: ['turfSide', 'turfSide', 'turfTop', 'loam', 'turfSide', 'turfSide'], hardness: 1 },
  { id: 2, key: 'loam', name: 'Loam', solid: true, opaque: true, channel: 'opaque',
    tiles: ['loam', 'loam', 'loam', 'loam', 'loam', 'loam'], hardness: 1 },
  { id: 3, key: 'granite', name: 'Granite', solid: true, opaque: true, channel: 'opaque',
    tiles: ['granite', 'granite', 'granite', 'granite', 'granite', 'granite'], hardness: 2 },
  { id: 4, key: 'cracked', name: 'Cracked Stone', solid: true, opaque: true, channel: 'opaque',
    tiles: ['cracked', 'cracked', 'cracked', 'cracked', 'cracked', 'cracked'], hardness: 2 },
  { id: 5, key: 'basalt', name: 'Dark Basalt', solid: true, opaque: true, channel: 'opaque',
    tiles: ['basalt', 'basalt', 'basalt', 'basalt', 'basalt', 'basalt'], hardness: 2 },
  { id: 6, key: 'sand', name: 'River Sand', solid: true, opaque: true, channel: 'opaque',
    tiles: ['sand', 'sand', 'sand', 'sand', 'sand', 'sand'], hardness: 1 },
  { id: 7, key: 'log', name: 'Timber Log', solid: true, opaque: true, channel: 'opaque',
    tiles: ['logSide', 'logSide', 'logTop', 'logTop', 'logSide', 'logSide'], hardness: 2 },
  { id: 8, key: 'leaves', name: 'Canopy Leaves', solid: true, opaque: true, channel: 'opaque',
    tiles: ['leaves', 'leaves', 'leaves', 'leaves', 'leaves', 'leaves'], hardness: 1 },
  { id: 9, key: 'water', name: 'Water Block', solid: false, opaque: false, channel: 'water',
    tiles: ['water', 'water', 'water', 'water', 'water', 'water'], hardness: 1, liquid: true },
  { id: 10, key: 'magma', name: 'Magma Block', solid: true, opaque: true, channel: 'magma',
    tiles: ['magma', 'magma', 'magma', 'magma', 'magma', 'magma'], hardness: 2, hot: true },
];

export const isSolidId = (id) => id !== 0 && BLOCKS[id].solid;
export const isOpaqueId = (id) => id !== 0 && BLOCKS[id].opaque;

/** UV rectangle of one tile inside the padded atlas, with the v axis flipped. */
export function tileRect(tileIndex, inset = 0.5) {
  const col = tileIndex % 4;
  const row = Math.floor(tileIndex / 4);
  const pad = 16; // PAD in textures.js
  const x0 = (col * CELL + pad + inset) / ATLAS_SIZE;
  const x1 = (col * CELL + pad + 16 - inset) / ATLAS_SIZE;
  const yTop = 1 - (row * CELL + pad + inset) / ATLAS_SIZE;
  const yBottom = 1 - (row * CELL + pad + 16 - inset) / ATLAS_SIZE;
  return { u0: x0, u1: x1, v0: yBottom, v1: yTop };
}

const TILE_INDEX = {};
TILE_NAMES.forEach((name, i) => { TILE_INDEX[name] = i; });

/** Six unlit-ish materials for a physical block cube (entity bodies, viewmodel). */
export function blockCubeMaterials(tileTextures, tiles, options = {}) {
  const mats = tiles.map((name) =>
    new THREE.MeshLambertMaterial({
      map: tileTextures[name],
      emissiveMap: options.emissive ? tileTextures[name] : null,
      emissive: options.emissive ? new THREE.Color(0xffffff) : new THREE.Color(0x000000),
      emissiveIntensity: options.emissive ? 0.85 : 0,
      transparent: !!options.transparent,
      opacity: options.opacity ?? 1,
    }),
  );
  return mats;
}
