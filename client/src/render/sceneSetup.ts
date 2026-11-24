import {
  ArcRotateCamera,
  Color3,
  Engine,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  PointLight,
  Scene,
  StandardMaterial,
  TransformNode,
  UniversalCamera,
  Vector3,
} from '@babylonjs/core';
import { TABLE_SPECS, type TableSpec } from '../game/tableSpec';
import { CONTROL_KEYS } from './gameControls';

export const CUE_INDICATOR_LENGTH = 1.42;
const RAIL_HEIGHT = .045;
const RAIL_THICKNESS = .07;
// The cushion nose is at the physics boundary. The wooden cap begins behind
// a narrow cloth-covered apron, leaving room for a real 11 mm cue tip.
export const RAIL_SETBACK = .012;
const cueClearanceCache = new WeakMap<TransformNode, { key: string; tilt: number }>();

export const TOP_CAMERA_ALPHA = Math.PI / 2;
export const TOP_CAMERA_BETA = 0.12;
export const TOP_CAMERA_RADIUS = 2.65;

// how far behind/above the cue ball the camera sits, and how far down the
// aim line it looks — kept modest so it rarely ends up outside the rails
const BEHIND_DISTANCE = 1.65;
const BEHIND_HEIGHT = 1.42;
const LOOK_AHEAD_DISTANCE = 0.45;
const LOOK_AHEAD_HEIGHT = 0.02;

export interface TableScene {
  babylonEngine: Engine;
  scene: Scene;
  ballMeshes: Map<string, Mesh>;
  cueIndicator: TransformNode;
  tearMesh: TransformNode;
  topCamera: ArcRotateCamera;
  behindCamera: UniversalCamera;
  freeCamera: ArcRotateCamera;
}

const BALL_COLORS: Record<string, Color3> = {
  white: new Color3(0.95, 0.95, 0.92),
  yellow: new Color3(0.95, 0.78, 0.1),
  red1: new Color3(0.78, 0.1, 0.1),
  red2: new Color3(0.78, 0.1, 0.1),
};

