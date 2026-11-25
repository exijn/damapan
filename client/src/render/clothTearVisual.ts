import { Color3, MeshBuilder, Scene, StandardMaterial, TransformNode, Vector3 } from '@babylonjs/core';

export type ClothTear = { x: number; y: number; serial: number };

/** A cue-tip-sized nick in the cloth. All dimensions are table metres. */
export function createClothTearVisual(scene: Scene): TransformNode {
  const root = new TransformNode('cloth-tear', scene);
  const gap = new StandardMaterial('tear-thread-gap', scene);
  gap.diffuseColor = new Color3(.022, .048, .105);
  gap.emissiveColor = new Color3(.01, .02, .035);
  const backing = new StandardMaterial('tear-backing', scene);
  backing.diffuseColor = new Color3(.19, .19, .13);
  const fiber = new StandardMaterial('tear-lifted-fiber', scene);
  fiber.diffuseColor = new Color3(.19, .33, .45);
  fiber.emissiveColor = new Color3(.035, .065, .085);

  const puncture = MeshBuilder.CreateDisc('tear-puncture', {radius: .005, tessellation: 9}, scene);
  puncture.rotation.x = Math.PI / 2;
  puncture.position.set(-.003, .002, 0);
  puncture.scaling.x = 1.25;
  puncture.scaling.y = .8;
  puncture.material = backing;
  puncture.parent = root;

  const path = [new Vector3(-.008, .0025, -.001), new Vector3(-.003, .0025, .001), new Vector3(.002, .0025, -.0008), new Vector3(.007, .0025, .002)];
  const split = MeshBuilder.CreateTube('tear-irregular-split', {path, radius: .0014, tessellation: 5}, scene);
  split.material = gap;
  split.parent = root;
  for (const [index, points] of [
    [[-.007,.003,-.001],[-.01,.006,-.003],[-.012,.003,-.004]],
    [[-.002,.003,.001],[-.003,.007,.004],[-.005,.003,.006]],
    [[.003,.003,0],[.006,.006,-.003],[.009,.003,-.004]],
    [[.007,.003,.002],[.01,.005,.004],[.012,.003,.005]],
  ].entries()) {
    const thread = MeshBuilder.CreateTube(`tear-fiber-${index}`, {path: points.map(p => new Vector3(p[0],p[1],p[2])), radius: .00045, tessellation: 4}, scene);
    thread.material = fiber;
    thread.parent = root;
  }
  root.setEnabled(false);
  return root;
}

export function updateTearVisual(root: TransformNode, tear: ClothTear | null, now: number, started: {serial:number;at:number}): void {
  if (!tear) { root.setEnabled(false); return; }
  if (started.serial !== tear.serial) { started.serial = tear.serial; started.at = now; }
  const progress = Math.min(1, (now - started.at) / 500);
  const scale = .2 + .8 * (1 - (1-progress)**3);
  root.setEnabled(true);
  root.position.set(tear.x, 0, tear.y);
  root.scaling.set(scale, 1, scale);
}
