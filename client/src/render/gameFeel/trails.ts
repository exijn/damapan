import { Color3, Mesh, MeshBuilder, Scene, StandardMaterial } from '@babylonjs/core';

interface Ghost {
  mesh: Mesh;
  material: StandardMaterial;
  spawnedAt: number;
  busy: boolean;
}

const TRAIL_LIFETIME = 0.35; // seconds
const MIN_TRAIL_SPEED = 0.6; // m/s, below this no trail is spawned
const MAX_TRAIL_SPEED = 6; // m/s, speed at which the trail reaches full opacity/size

/** Faint fading trail behind fast-moving balls. A small pool of "ghost"
 * spheres is spawned at a throttled interval per ball and fades out --
 * never one mesh per frame, so long sessions can't leak meshes. */
export class BallTrails {
  private pool: Ghost[] = [];
  private lastSpawnAt = new Map<string, number>();
  private scene: Scene;
  private ballRadius: number;
  private poolSize: number;

  constructor(scene: Scene, ballRadius: number, poolSize: number) {
    this.scene = scene;
    this.ballRadius = ballRadius;
    this.poolSize = poolSize;
  }

  private spawn(): Ghost {
    const mesh = MeshBuilder.CreateSphere('ball-trail-ghost', { diameter: this.ballRadius * 1.7, segments: 6 }, this.scene);
    mesh.isPickable = false;
    const material = new StandardMaterial('ball-trail-ghost-mat', this.scene);
    material.disableLighting = true;
    material.alpha = 0;
    material.emissiveColor = new Color3(1, 1, 1);
    mesh.material = material;
    mesh.setEnabled(false);
    const ghost: Ghost = { mesh, material, spawnedAt: 0, busy: false };
    this.pool.push(ghost);
    return ghost;
  }

  /** Call once per rendered frame with each moving ball's current position/speed. */
  update(balls: { id: string; x: number; y: number; height: number; speed: number; color: Color3 }[], now: number): void {
    for (const ball of balls) {
      if (ball.speed < MIN_TRAIL_SPEED) continue;
      const interval = 0.03; // throttle: at most ~33 spawns/sec per ball regardless of frame rate
      const last = this.lastSpawnAt.get(ball.id) ?? 0;
      if (now - last < interval) continue;
      this.lastSpawnAt.set(ball.id, now);
      const ghost = this.pool.find((g) => !g.busy) ?? (this.pool.length < this.poolSize ? this.spawn() : this.pool[0]);
      ghost.busy = true;
      ghost.spawnedAt = now;
      const strength = Math.min(1, (ball.speed - MIN_TRAIL_SPEED) / (MAX_TRAIL_SPEED - MIN_TRAIL_SPEED));
      ghost.material.emissiveColor = ball.color;
      ghost.material.alpha = 0.12 + strength * 0.22;
      ghost.mesh.position.set(ball.x, ball.height + this.ballRadius, ball.y);
      ghost.mesh.setEnabled(true);
    }

    for (const ghost of this.pool) {
      if (!ghost.busy) continue;
      const t = (now - ghost.spawnedAt) / TRAIL_LIFETIME;
      if (t >= 1) { ghost.busy = false; ghost.mesh.setEnabled(false); continue; }
      ghost.material.alpha *= 1 - 0.06; // gentle decay curve
    }
  }

  dispose(): void {
    for (const g of this.pool) { g.mesh.dispose(); g.material.dispose(); }
    this.pool = [];
    this.lastSpawnAt.clear();
  }
}