/** Builds the shared table/lighting/camera rig used by both the solo and multiplayer canvases. */
export function buildTableScene(canvas: HTMLCanvasElement, ballIds: string[], spec: TableSpec = TABLE_SPECS.threecushion): TableScene {
  const TABLE_WIDTH = spec.width, TABLE_HEIGHT = spec.height, BALL_RADIUS = spec.ballRadius;
  const babylonEngine = new Engine(canvas, true, { stencil: true });
  const scene = new Scene(babylonEngine);

  const roomColor = new Color3(0.78, 0.82, 0.73);
  scene.clearColor.set(roomColor.r, roomColor.g, roomColor.b, 1);
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogColor = roomColor;
  scene.fogStart = 3.0;
  scene.fogEnd = 7.5;

  // soft overall fill so nothing is pitch black, then a warm lamp focused on the table
  const fill = new HemisphericLight('fill', new Vector3(0.15, 1, 0.1), scene);
  fill.intensity = 0.65;
  fill.diffuse = new Color3(0.75, 0.78, 0.9);
  fill.groundColor = new Color3(0.05, 0.04, 0.05);

  const lamp = new PointLight('lamp', new Vector3(0, 1.6, 0), scene);
  lamp.intensity = 0.95;
  lamp.diffuse = new Color3(1, 0.92, 0.78);
  lamp.range = 6;

  // large dim floor so the room never reads as an empty void, even from low cue-view angles
  const floorMat = new StandardMaterial('floor', scene);
  floorMat.diffuseColor = new Color3(0.65, 0.62, 0.51);
  floorMat.specularColor = new Color3(0.03, 0.03, 0.03);
  const floor = MeshBuilder.CreateGround('floor', { width: 14, height: 14 }, scene);
  floor.position.y = -0.78;
  floor.material = floorMat;

  // --- table ---
  const cloth = new StandardMaterial('cloth', scene);
  cloth.diffuseColor = new Color3(0.063, 0.32, 0.15);
  cloth.specularColor = new Color3(0.03, 0.05, 0.03);
  const ground = MeshBuilder.CreateGround('table', { width: TABLE_WIDTH + 0.12, height: TABLE_HEIGHT + 0.12 }, scene);
  ground.material = cloth;

  const railMat = new StandardMaterial('rail', scene);
  railMat.diffuseColor = new Color3(0.26, 0.15, 0.075);
  railMat.specularColor = new Color3(0.35, 0.28, 0.16);
  railMat.specularPower = 48;
  const railHeight = RAIL_HEIGHT;
  const railThickness = RAIL_THICKNESS;
  const railDefs: [number, number, number, number][] = [
    [0, -(TABLE_HEIGHT / 2 + RAIL_SETBACK + railThickness / 2), TABLE_WIDTH + (RAIL_SETBACK + railThickness) * 2, railThickness],
    [0, TABLE_HEIGHT / 2 + RAIL_SETBACK + railThickness / 2, TABLE_WIDTH + (RAIL_SETBACK + railThickness) * 2, railThickness],
    [-(TABLE_WIDTH / 2 + RAIL_SETBACK + railThickness / 2), 0, railThickness, TABLE_HEIGHT + RAIL_SETBACK * 2],
    [TABLE_WIDTH / 2 + RAIL_SETBACK + railThickness / 2, 0, railThickness, TABLE_HEIGHT + RAIL_SETBACK * 2],
  ];
  for (const [x, z, w, d] of railDefs) {
    const rail = MeshBuilder.CreateBox('rail', { width: w, height: railHeight, depth: d }, scene);
    rail.position.set(x, railHeight / 2, z);
    rail.material = railMat;
  }

  const wood = new StandardMaterial('cabinet', scene);
  wood.diffuseColor = new Color3(0.28, 0.17, 0.10);
  const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, mat: StandardMaterial) => {
    const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z); m.material = mat; return m;
  };
  box('cabinet', TABLE_WIDTH + 0.18, 0.20, TABLE_HEIGHT + 0.18, 0, -0.105, 0, wood);
  for (const x of [-TABLE_WIDTH * 0.38, TABLE_WIDTH * 0.38])
    for (const z of [-TABLE_HEIGHT * 0.38, TABLE_HEIGHT * 0.38])
      box('leg', 0.16, 0.58, 0.16, x, -0.49, z, wood);
  box('brace', TABLE_WIDTH * 0.8, 0.09, 0.12, 0, -0.48, 0, wood);
  const contact = new StandardMaterial('contact-shadow', scene);
  contact.diffuseColor = new Color3(0.08, 0.08, 0.06);
  contact.alpha = 0.18;
  contact.disableLighting = true;
  const shadow = MeshBuilder.CreateGround('table-contact-shadow', {width: TABLE_WIDTH + 0.28, height: TABLE_HEIGHT + 0.28}, scene);
  shadow.position.y = -0.777;
  shadow.material = contact;
  const wall = new StandardMaterial('wall', scene);
  wall.diffuseColor = new Color3(0.58, 0.61, 0.53);
  // Leave enough clearance for the farthest free-camera orbit and pan.
  box('back-wall', 13, 3.6, 0.12, 0, 1, -6.5, wall);
  box('side-wall', 0.12, 3.6, 13, -6.5, 1, 0, wall);
  box('bench', 2, 0.15, 0.45, 2.5, -0.28, -5.9, wood);
  box('bench-back', 2, 0.65, 0.10, 2.5, 0, -6.1, wood);
  for (let i = 0; i < 5; i++) box('rack-cue', 0.018, 1.25, 0.018, -1 + i * 0.12, 0, -6.35, wood);
  const lightMat = new StandardMaterial('ceiling-panel', scene);
  lightMat.emissiveColor = new Color3(0.85, 0.80, 0.64);
  for (const x of [-2.6, 2.6]) box('light-panel', 0.6, 0.08, 1.5, x, 2.5, 0, lightMat);
  // --- balls ---
  const ballMat = (color: Color3) => {
    const m = new StandardMaterial('ballmat', scene);
    m.diffuseColor = color;
    m.specularColor = new Color3(0.85, 0.85, 0.85);
    m.specularPower = 96;
    return m;
  };
  const ballMeshes = new Map<string, Mesh>();
  for (const id of ballIds) {
    const sphere = MeshBuilder.CreateSphere(`ball-${id}`, { diameter: BALL_RADIUS * 2, segments: 20 }, scene);
    sphere.material = ballMat(BALL_COLORS[id] ?? new Color3(1, 1, 1));
    const markMat = ballMat(id.startsWith('red') ? new Color3(0.95, 0.8, 0.65) : new Color3(0.45, 0.04, 0.03));
    for (const axis of [new Vector3(1,0,0),new Vector3(-1,0,0),new Vector3(0,1,0),new Vector3(0,-1,0),new Vector3(0,0,1),new Vector3(0,0,-1)]) {
      const dot = MeshBuilder.CreateSphere('rotation-mark', { diameter: BALL_RADIUS * 0.22, segments: 8 }, scene);
      dot.parent = sphere;
      dot.position = axis.scale(BALL_RADIUS * 0.96);
      dot.material = markMat;
    }
    ballMeshes.set(id, sphere);
  }

  // Local -Y is the striking end. The whole cue shares one aim/tip transform.
  const cueIndicator = new TransformNode('cue', scene);
  const cuePart = (name: string, from: number, to: number, near: number, far: number, color: Color3) => {
    const material = new StandardMaterial(`${name}-material`, scene);
    material.diffuseColor = color;
    material.specularColor = new Color3(0.2, 0.18, 0.13);
    const mesh = MeshBuilder.CreateCylinder(name, {height: to-from, diameterTop: far, diameterBottom: near, tessellation: 12}, scene);
    mesh.position.y = (from+to)/2 - CUE_INDICATOR_LENGTH/2;
    mesh.material = material;
    mesh.parent = cueIndicator;
  };
  cuePart('blue-tip', 0, .008, .011, .011, new Color3(.09,.25,.43));
  cuePart('ferrule', .008, .029, .011, .012, new Color3(.93,.89,.75));
  cuePart('maple-shaft', .029, .96, .012, .027, new Color3(.74,.57,.34));
  cuePart('dark-grip', .96, CUE_INDICATOR_LENGTH, .027, .030, new Color3(.18,.11,.08));

  // Visual only: a layered cloth split, never part of the physics meshes.
  const tearMesh = new TransformNode('cloth-tear', scene);
  const tearMaterial = new StandardMaterial('tear-dark', scene);
  tearMaterial.diffuseColor = new Color3(.035,.055,.039);
  tearMaterial.emissiveColor = new Color3(.012,.018,.012);
  const rimMaterial = new StandardMaterial('tear-edge', scene);
  rimMaterial.diffuseColor = new Color3(.60,.69,.40);
  for (const [name, size, y, material] of [
    ['tear-rim', .19, .002, rimMaterial],
    ['tear-gap', .15, .003, tearMaterial],
  ] as const) {
    const disc = MeshBuilder.CreateDisc(name, {radius:size/2, tessellation:9}, scene);
    disc.parent = tearMesh; disc.rotation.x = Math.PI/2; disc.rotation.y = .18;
    disc.position.y = y; disc.scaling.x = 1.8; disc.scaling.y = .42;
    disc.material = material;
  }
  const sparkMaterial = new StandardMaterial('tear-spark-material', scene);
  sparkMaterial.emissiveColor = new Color3(.95,.75,.31);
  sparkMaterial.diffuseColor = new Color3(.95,.78,.38);
  for (let index=0; index<8; index++) {
    const angle = index * Math.PI/4;
    const spark = MeshBuilder.CreateBox('tear-spark', {width:.04,height:.003,depth:.006}, scene);
    spark.parent = tearMesh;
    spark.position.set(Math.cos(angle)*.13,.008,Math.sin(angle)*.13);
    spark.rotation.y = -angle;
    spark.material = sparkMaterial;
  }
  tearMesh.setEnabled(false);

  // --- cameras ---
  const topCamera = new ArcRotateCamera('top', TOP_CAMERA_ALPHA, TOP_CAMERA_BETA, spec.width === TABLE_SPECS.fourball.width ? 2.40 : TOP_CAMERA_RADIUS, Vector3.Zero(), scene);
  topCamera.lowerRadiusLimit = 1.5;
  topCamera.upperRadiusLimit = 5.5;
  topCamera.lowerBetaLimit = 0.05;
  topCamera.upperBetaLimit = 0.9;
  topCamera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');

  // driven entirely from code each frame (never user-controlled) — see updateBehindCamera()
  const behindCamera = new UniversalCamera('behind', new Vector3(0, BEHIND_HEIGHT, -0.5), scene);
  // default minZ (1) clips everything at this close range — the whole table sat inside the near plane
  behindCamera.minZ = 0.02;
  behindCamera.fov = 1.02;

  const freeCamera = new ArcRotateCamera('free', 1.1, .72, spec.width + .70, Vector3.Zero(), scene);
  freeCamera.lowerRadiusLimit = spec.width * .72;
  freeCamera.upperRadiusLimit = spec.width * 1.75;
  freeCamera.lowerBetaLimit = .18;
  freeCamera.upperBetaLimit = 1.20;
  freeCamera.minZ = .02;
  freeCamera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');

  scene.activeCamera = topCamera;

  return { babylonEngine, scene, ballMeshes, cueIndicator, tearMesh, topCamera, behindCamera, freeCamera };
}

