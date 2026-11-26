import {
  ArcRotateCamera,
  Color3,
  Engine,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Matrix,
  PointLight,
  Scene,
  StandardMaterial,
  TransformNode,
  UniversalCamera,
  Vector3,
} from '@babylonjs/core';
import { TABLE_SPECS, type TableSpec } from '../game/tableSpec';
import type { AimPreview } from '../game/aimPreview';
import { cueTipPosition, type ContactFrame } from '../game/impactPoint';
import { MAX_BACKSWING } from './gameControls';
import { createClothTearVisual } from './clothTearVisual';

export const CUE_INDICATOR_LENGTH = 1.42;
const RAIL_HEIGHT = .045;
// The three-cushion rail is about 125 mm from nose to outside. The four-ball
// exterior is a visual approximation; only its playing surface is specified.
const THREE_CUSHION_RAIL_THICKNESS = .110;
const FOUR_BALL_RAIL_THICKNESS = .100;
export const RAIL_SETBACK = .015;
const cueClearanceCache = new WeakMap<TransformNode, { key: string; tilt: number }>();

function railWidthFor(spec: TableSpec): number {
  return spec.id === 'fourball' ? FOUR_BALL_RAIL_THICKNESS : THREE_CUSHION_RAIL_THICKNESS;
}

function noseHeight(spec: TableSpec): number {
  return spec.cushionNoseHeight;
}

function cushionHeight(distanceOutsidePlay: number, spec: TableSpec): number {
  const u = Math.max(0, Math.min(1, distanceOutsidePlay / RAIL_SETBACK));
  return noseHeight(spec) + (RAIL_HEIGHT - noseHeight(spec)) * (u * u * (3 - 2 * u));
}

export const TOP_CAMERA_ALPHA = Math.PI / 2;
export const TOP_CAMERA_BETA = 0.12;
export const TOP_CAMERA_RADIUS = 2.65;

// how far behind/above the cue ball the camera sits, and how far down the
// aim line it looks — kept modest so it rarely ends up outside the rails
const BEHIND_DISTANCE = 0.6;
const BEHIND_HEIGHT = 0.42;
const LOOK_AHEAD_DISTANCE = 0.35;
const LOOK_AHEAD_HEIGHT = 0.02;

export interface TableScene {
  babylonEngine: Engine;
  scene: Scene;
  ballMeshes: Map<string, Mesh>;
  cueIndicator: TransformNode;
  aimGuide: TransformNode;
  aimGuideContinuation: TransformNode;
  objectBallGuide: TransformNode;
  tearMesh: TransformNode;
  topCamera: ArcRotateCamera;
  behindCamera: UniversalCamera;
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

  const roomColor = new Color3(0.26, 0.17, 0.14);
  scene.clearColor.set(roomColor.r, roomColor.g, roomColor.b, 1);
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogColor = roomColor;
  scene.fogStart = 3.5;
  scene.fogEnd = 10.5;

  // brighter, warmer brick-hall ambiance (K2-Bil reference) instead of a dark
  // spotlit room — fill carries most of the brightness, lamp adds warmth over
  // the table without dominating.
  const fill = new HemisphericLight('fill', new Vector3(0.15, 1, 0.1), scene);
  fill.intensity = 0.72;
  fill.diffuse = new Color3(0.72, 0.66, 0.58);
  fill.groundColor = new Color3(0.1, 0.08, 0.07);

  const lamp = new PointLight('lamp', new Vector3(0, 1.6, 0), scene);
  lamp.intensity = 1.1;
  lamp.diffuse = new Color3(1, 0.89, 0.72);
  lamp.range = 5.2;

  // large floor so the room never reads as an empty void, even from low cue-view angles
  const floorMat = new StandardMaterial('floor', scene);
  floorMat.diffuseColor = new Color3(0.3, 0.29, 0.28);
  floorMat.specularColor = new Color3(0.03, 0.03, 0.03);
  const floor = MeshBuilder.CreateGround('floor', { width: 14, height: 14 }, scene);
  floor.position.y = -0.78;
  floor.material = floorMat;

