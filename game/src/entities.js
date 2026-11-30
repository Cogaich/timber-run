// The living things of the grove. A LivingTree is a cedar that tears itself out
// of the ground and runs when the axe comes out, then charges the woodsman who
// chops it. A StoneCreature is a granite block that scuttles away from the pick.
// Both walk on the world's surface, so they climb the same hills the player does.
import * as THREE from '../vendor/three.module.js';
import { alertSprite } from './textures.js';
import { clamp } from './noise.js';
import { SIZE } from './world.js';

const TRUNK_GEO = new THREE.BoxGeometry(0.72, 2.0, 0.72);
const CANOPY_GEO = new THREE.BoxGeometry(1.9, 1.2, 1.5);
const CROWN_GEO = new THREE.BoxGeometry(1.1, 0.7, 1.1);
const TREE_EYE_GEO = new THREE.BoxGeometry(0.26, 0.26, 0.06);
const TREE_PUPIL_GEO = new THREE.BoxGeometry(0.12, 0.12, 0.04);
const LEG_GEO = new THREE.BoxGeometry(0.19, 0.44, 0.19);
const SHIN_GEO = new THREE.BoxGeometry(0.21, 0.24, 0.21);
const FOOT_GEO = new THREE.BoxGeometry(0.27, 0.14, 0.34);
const EYE_GEO = new THREE.BoxGeometry(0.17, 0.17, 0.06);
const PUPIL_GEO = new THREE.BoxGeometry(0.08, 0.08, 0.04);
const BROW_GEO = new THREE.BoxGeometry(0.26, 0.11, 0.05);
const ELEMENT_GEO = new THREE.BoxGeometry(1, 1, 1);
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
const TREE_ALERT_Y = 4.75;
const TREE_BODY_Y = 0.64;