export function updateTearVisual(root: TransformNode, tear: {x:number;y:number;serial:number} | null, now: number, started: {serial:number;at:number}): void {
  if (!tear) { root.setEnabled(false); return; }
  if (started.serial !== tear.serial) { started.serial = tear.serial; started.at = now; }
  const progress = Math.min(1, (now-started.at)/650);
  root.setEnabled(true);
  root.position.set(tear.x, 0, tear.y);
  const scale = .15 + .85 * (1 - Math.pow(1-progress, 3));
  root.scaling.set(scale, 1, scale);
  root.rotation.y = Math.sin(progress * Math.PI * 4) * .12 * (1-progress);
  for (const mesh of root.getChildMeshes()) if (mesh.name === 'tear-spark') mesh.setEnabled(progress < .9);
}

export function resetFreeCamera(camera: ArcRotateCamera, spec: TableSpec): void {
  camera.setTarget(Vector3.Zero());
  camera.alpha = 1.1; camera.beta = .72; camera.radius = spec.width + .70;
}

export function fitTopCamera(camera: ArcRotateCamera, spec: TableSpec, canvas: HTMLCanvasElement): void {
  const aspect = Math.max(.35, canvas.clientWidth / Math.max(1, canvas.clientHeight));
  const portrait = aspect < .9;
  camera.alpha = portrait ? 0 : TOP_CAMERA_ALPHA;
  const base = spec.width === TABLE_SPECS.fourball.width ? 2.40 : TOP_CAMERA_RADIUS;
  const horizontalSize = portrait ? spec.height : spec.width;
  const verticalSize = portrait ? spec.width : spec.height;
  const horizontalRadius = (horizontalSize + .28) / (2 * Math.tan(camera.fov/2) * aspect);
  const verticalRadius = (verticalSize + .28) / (2 * Math.tan(camera.fov/2));
  camera.radius = Math.min(5.5, Math.max(base, horizontalRadius, verticalRadius));
}

