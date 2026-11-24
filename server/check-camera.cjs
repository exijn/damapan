const assert=require('node:assert/strict');
require('tsx/cjs');
const {ArcRotateCamera,NullEngine,Scene,Vector3}=require('../client/node_modules/@babylonjs/core');
const {moveFreeCamera,resetFreeCamera}=require('../client/src/render/sceneSetup.ts');
const {TABLE_SPECS}=require('./dist/game/tableSpec');
const engine=new NullEngine(),scene=new Scene(engine);
for(const spec of Object.values(TABLE_SPECS)) {
 const camera=new ArcRotateCamera('test',1.1,.72,spec.width+.70,Vector3.Zero(),scene);
 camera.lowerRadiusLimit=spec.width*.72;camera.upperRadiusLimit=spec.width*1.75;
 moveFreeCamera(camera,{seconds:key=>key==='arrowright'||key==='arrowup'||key==='d'||key==='s'?30:0,has:()=>false},spec);
 assert.ok(camera.beta<=1.20 && camera.radius<=spec.width*1.75);
 assert.ok(Math.abs(camera.target.x)<=spec.width*.42 && Math.abs(camera.target.z)<=spec.height*.42);
 for(let alpha=0;alpha<Math.PI*2;alpha+=Math.PI/12) for(const beta of [.18,1.20]) {
  camera.alpha=alpha;camera.beta=beta;camera.radius=spec.width*1.75;
  camera.setTarget(new Vector3(-spec.width*.42,0,-spec.height*.42));
  camera.getViewMatrix(true);
  assert.ok(camera.position.x>-6.44 && camera.position.z>-6.44,'camera must stay on room side of walls');
 }
 resetFreeCamera(camera,spec);
 assert.equal(camera.radius,spec.width+.70);
 camera.dispose();
}
scene.dispose();engine.dispose();
console.log('PASS: 4-ball/3-cushion camera limits, wall clearance, and reset');