  // --- table ---
  const isMedium = spec.id === 'fourball';
  const cloth = new StandardMaterial('cloth', scene);
  cloth.diffuseColor = new Color3(.045, .19, .47);
  cloth.specularColor = new Color3(.018, .025, .035);
  const ground = MeshBuilder.CreateGround('table-cloth', { width: TABLE_WIDTH, height: TABLE_HEIGHT }, scene);
  ground.material = cloth;

  const cushionMat = new StandardMaterial('cushion-cloth', scene);
  cushionMat.diffuseColor = new Color3(.028, .15, .37);
  cushionMat.specularColor = new Color3(.025, .035, .045);
  // The cloth bed reaches the collision boundary. A narrow, cloth-covered
  // rubber nose rises there to the mode's measured height; wood starts behind
  // the cushion shoulder, so the ball-contacting face is never wooden.
  for (const sign of [-1, 1]) {
    const longPaths: Vector3[][] = [], shortPaths: Vector3[][] = [];
    for (let step = 0; step <= 8; step++) {
      const u = step / 8, y = cushionHeight(u * RAIL_SETBACK, spec) + .0005;
      longPaths.push([
        new Vector3(-TABLE_WIDTH / 2, y, sign * (TABLE_HEIGHT / 2 + u * RAIL_SETBACK)),
        new Vector3(TABLE_WIDTH / 2, y, sign * (TABLE_HEIGHT / 2 + u * RAIL_SETBACK)),
      ]);
      shortPaths.push([
        new Vector3(sign * (TABLE_WIDTH / 2 + u * RAIL_SETBACK), y, -TABLE_HEIGHT / 2),
        new Vector3(sign * (TABLE_WIDTH / 2 + u * RAIL_SETBACK), y, TABLE_HEIGHT / 2),
      ]);
    }
    MeshBuilder.CreateRibbon('long-cushion', { pathArray: longPaths, sideOrientation: Mesh.DOUBLESIDE }, scene).material = cushionMat;
    MeshBuilder.CreateRibbon('short-cushion', { pathArray: shortPaths, sideOrientation: Mesh.DOUBLESIDE }, scene).material = cushionMat;
    MeshBuilder.CreateRibbon('long-cushion-nose', { pathArray: [
      [new Vector3(-TABLE_WIDTH / 2, .0005, sign * TABLE_HEIGHT / 2), new Vector3(TABLE_WIDTH / 2, .0005, sign * TABLE_HEIGHT / 2)],
      [new Vector3(-TABLE_WIDTH / 2, noseHeight(spec) + .0005, sign * TABLE_HEIGHT / 2), new Vector3(TABLE_WIDTH / 2, noseHeight(spec) + .0005, sign * TABLE_HEIGHT / 2)],
    ], sideOrientation: Mesh.DOUBLESIDE }, scene).material = cushionMat;
    MeshBuilder.CreateRibbon('short-cushion-nose', { pathArray: [
      [new Vector3(sign * TABLE_WIDTH / 2, .0005, -TABLE_HEIGHT / 2), new Vector3(sign * TABLE_WIDTH / 2, .0005, TABLE_HEIGHT / 2)],
      [new Vector3(sign * TABLE_WIDTH / 2, noseHeight(spec) + .0005, -TABLE_HEIGHT / 2), new Vector3(sign * TABLE_WIDTH / 2, noseHeight(spec) + .0005, TABLE_HEIGHT / 2)],
    ], sideOrientation: Mesh.DOUBLESIDE }, scene).material = cushionMat;
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const corner = MeshBuilder.CreateGround('cloth-cushion-corner', { width: RAIL_SETBACK, height: RAIL_SETBACK }, scene);
    corner.position.set(sx * (TABLE_WIDTH / 2 + RAIL_SETBACK / 2), .001, sz * (TABLE_HEIGHT / 2 + RAIL_SETBACK / 2));
    corner.material = cushionMat;
  }

