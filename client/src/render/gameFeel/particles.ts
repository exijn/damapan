import {
  Color3,
  Color4,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  Scene,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core';

/** One shared soft-dot texture, generated at runtime (no external assets),
 * reused by every particle system below. */
function createDotTexture(scene: Scene): DynamicTexture {
  const size = 64;
  const texture = new DynamicTexture('game-feel-dot', size, scene, false);
  const ctx = texture.getContext();
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.6, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = gradient as unknown as string;
  ctx.fillRect(0, 0, size, size);
  texture.update(false);
  return texture;
}

interface RingInstance {
  mesh: Mesh;
  material: StandardMaterial;
  startedAt: number;
  duration: number;
  maxScale: number;
  busy: boolean;
}

/** Pooled expanding "impact ring" discs -- flat, fading, scaling outward.
 * Reused rather than created/disposed per hit. */
export class RingPool {
  private pool: RingInstance[] = [];
  private scene: Scene;
  private poolSize: number;
  constructor(scene: Scene, poolSize: number) {
    this.scene = scene;
    this.poolSize = poolSize;
  }

  private spawn(): RingInstance {
    const mesh = MeshBuilder.CreateDisc('impact-ring', { radius: 1, tessellation: 24 }, this.scene);
    mesh.rotation.x = Math.PI / 2;
    mesh.isPickable = false;
    const material = new StandardMaterial('impact-ring-mat', this.scene);
    material.disableLighting = true;
    material.alpha = 0;
    material.emissiveColor = new Color3(1, 1, 1);
    material.backFaceCulling = false;
    mesh.material = material;
    mesh.setEnabled(false);
    const instance: RingInstance = { mesh, material, startedAt: 0, duration: 1, maxScale: 1, busy: false };
    this.pool.push(instance);
    return instance;
  }

  fire(x: number, y: number, color: Color3, maxScale: number, duration: number, now: number): void {
    const free = this.pool.find((r) => !r.busy) ?? (this.pool.length < this.poolSize ? this.spawn() : this.pool[0]);
    free.busy = true;
    free.startedAt = now;
    free.duration = duration;
    free.maxScale = maxScale;
    free.material.emissiveColor = color;
    free.mesh.position.set(x, 0.004, y);
    free.mesh.scaling.set(0.15, 0.15, 0.15);
    free.material.alpha = 0.85;
    free.mesh.setEnabled(true);
  }

  tick(now: number): void {
    for (const r of this.pool) {
      if (!r.busy) continue;
      const t = (now - r.startedAt) / r.duration;
      if (t >= 1) { r.busy = false; r.mesh.setEnabled(false); continue; }
      const scale = 0.15 + (r.maxScale - 0.15) * t;
      r.mesh.scaling.set(scale, scale, scale);
      r.material.alpha = 0.85 * (1 - t);
    }
  }

  dispose(): void {
    for (const r of this.pool) { r.mesh.dispose(); r.material.dispose(); }
    this.pool = [];
  }
}

/** A small pool of one-shot Babylon particle systems of a given kind, cycled
 * round-robin so bursts never allocate/dispose mid-session. */
class BurstPool {
  private systems: ParticleSystem[] = [];
  private next = 0;
  constructor(
    scene: Scene,
    texture: DynamicTexture,
    count: number,
    configure: (ps: ParticleSystem) => void,
  ) {
    for (let i = 0; i < count; i++) {
      const ps = new ParticleSystem(`game-feel-burst-${i}`, 60, scene);
      ps.particleTexture = texture;
      ps.emitter = Vector3.Zero();
      configure(ps);
      ps.disposeOnStop = false;
      this.systems.push(ps);
    }
  }

  fire(x: number, y: number, z: number): void {
    const ps = this.systems[this.next];
    this.next = (this.next + 1) % this.systems.length;
    if (ps.isStarted()) ps.stop();
    (ps.emitter as Vector3).set(x, y, z);
    ps.start();
  }

  dispose(): void {
    for (const ps of this.systems) ps.dispose();
    this.systems = [];
  }
}

export class GameFeelParticles {
  private texture: DynamicTexture;
  private sparks: BurstPool;
  private dust: BurstPool;
  private sparkle: BurstPool;
  private ringsSmall: RingPool;

  constructor(scene: Scene, poolScale: number) {
    this.texture = createDotTexture(scene);
    this.ringsSmall = new RingPool(scene, Math.max(2, Math.round(4 * poolScale)));

    this.sparks = new BurstPool(scene, this.texture, Math.max(1, Math.round(3 * poolScale)), (ps) => {
      ps.color1 = new Color4(1, 0.95, 0.75, 1);
      ps.color2 = new Color4(1, 0.78, 0.35, 1);
      ps.colorDead = new Color4(1, 0.6, 0.2, 0);
      ps.minSize = 0.003; ps.maxSize = 0.009;
      ps.minLifeTime = 0.12; ps.maxLifeTime = 0.28;
      ps.emitRate = 0; ps.manualEmitCount = 14;
      ps.minEmitPower = 0.3; ps.maxEmitPower = 1.2;
      ps.direction1 = new Vector3(-1, 0.4, -1); ps.direction2 = new Vector3(1, 0.9, 1);
      ps.gravity = new Vector3(0, -2.2, 0);
      ps.targetStopDuration = 0.05;
      ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    });

    this.dust = new BurstPool(scene, this.texture, Math.max(1, Math.round(2 * poolScale)), (ps) => {
      ps.color1 = new Color4(0.75, 0.78, 0.82, 0.5);
      ps.color2 = new Color4(0.6, 0.64, 0.7, 0.35);
      ps.colorDead = new Color4(0.6, 0.64, 0.7, 0);
      ps.minSize = 0.01; ps.maxSize = 0.025;
      ps.minLifeTime = 0.2; ps.maxLifeTime = 0.4;
      ps.emitRate = 0; ps.manualEmitCount = 8;
      ps.minEmitPower = 0.08; ps.maxEmitPower = 0.3;
      ps.direction1 = new Vector3(-0.3, 0.2, -0.3); ps.direction2 = new Vector3(0.3, 0.6, 0.3);
      ps.gravity = new Vector3(0, -0.4, 0);
      ps.targetStopDuration = 0.06;
      ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    });

    this.sparkle = new BurstPool(scene, this.texture, Math.max(1, Math.round(2 * poolScale)), (ps) => {
      ps.color1 = new Color4(1, 0.97, 0.7, 1);
      ps.color2 = new Color4(1, 0.85, 0.4, 1);
      ps.colorDead = new Color4(1, 0.9, 0.5, 0);
      ps.minSize = 0.006; ps.maxSize = 0.016;
      ps.minLifeTime = 0.3; ps.maxLifeTime = 0.6;
      ps.emitRate = 0; ps.manualEmitCount = 30;
      ps.minEmitPower = 0.4; ps.maxEmitPower = 1.6;
      ps.direction1 = new Vector3(-1, 0.5, -1); ps.direction2 = new Vector3(1, 1.4, 1);
      ps.gravity = new Vector3(0, -1.6, 0);
      ps.targetStopDuration = 0.1;
      ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    });
  }

  ringAt(x: number, y: number, color: Color3, maxScale: number, duration: number, now: number): void {
    this.ringsSmall.fire(x, y, color, maxScale, duration, now);
  }
  sparksAt(x: number, y: number): void { this.sparks.fire(x, 0.01, y); }
  dustAt(x: number, y: number): void { this.dust.fire(x, 0.003, y); }
  sparkleAt(x: number, y: number): void { this.sparkle.fire(x, 0.03, y); }

  tick(now: number): void { this.ringsSmall.tick(now); }

  dispose(): void {
    this.ringsSmall.dispose();
    this.sparks.dispose();
    this.dust.dispose();
    this.sparkle.dispose();
    this.texture.dispose();
  }
}
