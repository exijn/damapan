const assert=require('node:assert/strict');
require('tsx/cjs');
const {ArcRotateCamera,NullEngine,Scene,UniversalCamera,Vector3}=require('../client/node_modules/@babylonjs/core');
const {fitTopCamera,updateBehindCamera,TOP_CAMERA_ALPHA,TOP_CAMERA_BETA}=require('../client/src/render/sceneSetup.ts');
const {TABLE_SPECS}=require('./dist/game/tableSpec');
const engine=new NullEngine(),scene=new Scene(engine);
for(const spec of Object.values(TABLE_SPECS)) for(const [width,height] of [[1440,900],[1280,720],[390,844]]) {
 const camera=new ArcRotateCamera('top',TOP_CAMERA_ALPHA,TOP_CAMERA_BETA,2.65,Vector3.Zero(),scene);
 fitTopCamera(camera,spec,{clientWidth:width,clientHeight:height});
 assert.ok(camera.radius>=1.5 && camera.radius<=5.5);
 assert.equal(camera.beta,TOP_CAMERA_BETA);
 assert.equal(camera.alpha,width/height<.9?0:TOP_CAMERA_ALPHA);
 const viewWidth=width/height<.9?spec.height:spec.width;
 const viewHeight=width/height<.9?spec.width:spec.height;
 const vertical=2*camera.radius*Math.tan(camera.fov/2);
 assert.ok(vertical>=viewHeight+.27,'play area fits vertically');
 assert.ok(vertical*width/height>=viewWidth+.27,'play area fits horizontally');
 camera.dispose();
}
const behind=new UniversalCamera('behind',Vector3.Zero(),scene);
updateBehindCamera(behind,0,0,0);
assert.ok(behind.position.x<0 && behind.position.y>0);
scene.dispose();engine.dispose();
console.log('PASS: fixed overhead fit at desktop/mobile sizes and behind-cue camera placement');