  const railMat = new StandardMaterial('rail', scene);
  railMat.diffuseColor = new Color3(.30, .19, .11);
  railMat.specularColor = new Color3(.19, .17, .15);
  railMat.specularPower = 72;
  const capMat = new StandardMaterial('rail-cap', scene);
  capMat.diffuseColor = new Color3(.38, .25, .14);
  capMat.specularColor = new Color3(.27, .27, .25);
  capMat.specularPower = 88;
  const accentMat = new StandardMaterial('frame-accent', scene);
  accentMat.diffuseColor = new Color3(.48, .38, .22);
  accentMat.specularColor = new Color3(.38, .39, .38);
  const frameMat = new StandardMaterial('cabinet', scene);
  frameMat.diffuseColor = new Color3(.16, .11, .08);
  const wood = frameMat;
  const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, mat: StandardMaterial) => {
    const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z); m.material = mat; return m;
  };
  const railThickness = railWidthFor(spec);
  const railDefs: [number, number, number, number][] = [
    [0, -(TABLE_HEIGHT / 2 + RAIL_SETBACK + railThickness / 2), TABLE_WIDTH + (RAIL_SETBACK + railThickness) * 2, railThickness],
    [0, TABLE_HEIGHT / 2 + RAIL_SETBACK + railThickness / 2, TABLE_WIDTH + (RAIL_SETBACK + railThickness) * 2, railThickness],
    [-(TABLE_WIDTH / 2 + RAIL_SETBACK + railThickness / 2), 0, railThickness, TABLE_HEIGHT + RAIL_SETBACK * 2],
    [TABLE_WIDTH / 2 + RAIL_SETBACK + railThickness / 2, 0, railThickness, TABLE_HEIGHT + RAIL_SETBACK * 2],
  ];
  for (const [x, z, w, d] of railDefs) {
    box('rail-core', w, .035, d, x, .0175, z, railMat);
    box('polished-top-rail', w, .010, d, x, .040, z, capMat);
  }
  const outerX = TABLE_WIDTH / 2 + RAIL_SETBACK + railThickness;
  const outerZ = TABLE_HEIGHT / 2 + RAIL_SETBACK + railThickness;
  for (const sign of [-1, 1]) {
    box('long-inlay', outerX * 2, .006, .009, 0, .039, sign * (outerZ - .006), accentMat);
    box('short-inlay', .009, .006, TABLE_HEIGHT + RAIL_SETBACK * 2, sign * (outerX - .006), .039, 0, accentMat);
  }
  const sightMat = new StandardMaterial('pearl-sight', scene);
  sightMat.diffuseColor = new Color3(.82, .78, .64);
  sightMat.emissiveColor = new Color3(.13, .12, .09);
  for (const sign of [-1, 1]) {
    for (let index = 1; index < 8; index++) {
      const sight = box('long-rail-diamond', .010, .0015, .010, -TABLE_WIDTH / 2 + TABLE_WIDTH * index / 8, .046, sign * (TABLE_HEIGHT / 2 + RAIL_SETBACK + railThickness * .56), sightMat);
      sight.rotation.y = Math.PI / 4;
    }
    for (let index = 1; index < 4; index++) {
      const sight = box('short-rail-diamond', .010, .0015, .010, sign * (TABLE_WIDTH / 2 + RAIL_SETBACK + railThickness * .56), .046, -TABLE_HEIGHT / 2 + TABLE_HEIGHT * index / 4, sightMat);
      sight.rotation.y = Math.PI / 4;
    }
  }
  const bedHeight = isMedium ? .16 : .19;
  box('slate-bed-and-frame', outerX * 2 + .024, bedHeight, outerZ * 2 + .024, 0, -.005 - bedHeight / 2, 0, frameMat);
  const apronMat = new StandardMaterial('side-apron', scene);
  apronMat.diffuseColor = new Color3(.11, .075, .055);
  for (const sign of [-1, 1]) {
    box('long-apron', outerX * 2 + .024, .14, .035, 0, -.20, sign * (outerZ + .006), apronMat);
    box('short-apron', .035, .14, outerZ * 2, sign * (outerX + .006), -.20, 0, apronMat);
    box('apron-pinstripe', outerX * 2, .006, .005, 0, -.15, sign * (outerZ + .025), accentMat);
  }
  const footMat = new StandardMaterial('leveling-foot', scene);
  footMat.diffuseColor = isMedium ? new Color3(.34, .36, .35) : new Color3(.22, .28, .33);
  footMat.specularColor = new Color3(.55, .55, .52);
  const supportXs = isMedium ? [-TABLE_WIDTH * .33, TABLE_WIDTH * .33] : [-TABLE_WIDTH * .35, 0, TABLE_WIDTH * .35];
  for (const x of supportXs) for (const z of [-(TABLE_HEIGHT / 2 + .01), TABLE_HEIGHT / 2 + .01]) {
    const support = MeshBuilder.CreateCylinder('tapered-support', {
      height: .47, diameterTop: isMedium ? .30 : .23, diameterBottom: isMedium ? .19 : .16, tessellation: 4,
    }, scene);
    support.position.set(x, -.515, z);
    support.rotation.y = Math.PI / 4;
    support.material = apronMat;
    const foot = MeshBuilder.CreateCylinder('leveling-foot', { height: .03, diameter: isMedium ? .13 : .11, tessellation: 24 }, scene);
    foot.position.set(x, -.765, z);
    foot.material = footMat;
  }
  box('underframe-crossbeam', TABLE_WIDTH * .77, .075, .11, 0, -.41, 0, frameMat);
  const contact = new StandardMaterial('contact-shadow', scene);
  contact.diffuseColor = new Color3(0.08, 0.08, 0.06);
  contact.alpha = 0.18;
  contact.disableLighting = true;
  const shadow = MeshBuilder.CreateGround('table-contact-shadow', {width: TABLE_WIDTH + 0.28, height: TABLE_HEIGHT + 0.28}, scene);
  shadow.position.y = -0.777;
  shadow.material = contact;
  const wall = new StandardMaterial('wall', scene);
  wall.diffuseColor = new Color3(0.42, 0.22, 0.16);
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
    m.specularColor = new Color3(0.95, 0.95, 0.95);
    m.specularPower = 196;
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
  cuePart('leather-tip', 0, .008, .012, .012, new Color3(.12, .25, .31));
  cuePart('ivory-ferrule', .008, .029, .012, .012, new Color3(.88, .86, .75));
  cuePart('light-tapered-shaft', .029, .955, .012, .024, new Color3(.73, .56, .36));
  cuePart('joint-collar', .955, .978, .024, .026, new Color3(.32, .33, .34));
  cuePart('dark-tapered-butt', .978, 1.403, .026, .032, new Color3(.19, .11, .085));
  cuePart('butt-end-ring', 1.403, 1.410, .032, .032, new Color3(.54, .47, .33));
  cuePart('rubber-bumper', 1.410, CUE_INDICATOR_LENGTH, .032, .030, new Color3(.075, .073, .068));

  // A translucent ball-width ribbon shows the simulated initial travel.
  const aimGuide = new TransformNode('approximate-initial-path', scene);
  const ribbonMaterial = new StandardMaterial('trajectory-ribbon-material', scene);
  ribbonMaterial.emissiveColor = new Color3(.84, .94, .82);
  ribbonMaterial.disableLighting = true;
  ribbonMaterial.alpha = .32;
  const ribbon = MeshBuilder.CreateBox('trajectory-ribbon', {width: 1, height: .0007, depth: spec.ballRadius * 1.7}, scene);
  ribbon.material = ribbonMaterial;
  ribbon.isPickable = false;
  ribbon.parent = aimGuide;
  aimGuide.setEnabled(false);

  // A short fade after first contact reveals direction, not a solved path.
  const aimGuideContinuation = new TransformNode('approximate-continuation-path', scene);
  const continuationMaterial = new StandardMaterial('path-continuation-material', scene);
  continuationMaterial.emissiveColor = new Color3(.80, .91, .80);
  continuationMaterial.disableLighting = true;
  continuationMaterial.alpha = .18;
  const continuation = MeshBuilder.CreateBox('path-continuation', {width: 1, height: .0007, depth: spec.ballRadius * 1.1}, scene);
  continuation.material = continuationMaterial;
  continuation.isPickable = false;
  continuation.parent = aimGuideContinuation;
  aimGuideContinuation.setEnabled(false);

  // Faded hint for the OBJECT ball's direction right after a simulated first
  // contact -- a single centerline (not the two-track corridor) since it's a
  // secondary, shorter-lived hint than the cue ball's own path.
  const objectBallGuide = new TransformNode('object-ball-direction-hint', scene);
  const objectBallMaterial = new StandardMaterial('object-ball-guide-material', scene);
  objectBallMaterial.emissiveColor = new Color3(.95, .72, .4);
  objectBallMaterial.disableLighting = true;
  objectBallMaterial.alpha = .4;
  const objectBallStrip = MeshBuilder.CreateBox('object-ball-guide-strip', {width: 1, height: .0007, depth: .006}, scene);
  objectBallStrip.material = objectBallMaterial;
  objectBallStrip.isPickable = false;
  objectBallStrip.parent = objectBallGuide;
  objectBallGuide.setEnabled(false);

  const tearMesh = createClothTearVisual(scene);

  // --- cameras ---
  const topCamera = new ArcRotateCamera('top', TOP_CAMERA_ALPHA, TOP_CAMERA_BETA, spec.id === 'fourball' ? 2.40 : TOP_CAMERA_RADIUS, Vector3.Zero(), scene);
  // The cloth-tear close-up brings the camera within Babylon's default 1 m
  // near plane. Keep the cloth visible instead of clipping through the table.
  topCamera.minZ = 0.01;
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

  scene.activeCamera = topCamera;

  return { babylonEngine, scene, ballMeshes, cueIndicator, aimGuide, aimGuideContinuation, objectBallGuide, tearMesh, topCamera, behindCamera };
}

