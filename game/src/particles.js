// Small bursts of voxel debris and steam. A fixed pool of little cubes, reused
// forever: no allocation in the hot path and no garbage for a long run.
import * as THREE from '../vendor/three.module.js';

const GEO = new THREE.BoxGeometry(1, 1, 1);

export class Particles {
  constructor(scene, tileTextures, poolSize = 190) {
    this.scene = scene;
    this.materials = {};
    for (const [name, tex] of Object.entries(tileTextures)) {
      this.materials[name] = new THREE.MeshLambertMaterial({ map: tex });
    }
    this.materials.steam = new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.82 });
    this.materials.spark = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    this.materials.ember = new THREE.MeshBasicMaterial({ color: 0xff7a1e });
    this.materials.crimson = new THREE.MeshBasicMaterial({ color: 0xff352b });
    this.rng = Math.random;

    this.pool = [];
    for (let i = 0; i < poolSize; i++) {
      const mesh = new THREE.Mesh(GEO, this.materials.loam);
      mesh.visible = false;
      mesh.castShadow = false;
      scene.add(mesh);
      this.pool.push({ mesh, life: 0, maxLife: 1, vel: new THREE.Vector3(), spin: 0, size: 0.14 });
    }
    this.cursor = 0;
  }

  spawn({ position, tile = 'loam', count = 8, speed = 3.2, life = 0.75, gravity = -16, size = 0.14, spread = 0.5, up = 0.55 }) {
    const mat = this.materials[tile] ?? this.materials.loam;
    for (let i = 0; i < count; i++) {
      const p = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % this.pool.length;
      p.mesh.material = mat;
      p.mesh.visible = true;
      p.mesh.position.set(
        position.x + (this.rng() - 0.5) * spread,
        position.y + (this.rng() - 0.5) * spread,
        position.z + (this.rng() - 0.5) * spread,
      );
      p.vel.set((this.rng() - 0.5) * speed, this.rng() * speed * up + 1.2, (this.rng() - 0.5) * speed);
      p.maxLife = life * (0.65 + this.rng() * 0.7);
      p.life = p.maxLife;
      p.size = size * (0.7 + this.rng() * 0.8);
      p.gravity = gravity;
      p.spin = (this.rng() - 0.5) * 12;
      p.mesh.scale.setScalar(p.size);
      p.mesh.rotation.set(this.rng() * 3, this.rng() * 3, this.rng() * 3);
    }
  }

  update(dt) {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.y += p.spin * 0.7 * dt;
      const k = Math.min(1, p.life / (p.maxLife * 0.5));
      p.mesh.scale.setScalar(p.size * (0.35 + k * 0.65));
    }
  }

  clear() {
    for (const p of this.pool) {
      p.life = 0;
      p.mesh.visible = false;
    }
  }
}