function turnToward(current, target, dt, rate = 8) {
  let diff = ((target - current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return current + diff * Math.min(1, dt * rate);
}

function wrapAngle(a) {
  return ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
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
    body.position.y = TREE_BODY_Y;
    group.add(body);

    this.legs = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.27, TREE_BODY_Y, 0);
      pivot.rotation.z = side * 0.11;
      const leg = new THREE.Mesh(LEG_GEO, tileMaterial(tiles, 'logSide'));
      leg.position.y = -0.2;
      pivot.add(leg);
      // a pale wooden shin and foot keep the running legs readable on dark turf
      const shin = new THREE.Mesh(SHIN_GEO, flatMaterial(0xd6ab73));
      shin.position.y = -0.44;
      pivot.add(shin);
      const foot = new THREE.Mesh(FOOT_GEO, flatMaterial(0xefd09a));
      foot.position.set(0, -0.56, 0.055);
      pivot.add(foot);
      group.add(pivot);
      this.legs.push(pivot);
    }

    const trunk = new THREE.Mesh(TRUNK_GEO, tileMaterial(tiles, 'logSide'));
    trunk.position.y = 1.0;
    body.add(trunk);

    // canopy and eyes live in their own pivot so a runner can look back over
    // its shoulder while its trunk leans the other way
    const head = new THREE.Group();
    head.position.y = 1.6;
    body.add(head);
    this.head = head;

    // The canopy sits high and slightly back of the trunk so it never overhangs
    // the face: a leaned sprint used to tuck the eyes under it, where they were
    // invisible from any camera at or above eye level.
    const canopy = new THREE.Mesh(CANOPY_GEO, tileMaterial(tiles, 'leaves'));
    canopy.position.set(0, 1.05, -0.22);
    canopy.rotation.y = 0.12;
    head.add(canopy);

    const crown = new THREE.Mesh(CROWN_GEO, tileMaterial(tiles, 'leaves'));
    crown.position.y = 1.78;
    crown.position.z = -0.16;
    head.add(crown);

    const color = typeof x === 'number' ? ((Math.floor(x * 13 + z * 7) % 2) === 0 ? 0 : 1) : 0;
    this.eyeMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.pupilMaterial = new THREE.MeshBasicMaterial({ color: 0x1a1208 });
    this.brows = [];
    for (const side of [-1, 1]) {
      const white = new THREE.Mesh(TREE_EYE_GEO, this.eyeMaterial);
      white.position.set(side * 0.2, -0.25 + color * 0.06, 0.375);
      head.add(white);
      const pupil = new THREE.Mesh(TREE_PUPIL_GEO, this.pupilMaterial);
      pupil.position.set(side * 0.18, -0.25 + color * 0.06, 0.41);
      head.add(pupil);
      const brow = new THREE.Mesh(BROW_GEO, flatMaterial(0x24100a));
      brow.position.set(side * 0.21, -0.05 + color * 0.06, 0.398);
      brow.rotation.z = side * 0.55;
      brow.visible = false;
      head.add(brow);
      this.brows.push(brow);
    }

    this.enraged = false;
    this.sprite = new THREE.Sprite(alertMaterial('bang'));
    this.sprite.position.set(0, TREE_ALERT_Y, 0);
    this.sprite.scale.set(0.62, 0.62, 1);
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
    this.sprite.position.y = TREE_ALERT_Y;
    this.sprite.visible = true;
    this.alert = 2.2;
  }

  setEnraged(active) {
    this.enraged = active;
    this.eyeMaterial.color.setHex(active ? 0xff2a18 : 0xffffff);
    this.pupilMaterial.color.setHex(active ? 0x3d0500 : 0x1a1208);
    for (const brow of this.brows) brow.visible = active;
  }

  enrage() {
    if (!this.alive) return;
    this.state = 'charge';
    this.chargeLeft = 3.2 + Math.random() * 1.4;
    this.setEnraged(true);
    this.showAlert('angry');
  }

  /** A fixed mid-stride pose for screenshot staging. */
  poseSprint(phase = 1.25, lean = 0.5) {
    this.walkPhase = phase;
    this.body.rotation.x = lean;
    this.body.rotation.z = Math.sin(phase) * 0.06;
    this.body.position.y = TREE_BODY_Y + Math.abs(Math.sin(phase)) * 0.11;
    const stride = Math.sin(phase) * 0.98;
    this.legs[0].rotation.x = stride;
    this.legs[1].rotation.x = -stride;
  }

  /** Turn the canopy and eyes back toward a point without moving the trunk. */
  glanceAt(x, z) {
    const diff = wrapAngle(Math.atan2(x - this.group.position.x, z - this.group.position.z) - this.group.rotation.y);
    this.head.rotation.y = clamp(diff, -1.05, 1.05);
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
      this.sprite.position.y = TREE_ALERT_Y + Math.sin(this.t * 4) * 0.09;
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
      const nx = clamp(p.x + dirX * speed * dt, 2, SIZE - 2);
      const nz = clamp(p.z + dirZ * speed * dt, 2, SIZE - 2);
      const gy = world.surfaceY(nx, nz);
      if (Number.isFinite(gy)) {
        p.x = nx;
        p.z = nz;
        this.walkPhase += dt * speed * 2.6;
        p.y += (gy - p.y) * Math.min(1, dt * 12);
        this.group.rotation.y = turnToward(this.group.rotation.y, Math.atan2(dirX, dirZ), dt);
      }
    } else {
      const gy = world.surfaceY(p.x, p.z);
      if (Number.isFinite(gy)) p.y += (gy - p.y) * Math.min(1, dt * 8);
      this.body.rotation.z = Math.sin(this.t * 1.3) * 0.025;
    }

    // a sprinter leans 25-30 degrees into the run and throws its legs wide
    const leanTarget = speed > 0 ? (this.state === 'charge' ? 0.52 : 0.48) : 0;
    this.body.rotation.x += (leanTarget - this.body.rotation.x) * Math.min(1, dt * 9);
    const stride = speed > 0 ? Math.sin(this.walkPhase) * (this.state === 'charge' ? 1.05 : 0.95) : 0;
    this.legs[0].rotation.x = stride;
    this.legs[1].rotation.x = -stride;
    this.body.position.y = TREE_BODY_Y + (speed > 0 ? Math.abs(Math.sin(this.walkPhase)) * 0.12 : 0);
    if (speed > 0) this.body.rotation.z = Math.sin(this.walkPhase) * 0.06;

    // keep one eye on whoever is holding the axe
    let headTarget = 0;
    if (speed > 0) {
      const glance = wrapAngle(Math.atan2(ctx.player.x - p.x, ctx.player.z - p.z) - this.group.rotation.y);
      headTarget = clamp(glance, -1.05, 1.05);
    }
    this.head.rotation.y += (headTarget - this.head.rotation.y) * Math.min(1, dt * 5);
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
      const nx = clamp(p.x + (dx / dist) * speed * dt, 2, SIZE - 2);
      const nz = clamp(p.z + (dz / dist) * speed * dt, 2, SIZE - 2);
      const gy = world.surfaceY(nx, nz);
      if (Number.isFinite(gy)) {
        p.x = nx;
        p.z = nz;
        this.walkPhase += dt * speed * 3.4;
        this.group.rotation.y = turnToward(this.group.rotation.y, Math.atan2(dx, dz), dt, 10);
        p.y += (gy - p.y) * Math.min(1, dt * 14);
      }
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