function placeGuideSegment(mesh: TransformNode, from: { x: number; y: number }, to: { x: number; y: number }): void {
  const dx = to.x - from.x, dz = to.y - from.y;
  mesh.setEnabled(true);
  mesh.position.set((from.x + to.x) / 2, .008, (from.y + to.y) / 2);
  mesh.rotation.y = -Math.atan2(dz, dx);
  mesh.scaling.x = Math.hypot(dx, dz);
}

export function updateInitialGuide(mesh: TransformNode, continuationMesh: TransformNode, objectBallMesh: TransformNode, guide: AimPreview | null): void {
  if (!guide) { mesh.setEnabled(false); continuationMesh.setEnabled(false); objectBallMesh.setEnabled(false); return; }
  placeGuideSegment(mesh, guide.start, guide.end);
  if (guide.cueContinuation) placeGuideSegment(continuationMesh, guide.end, guide.cueContinuation);
  else continuationMesh.setEnabled(false);
  if (guide.objectBallContinuation) placeGuideSegment(objectBallMesh, guide.objectBallContinuation.start, guide.objectBallContinuation.end);
  else objectBallMesh.setEnabled(false);
}

export function projectTablePoint(scene: Scene, canvas: HTMLCanvasElement, x: number, z: number): {x:number; y:number} {
  const viewport = scene.activeCamera!.viewport.toGlobal(canvas.clientWidth, canvas.clientHeight);
  const projected = Vector3.Project(new Vector3(x, .09, z), Matrix.Identity(), scene.getTransformMatrix(), viewport);
  return {x: projected.x, y: projected.y};
}