export function moveFreeCamera(camera: ArcRotateCamera, input: {seconds(key: string): number; has(key: string): boolean}, spec: TableSpec): void {
  const delta = (positive: string, negative: string) => input.seconds(positive) - input.seconds(negative);
  const fine = input.has(CONTROL_KEYS.fine);
  const alpha = camera.alpha + delta(CONTROL_KEYS.aimRight,CONTROL_KEYS.aimLeft) * (fine ? .18 : .9);
  const vertical = delta(CONTROL_KEYS.powerUp,CONTROL_KEYS.powerDown);
  const beta = Math.max(.18, Math.min(1.20, camera.beta + (fine ? 0 : vertical * .6)));
  const radius = Math.max(spec.width*.72, Math.min(spec.width*1.75, camera.radius + (fine ? vertical * 1.2 : 0)));
  const target = camera.target.clone();
  target.x = Math.max(-spec.width*.42, Math.min(spec.width*.42, target.x + delta(CONTROL_KEYS.tipRight,CONTROL_KEYS.tipLeft)*.5));
  target.z = Math.max(-spec.height*.42, Math.min(spec.height*.42, target.z + delta(CONTROL_KEYS.tipDown,CONTROL_KEYS.tipUp)*.5));
  // Babylon setTarget can recompute orbit angles and radius from the old position.
  camera.setTarget(target);
  camera.alpha = alpha; camera.beta = beta; camera.radius = radius;
}

