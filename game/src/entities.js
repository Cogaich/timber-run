// The living things of the grove. A LivingTree is a cedar that tears itself out
// of the ground and runs when the axe comes out, then charges the woodsman who
// chops it. A StoneCreature is a granite block that scuttles away from the pick.
// Both walk on the world's surface, so they climb the same hills the player does.
import * as THREE from '../vendor/three.module.js';
import { alertSprite } from './textures.js';
import { clamp } from './noise.js';
import { SIZE } from './world.js';

const TRUNK_GEO = new THREE.BoxGeometry(0.72, 2.0, 0.72);
const CANOPY_GEO = new THREE.BoxGeometry(1.9, 1.35, 1.9);
const CROWN_GEO = new THREE.BoxGeometry(1.1, 0.7, 1.1);
const LEG_GEO = new THREE.BoxGeometry(0.22, 0.62, 0.22);
const EYE_GEO = new THREE.BoxGeometry(0.17, 0.17, 0.06);
const PUPIL_GEO = new THREE.BoxGeometry(0.08, 0.08, 0.04);
const STONE_GEO = new THREE.BoxGeometry(0.92, 0.92, 0.92);
const STONE_TOP_GEO = new THREE.BoxGeometry(0.62, 0.3, 0.62);
const STONE_LEG_GEO = new THREE.BoxGeometry(0.18, 0.34, 0.18);

const materialCache = new Map();
const spriteCache = new Map();

function tileMaterial(tiles, name) {
  const key = `tile:${name}`;
  let mat = materialCache.get(key);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({ map: tiles[name] });
    materialCache.set(key, mat);
  }
  return mat;
}

function flatMaterial(color) {
  const key = `flat:${color}`;
  let mat = materialCache.get(key);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color });
    materialCache.set(key, mat);
  }
  return mat;
}

function alertMaterial(kind) {
  let mat = spriteCache.get(kind);
  if (!mat) {
    const tex = new THREE.CanvasTexture(alertSprite(kind));
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    spriteCache.set(kind, mat);
  }
  return mat;
}

/** How far a tree's crown sits above its feet. */
const TREE_CENTER = 1.55;
const STONE_CENTER = 0.55;