/**
 * A single living block of water or magma. Water blocks hunt magma across the
 * meadow with a furious face; magma blocks hop away with wide, panicked eyes.
 * They are used by the staged scenes (and are safe to hop around in place when
 * the simulation is unfrozen).
 */
export class ElementalBlock {
  constructor(scene, tiles, x, z, element = 'water') {
    this.scene = scene;
    this.kind = 'element';
    this.element = element;
    this.alive = true;
    this.hp = 100;
    this.radius = 0.72;
    this.centerY = 0.58;
    this.t = 0;
    this.hopPhase = 0;
    this.centerVec = new THREE.Vector3();

    const group = new THREE.Group();
    const body = new THREE.Group();
    body.position.y = 0.56;
    group.add(body);

    const material = element === 'water'
      ? new THREE.MeshLambertMaterial({
        map: tiles.water,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tiles.water,
        emissiveIntensity: 0.5,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
      : new THREE.MeshLambertMaterial({
        map: tiles.magma,
        emissive: new THREE.Color(0xff6a12),
        emissiveMap: tiles.magma,
        emissiveIntensity: 0.8,
      });
    const cube = new THREE.Mesh(ELEMENT_GEO, material);
    body.add(cube);

    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const dark = new THREE.MeshBasicMaterial({ color: element === 'water' ? 0x0b1a20 : 0x180c06 });

    if (element === 'water') {
      // narrow, furious water eyes under heavy dark V brows
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.15, 0.05), white);
        eye.position.set(side * 0.22, 0.16, 0.505);
        body.add(eye);
        const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.04), dark);
        pupil.position.set(side * 0.19, 0.15, 0.532);
        body.add(pupil);
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.06), new THREE.MeshBasicMaterial({ color: 0x07151b }));
        brow.position.set(side * 0.21, 0.34, 0.5);
        brow.rotation.z = side * 0.58;
        body.add(brow);
      }
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.04), dark);
      mouth.position.set(0, -0.14, 0.508);
      body.add(mouth);
    } else {
      // wide, panicked magma eyes and an open voxel mouth
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.31, 0.05), white);
        eye.position.set(side * 0.23, 0.17, 0.505);
        body.add(eye);
        const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.04), dark);
        pupil.position.set(side * 0.2, 0.15, 0.533);
        body.add(pupil);
      }
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.04), dark);
      mouth.position.set(0, -0.17, 0.508);
      body.add(mouth);
    }

    this.body = body;
    this.group = group;
    group.position.set(x, 0, z);
    group.traverse((o) => { o.castShadow = false; });
    scene.add(group);
  }

  place(world) {
    const y = world.surfaceY(this.group.position.x, this.group.position.z);
    this.group.position.y = Number.isFinite(y) ? y : 20;
  }

  center() {
    this.centerVec.set(this.group.position.x, this.group.position.y + this.centerY, this.group.position.z);
    return this.centerVec;
  }

  faceYaw(yaw) {
    this.group.rotation.y = yaw;
  }

  /** A fixed mid-hop pose for screenshot staging. */
  poseHop(phase = 1.1, lean = 0.14) {
    this.hopPhase = phase;
    this.body.position.y = 0.56 + Math.abs(Math.sin(phase)) * 0.36;
    this.body.rotation.x = lean;
    this.body.rotation.z = Math.sin(phase) * 0.05;
  }

  update(dt) {
    if (!this.alive) return;
    this.t += dt;
    this.hopPhase += dt * 6.2;
    this.body.position.y = 0.56 + Math.abs(Math.sin(this.hopPhase)) * 0.3;
    this.body.rotation.x += (0.14 - this.body.rotation.x) * Math.min(1, dt * 8);
    this.body.rotation.z = Math.sin(this.hopPhase) * 0.05;
  }
}