export function cueRailClearance(x: number, z: number, angle: number, top: number, side: number, radius: number, spec: TableSpec): number {
  const dx = Math.cos(angle), dz = Math.sin(angle);
  // The HUD tip travels 38% of its diameter, i.e. 76% of the ball radius.
  // Clamp diagonal selections to the face of the ball, then meet the sphere
  // at its real depth instead of keeping the tip a full radius behind it.
  const rawTop = top * radius * .76, rawSide = side * radius * .76;
  const radial = Math.hypot(rawTop, rawSide);
  const fit = radial > radius * .82 ? radius * .82 / radial : 1;
  const tipTop = rawTop * fit, tipSide = rawSide * fit;
  const contactDepth = Math.sqrt(radius * radius - tipTop * tipTop - tipSide * tipSide);
  const tipX = x - dx * contactDepth - dz * tipSide;
  const tipZ = z - dz * contactDepth + dx * tipSide;
  const tipY = radius + tipTop;
  const halfWidth = spec.width / 2 + RAIL_SETBACK;
  const halfHeight = spec.height / 2 + RAIL_SETBACK;
  // Check the tapered shaft against all four wooden rail boxes. Sampling the
  // entire cue also catches diagonal approaches to the corners, for which a
  // single ray-to-boundary calculation leaves the shaft inside the wood.
  const intersects = (tilt: number) => {
    const horizontal = Math.cos(tilt), vertical = Math.sin(tilt);
    for (let d = .002; d <= CUE_INDICATOR_LENGTH; d += .002) {
      const px = tipX - dx * d * horizontal;
      const pz = tipZ - dz * d * horizontal;
      const py = tipY + d * vertical;
      const shaftRadius = .006 + .009 * d / CUE_INDICATOR_LENGTH;
      const sideRail = Math.abs(px) + shaftRadius > halfWidth && Math.abs(px) - shaftRadius < halfWidth + RAIL_THICKNESS && Math.abs(pz) - shaftRadius < halfHeight + RAIL_THICKNESS;
      const endRail = Math.abs(pz) + shaftRadius > halfHeight && Math.abs(pz) - shaftRadius < halfHeight + RAIL_THICKNESS && Math.abs(px) - shaftRadius < halfWidth + RAIL_THICKNESS;
      if ((sideRail || endRail) && py - shaftRadius < RAIL_HEIGHT + .002 && py + shaftRadius > 0) return true;
    }
    return false;
  };
  if (!intersects(0)) return 0;
  let low = 0, high = 85 * Math.PI / 180;
  if (intersects(high)) return high;
  for (let i = 0; i < 10; i++) {
    const mid = (low + high) / 2;
    if (intersects(mid)) low = mid;
    else high = mid;
  }
  return high;
}

export function positionCue(cue: TransformNode, x: number, z: number, angle: number, top: number, side: number, elevation: number, radius: number, stroke = 0, spec: TableSpec = TABLE_SPECS.threecushion): void {
  const dx = Math.cos(angle), dz = Math.sin(angle);
  const rawTop = top * radius * .76, rawSide = side * radius * .76;
  const radial = Math.hypot(rawTop, rawSide);
  const fit = radial > radius * .82 ? radius * .82 / radial : 1;
  const tipTop = rawTop * fit, tipSide = rawSide * fit;
  const contactDepth = Math.sqrt(radius * radius - tipTop * tipTop - tipSide * tipSide);
  const clearanceKey = `${x}|${z}|${angle}|${top}|${side}|${radius}|${spec.width}`;
  const cached = cueClearanceCache.get(cue);
  const visualElevation = elevation > 0 ? elevation : cached?.key === clearanceKey
    ? cached.tilt : cueRailClearance(x, z, angle, top, side, radius, spec);
  if (elevation === 0 && cached?.key !== clearanceKey) cueClearanceCache.set(cue, { key: clearanceKey, tilt: visualElevation });
  const centreDistance = contactDepth + (CUE_INDICATOR_LENGTH / 2 + stroke) * Math.cos(visualElevation);
  cue.position.set(
    x - dx * centreDistance - dz * tipSide,
    radius + tipTop + (CUE_INDICATOR_LENGTH / 2 + stroke) * Math.sin(visualElevation),
    z - dz * centreDistance + dx * tipSide,
  );
  cue.rotation.y = -angle;
  cue.rotation.z = Math.PI / 2 - visualElevation;
}

/** Positions the camera behind the cue ball, looking down the current aim line. */
export function updateBehindCamera(camera: UniversalCamera, cueBallX: number, cueBallY: number, aimAngle: number): void {
  const dirX = Math.cos(aimAngle);
  const dirY = Math.sin(aimAngle);
  const sideX = -dirY, sideY = dirX;
  camera.position.set(cueBallX - dirX * BEHIND_DISTANCE + sideX * .32, BEHIND_HEIGHT, cueBallY - dirY * BEHIND_DISTANCE + sideY * .32);
  camera.setTarget(new Vector3((cueBallX + dirX * LOOK_AHEAD_DISTANCE) * .25, LOOK_AHEAD_HEIGHT, (cueBallY + dirY * LOOK_AHEAD_DISTANCE) * .25));
}