export function fitTopCamera(camera: ArcRotateCamera, spec: TableSpec, canvas: HTMLCanvasElement): void {
  const aspect = Math.max(.35, canvas.clientWidth / Math.max(1, canvas.clientHeight));
  const portrait = aspect < .9;
  camera.alpha = portrait ? 0 : TOP_CAMERA_ALPHA;
  const base = spec.id === 'fourball' ? 2.40 : TOP_CAMERA_RADIUS;
  const horizontalSize = portrait ? spec.height : spec.width;
  const verticalSize = portrait ? spec.width : spec.height;
  const horizontalRadius = (horizontalSize + .28) / (2 * Math.tan(camera.fov/2) * aspect);
  const verticalRadius = (verticalSize + .28) / (2 * Math.tan(camera.fov/2));
  // Cap raised from 5.5: the larger (UMB) 3-cushion table's diagonal needs a
  // hair more than 5.5 at the narrowest clamped portrait aspect (.35) to
  // avoid cropping the far rail.
  camera.radius = Math.min(6, Math.max(base, horizontalRadius, verticalRadius));
}

export function cueRailClearance(x: number, z: number, angle: number, top: number, side: number, radius: number, spec: TableSpec, frame: ContactFrame = 'normal'): number {
  const dx = Math.cos(angle), dz = Math.sin(angle);
  const tip = cueTipPosition(x, z, angle, top, side, radius, frame);
  const tipX = tip.x, tipZ = tip.z, tipY = tip.y;
  const halfWidth = spec.width / 2 + RAIL_SETBACK;
  const halfHeight = spec.height / 2 + RAIL_SETBACK;
  const railWidth = railWidthFor(spec);
  // Check the tapered shaft against all four wooden rail boxes. Sampling the
  // entire cue also catches diagonal approaches to the corners, for which a
  // single ray-to-boundary calculation leaves the shaft inside the wood.
  const intersects = (tilt: number) => {
    const horizontal = Math.cos(tilt), vertical = Math.sin(tilt);
    for (let d = .002; d <= CUE_INDICATOR_LENGTH + MAX_BACKSWING; d += .002) {
      const px = tipX - dx * d * horizontal;
      const pz = tipZ - dz * d * horizontal;
      const py = tipY + d * vertical;
      const shaftRadius = .006 + .010 * d / CUE_INDICATOR_LENGTH;
      const sideRail = Math.abs(px) + shaftRadius > halfWidth && Math.abs(px) - shaftRadius < halfWidth + railWidth && Math.abs(pz) - shaftRadius < halfHeight + railWidth;
      const endRail = Math.abs(pz) + shaftRadius > halfHeight && Math.abs(pz) - shaftRadius < halfHeight + railWidth && Math.abs(px) - shaftRadius < halfWidth + railWidth;
      if ((sideRail || endRail) && py - shaftRadius < RAIL_HEIGHT + .002 && py + shaftRadius > 0) return true;
      const acrossX = Math.abs(px) + shaftRadius - spec.width / 2;
      const acrossZ = Math.abs(pz) + shaftRadius - spec.height / 2;
      if (acrossX > 0 && Math.abs(px) - shaftRadius < halfWidth && Math.abs(pz) - shaftRadius < spec.height / 2 && py - shaftRadius < cushionHeight(acrossX, spec) + .001) return true;
      if (acrossZ > 0 && Math.abs(pz) - shaftRadius < halfHeight && Math.abs(px) - shaftRadius < spec.width / 2 && py - shaftRadius < cushionHeight(acrossZ, spec) + .001) return true;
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

export interface CuePlacement { angle: number; top: number; side: number }
export interface CueObstacle { id: string; x: number; y: number; height?: number }

/** Signed clearance of the visible cue from wood, cushion and other balls. */
export function cuePlacementMargin(cueBall: CueObstacle, balls: CueObstacle[], placement: CuePlacement, radius: number, spec: TableSpec, frame: ContactFrame): number {
  const {angle, top, side} = placement;
  const railTilt = cueRailClearance(cueBall.x, cueBall.y, angle, top, side, radius, spec, frame);
  // Normal strokes can lift just enough over a rail automatically. Beyond a
  // modest lift, constrain the input instead of showing a steep normal cue.
  const elevation = frame === 'masse' ? 75 * Math.PI / 180 : railTilt;
  const tip = cueTipPosition(cueBall.x, cueBall.y, angle, top, side, radius, frame);
  let margin = (frame === 'masse' ? elevation : 15 * Math.PI / 180) - railTilt;
  const axisX = -Math.cos(angle) * Math.cos(elevation);
  const axisY = Math.sin(elevation);
  const axisZ = -Math.sin(angle) * Math.cos(elevation);
  for (const ball of balls) {
    if (ball.id === cueBall.id) continue;
    const bx = ball.x - tip.x, by = radius + (ball.height ?? 0) - tip.y, bz = ball.y - tip.z;
    const distanceAlongCue = Math.max(0, Math.min(CUE_INDICATOR_LENGTH + MAX_BACKSWING, bx * axisX + by * axisY + bz * axisZ));
    const separation = Math.hypot(bx - axisX * distanceAlongCue, by - axisY * distanceAlongCue, bz - axisZ * distanceAlongCue);
    const shaftRadius = .006 + .010 * distanceAlongCue / CUE_INDICATOR_LENGTH;
    margin = Math.min(margin, separation - radius - shaftRadius - .002);
  }
  return margin;
}

/** Clamp each proposed axis at its first valid boundary; allow retreat from an already constrained pose. */
export function constrainCueMovement(cueBall: CueObstacle, balls: CueObstacle[], previous: CuePlacement, proposed: CuePlacement, radius: number, spec: TableSpec, frame: ContactFrame): CuePlacement {
  const result = {...previous};
  for (const key of ['angle', 'top', 'side'] as const) {
    if (result[key] === proposed[key]) continue;
    const oldMargin = cuePlacementMargin(cueBall, balls, result, radius, spec, frame);
    const candidate = {...result, [key]:proposed[key]};
    const newMargin = cuePlacementMargin(cueBall, balls, candidate, radius, spec, frame);
    if (newMargin >= -1e-4 || (oldMargin < 0 && newMargin > oldMargin + 1e-5)) { result[key] = proposed[key]; continue; }
    if (oldMargin < 0) continue;
    let low = 0, high = 1;
    for (let i = 0; i < 10; i++) {
      const mid = (low + high) / 2;
      const trial = {...result, [key]:previous[key] + (proposed[key] - previous[key]) * mid};
      if (cuePlacementMargin(cueBall, balls, trial, radius, spec, frame) >= 0) low = mid;
      else high = mid;
    }
    result[key] = previous[key] + (proposed[key] - previous[key]) * low;
  }
  return result;
}

export function positionCue(cue: TransformNode, x: number, z: number, angle: number, top: number, side: number, elevation: number, radius: number, stroke = 0, spec: TableSpec = TABLE_SPECS.threecushion, frame: ContactFrame = 'normal'): void {
  const dx = Math.cos(angle), dz = Math.sin(angle);
  const tip = cueTipPosition(x, z, angle, top, side, radius, frame);
  const clearanceKey = `${x}|${z}|${angle}|${top}|${side}|${radius}|${spec.width}`;
  const cached = cueClearanceCache.get(cue);
  const visualElevation = elevation > 0 ? elevation : cached?.key === clearanceKey
    ? cached.tilt : cueRailClearance(x, z, angle, top, side, radius, spec, frame);
  if (elevation === 0 && cached?.key !== clearanceKey) cueClearanceCache.set(cue, { key: clearanceKey, tilt: visualElevation });
  const centreDistance = (CUE_INDICATOR_LENGTH / 2 + stroke) * Math.cos(visualElevation);
  cue.position.set(
    tip.x - dx * centreDistance,
    tip.y + (CUE_INDICATOR_LENGTH / 2 + stroke) * Math.sin(visualElevation),
    tip.z - dz * centreDistance,
  );
  cue.rotation.y = -angle;
  cue.rotation.z = Math.PI / 2 - visualElevation;
}

/** Positions the camera behind the cue ball, looking down the current aim line. */
export function updateBehindCamera(camera: UniversalCamera, cueBallX: number, cueBallY: number, aimAngle: number): void {
  const dirX = Math.cos(aimAngle);
  const dirY = Math.sin(aimAngle);
  camera.position.set(cueBallX - dirX * BEHIND_DISTANCE, BEHIND_HEIGHT, cueBallY - dirY * BEHIND_DISTANCE);
  camera.setTarget(new Vector3(cueBallX + dirX * LOOK_AHEAD_DISTANCE, LOOK_AHEAD_HEIGHT, cueBallY + dirY * LOOK_AHEAD_DISTANCE));
}
