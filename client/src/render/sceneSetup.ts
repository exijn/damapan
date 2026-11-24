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
  UniversalCamera,
  Vector3,
} from '@babylonjs/core';
import { BALL_RADIUS, TABLE_HEIGHT, TABLE_WIDTH } from '../game/constants';

export const CUE_INDICATOR_LENGTH = 0.65;

export const TOP_CAMERA_ALPHA = Math.PI / 2;
export const TOP_CAMERA_BETA = 0.32;
export const TOP_CAMERA_RADIUS = 2.35;

// how far behind/above the cue ball the camera sits, and how far down the
// aim line it looks — kept modest so it rarely ends up outside the rails
const BEHIND_DISTANCE = 0.34;
const BEHIND_HEIGHT = 0.19;
const LOOK_AHEAD_DISTANCE = 1.0;
const LOOK_AHEAD_HEIGHT = 0.05;

export interface TableScene {
  babylonEngine: Engine;
  scene: Scene;
  ballMeshes: Map<string, Mesh>;
  cueIndicator: Mesh;
  contactMarker: Mesh;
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
export function buildTableScene(canvas: HTMLCanvasElement, ballIds: string[]): TableScene {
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
  const railHeight = 0.045;
  const railThickness = 0.07;
  const railDefs: [number, number, number, number][] = [
    [0, -(TABLE_HEIGHT / 2 + railThickness / 2), TABLE_WIDTH + railThickness * 2, railThickness],
    [0, TABLE_HEIGHT / 2 + railThickness / 2, TABLE_WIDTH + railThickness * 2, railThickness],
    [-(TABLE_WIDTH / 2 + railThickness / 2), 0, railThickness, TABLE_HEIGHT],
    [TABLE_WIDTH / 2 + railThickness / 2, 0, railThickness, TABLE_HEIGHT],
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
  box('back-wall', 12, 3.6, 0.12, 0, 1, -5, wall);
  box('side-wall', 0.12, 3.6, 12, -5, 1, 0, wall);
  box('bench', 2, 0.15, 0.45, 2.5, -0.28, -4.4, wood);
  box('bench-back', 2, 0.65, 0.10, 2.5, 0, -4.6, wood);
  for (let i = 0; i < 5; i++) box('rack-cue', 0.018, 1.25, 0.018, -1 + i * 0.12, 0, -4.85, wood);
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

  // --- cue direction indicator ---
  const cueMat = new StandardMaterial('cue', scene);
  cueMat.diffuseColor = new Color3(0.92, 0.88, 0.7);
  cueMat.emissiveColor = new Color3(0.35, 0.3, 0.18);
  const cueIndicator = MeshBuilder.CreateCylinder(
    'cueIndicator',
    { height: CUE_INDICATOR_LENGTH, diameterTop: 0.003, diameterBottom: 0.009, tessellation: 8 },
    scene,
  );
  cueIndicator.material = cueMat;

  const contactMarker = MeshBuilder.CreateSphere('first-contact', {diameter: 0.012, segments: 8}, scene);
  const contactMaterial = new StandardMaterial('first-contact-material', scene);
  contactMaterial.emissiveColor = new Color3(0.3, 0.95, 1);
  contactMarker.material = contactMaterial;
  contactMarker.setEnabled(false);
  // --- cameras ---
  const topCamera = new ArcRotateCamera('top', TOP_CAMERA_ALPHA, TOP_CAMERA_BETA, TOP_CAMERA_RADIUS, Vector3.Zero(), scene);
  topCamera.lowerRadiusLimit = 1.5;
  topCamera.upperRadiusLimit = 3.8;
  topCamera.lowerBetaLimit = 0.05;
  topCamera.upperBetaLimit = 0.9;

  // driven entirely from code each frame (never user-controlled) — see updateBehindCamera()
  const behindCamera = new UniversalCamera('behind', new Vector3(0, BEHIND_HEIGHT, -0.5), scene);
  // default minZ (1) clips everything at this close range — the whole table sat inside the near plane
  behindCamera.minZ = 0.02;

  scene.activeCamera = topCamera;
  topCamera.attachControl(canvas, true);

  return { babylonEngine, scene, ballMeshes, cueIndicator, contactMarker, topCamera, behindCamera };
}

/** Positions the camera behind the cue ball, looking down the current aim line. */
export function updateBehindCamera(camera: UniversalCamera, cueBallX: number, cueBallY: number, aimAngle: number): void {
  const dirX = Math.cos(aimAngle);
  const dirY = Math.sin(aimAngle);
  camera.position.set(cueBallX - dirX * BEHIND_DISTANCE, BEHIND_HEIGHT, cueBallY - dirY * BEHIND_DISTANCE);
  camera.setTarget(new Vector3(cueBallX + dirX * LOOK_AHEAD_DISTANCE, LOOK_AHEAD_HEIGHT, cueBallY + dirY * LOOK_AHEAD_DISTANCE));
}