function turnToward(current, target, dt, rate = 8) {
  let diff = ((target - current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return current + diff * Math.min(1, dt * rate);
}

export class LivingTree {
  constructor(scene, tiles, x, z) {
    this.scene = scene;
    this.kind = 'tree';
    this.alive = true;
    this.hp = 100;
    this.radius = 0.95;
    this.centerY = TREE_CENTER;
    this.state = 'rooted';
    this.t = Math.random() * 9;
    this.walkPhase = Math.random() * 6;
    this.chargeLeft = 0;
    this.alert = 0;
    this.centerVec = new THREE.Vector3();

    const group = new THREE.Group();
    const body = new THREE.Group();
    body.position.y = 0.62;
    group.add(body);

    this.legs = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.23, 0.62, 0);
      const leg = new THREE.Mesh(LEG_GEO, tileMaterial(tiles, 'logSide'));
      leg.position.y = -0.3;
      pivot.add(leg);
      group.add(pivot);
      this.legs.push(pivot);
    }

    const trunk = new THREE.Mesh(TRUNK_GEO, tileMaterial(tiles, 'logSide'));
    trunk.position.y = 1.0;
    body.add(trunk);

    const canopy = new THREE.Mesh(CANOPY_GEO, tileMaterial(tiles, 'leaves'));
    canopy.position.y = 2.3;
    canopy.rotation.y = 0.12;
    body.add(canopy);

    const crown = new THREE.Mesh(CROWN_GEO, tileMaterial(tiles, 'leaves'));
    crown.position.y = 3.05;
    body.add(crown);

    const color = typeof x === 'number' ? ((Math.floor(x * 13 + z * 7) % 2) === 0 ? 0 : 1) : 0;
    for (const side of [-1, 1]) {
      const white = new THREE.Mesh(EYE_GEO, flatMaterial(0xffffff));
      white.position.set(side * 0.18, 1.48 + color * 0.06, 0.37);
      body.add(white);
      const pupil = new THREE.Mesh(PUPIL_GEO, flatMaterial(0x1a1208));
      pupil.position.set(side * 0.16, 1.47 + color * 0.06, 0.405);
      body.add(pupil);
    }

    this.sprite = new THREE.Sprite(alertMaterial('bang'));
    this.sprite.position.set(0, 3.55, 0);
    this.sprite.scale.set(0.55, 0.55, 1);
    this.sprite.visible = false;
    group.add(this.sprite);

    this.body = body;
    this.group = group;
    group.position.set(x, 0, z);
    group.rotation.y = Math.random() * Math.PI * 2;
    group.traverse((o) => { o.castShadow = false; });
    scene.add(group);
  }

  place(world) {
    const y = world.surfaceY(this.group.position.x, this.group.position.z);
    this.group.position.y = Number.isFinite(y) ? y : 20;
  }

  center() {
    this.centerVec.set(this.group.position.x, this.group.position.y + TREE_CENTER, this.group.position.z);
    return this.centerVec;
  }

  showAlert(kind) {
    this.sprite.material = alertMaterial(kind);
    this.sprite.visible = true;
    this.alert = 2.2;
  }

  enrage() {
    if (!this.alive) return;
    this.state = 'charge';
    this.chargeLeft = 3.2 + Math.random() * 1.4;
    this.showAlert('angry');
  }

  /** Returns true when the hit kills it. */
  hit(damage) {
    if (!this.alive) return false;
    this.hp -= damage;
    if (this.hp <= 0) {
      this.alive = false;
      this.group.visible = false;
      this.scene.remove(this.group);
      return true;
    }
    this.enrage();
    return false;
  }

  update(dt, ctx) {
    if (!this.alive) return;
    this.t += dt;
    const world = ctx.world;
    const p = this.group.position;

    if (this.alert > 0) {
      this.alert -= dt;
      if (this.alert <= 0) this.sprite.visible = false;
      this.sprite.position.y = 3.55 + Math.sin(this.t * 4) * 0.08;
    }

    const dx = p.x - ctx.player.x;
    const dz = p.z - ctx.player.z;
    const dist = Math.max(0.001, Math.hypot(dx, dz));

    if (this.state === 'rooted' && ctx.armedAxe && dist < 11) this.state = 'flee';
    else if (this.state === 'flee' && dist > 19) this.state = 'rooted';

    let speed = 0;
    let dirX = 0;
    let dirZ = 0;

    if (this.state === 'flee') {
      speed = 3.1;
      dirX = dx / dist;
      dirZ = dz / dist;
    } else if (this.state === 'charge') {
      this.chargeLeft -= dt;
      speed = 4.8;
      dirX = -dx / dist;
      dirZ = -dz / dist;
      if (this.chargeLeft <= 0) {
        this.state = 'flee';
        this.showAlert('sweat');
      }
    }

    if (speed > 0) {
      p.x += dirX * speed * dt;
      p.z += dirZ * speed * dt;
      p.x = clamp(p.x, 2, SIZE - 2);
      p.z = clamp(p.z, 2, SIZE - 2);
      this.walkPhase += dt * speed * 2.6;
      const gy = world.surfaceY(p.x, p.z);
      if (Number.isFinite(gy)) p.y += (gy - p.y) * Math.min(1, dt * 12);
      this.group.rotation.y = turnToward(this.group.rotation.y, Math.atan2(dirX, dirZ), dt);
    } else {
      const gy = world.surfaceY(p.x, p.z);
      if (Number.isFinite(gy)) p.y += (gy - p.y) * Math.min(1, dt * 8);
      this.body.rotation.z = Math.sin(this.t * 1.3) * 0.025;
    }

    const stride = speed > 0 ? Math.sin(this.walkPhase) * 0.62 : 0;
    this.legs[0].rotation.x = stride;
    this.legs[1].rotation.x = -stride;
    this.body.position.y = 0.62 + (speed > 0 ? Math.abs(Math.sin(this.walkPhase)) * 0.1 : 0);
    if (speed > 0) this.body.rotation.z = Math.sin(this.walkPhase) * 0.05;
  }
}

export class StoneCreature {
  constructor(scene, tiles, x, z) {
    this.scene = scene;
    this.kind = 'stone';
    this.alive = true;
    this.hp = 100;
    this.radius = 0.72;
    this.centerY = STONE_CENTER;
    this.state = 'idle';
    this.t = Math.random() * 8;
    this.walkPhase = Math.random() * 6;
    this.alert = 0;
    this.centerVec = new THREE.Vector3();

    const group = new THREE.Group();
    const body = new THREE.Group();
    body.position.y = 0.34;
    group.add(body);

    this.legs = [];
    for (const side of [-1, 1]) {
      for (const front of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.3, 0.34, front * 0.3);
        const leg = new THREE.Mesh(STONE_LEG_GEO, tileMaterial(tiles, 'granite'));
        leg.position.y = -0.16;
        pivot.add(leg);
        group.add(pivot);
        this.legs.push(pivot);
      }
    }

    const shell = new THREE.Mesh(STONE_GEO, tileMaterial(tiles, 'granite'));
    body.add(shell);
    const cap = new THREE.Mesh(STONE_TOP_GEO, tileMaterial(tiles, 'cracked'));
    cap.position.y = 0.58;
    body.add(cap);

    for (const side of [-1, 1]) {
      const white = new THREE.Mesh(EYE_GEO, flatMaterial(0xffffff));
      white.position.set(side * 0.19, 0.12, 0.48);
      body.add(white);
      const pupil = new THREE.Mesh(PUPIL_GEO, flatMaterial(0x101418));
      pupil.position.set(side * 0.18, 0.11, 0.505);
      body.add(pupil);
    }

    this.sprite = new THREE.Sprite(alertMaterial('sweat'));
    this.sprite.position.set(0, 1.3, 0);
    this.sprite.scale.set(0.45, 0.45, 1);
    this.sprite.visible = false;
    group.add(this.sprite);

    this.body = body;
    this.group = group;
    group.position.set(x, 0, z);
    group.rotation.y = Math.random() * Math.PI * 2;
    group.traverse((o) => { o.castShadow = false; });
    scene.add(group);
  }

  place(world) {
    const y = world.surfaceY(this.group.position.x, this.group.position.z);
    this.group.position.y = Number.isFinite(y) ? y : 20;
  }

  center() {
    this.centerVec.set(this.group.position.x, this.group.position.y + STONE_CENTER, this.group.position.z);
    return this.centerVec;
  }

  /** Returns true when the hit kills it. */
  hit(damage) {
    if (!this.alive) return false;
    this.hp -= damage;
    this.state = 'flee';
    this.sprite.visible = true;
    this.alert = 2.4;
    if (this.hp <= 0) {
      this.alive = false;
      this.group.visible = false;
      this.scene.remove(this.group);
      return true;
    }
    return false;
  }

  update(dt, ctx) {
    if (!this.alive) return;
    this.t += dt;
    const world = ctx.world;
    const p = this.group.position;

    if (this.alert > 0) {
      this.alert -= dt;
      if (this.alert <= 0) this.sprite.visible = false;
      this.sprite.position.y = 1.3 + Math.sin(this.t * 5) * 0.07;
    }

    const dx = p.x - ctx.player.x;
    const dz = p.z - ctx.player.z;
    const dist = Math.max(0.001, Math.hypot(dx, dz));

    if (this.state === 'idle' && ctx.armedPick && dist < 8) {
      this.state = 'flee';
      this.sprite.visible = true;
      this.alert = 2.4;
    } else if (this.state === 'flee' && dist > 15) {
      this.state = 'idle';
    }

    let speed = 0;
    if (this.state === 'flee') {
      speed = 3.6;
      p.x += (dx / dist) * speed * dt;
      p.z += (dz / dist) * speed * dt;
      p.x = clamp(p.x, 2, SIZE - 2);
      p.z = clamp(p.z, 2, SIZE - 2);
      this.walkPhase += dt * speed * 3.4;
      this.group.rotation.y = turnToward(this.group.rotation.y, Math.atan2(dx, dz), dt, 10);
      const gy = world.surfaceY(p.x, p.z);
      if (Number.isFinite(gy)) p.y += (gy - p.y) * Math.min(1, dt * 14);
    } else {
      const gy = world.surfaceY(p.x, p.z);
      if (Number.isFinite(gy)) p.y += (gy - p.y) * Math.min(1, dt * 8);
      this.body.rotation.y = Math.sin(this.t * 0.9) * 0.05;
    }

    const stride = speed > 0 ? Math.sin(this.walkPhase) * 0.5 : 0;
    for (let i = 0; i < this.legs.length; i++) {
      this.legs[i].rotation.x = i % 2 === 0 ? stride : -stride;
    }
    this.body.position.y = 0.34 + (speed > 0 ? Math.abs(Math.sin(this.walkPhase)) * 0.07 : 0);
  }
}
