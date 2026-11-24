const assert=require('node:assert/strict');
require('tsx/cjs');
const {NullEngine,Scene,TransformNode,Vector3}=require('../client/node_modules/@babylonjs/core');
const {CUE_INDICATOR_LENGTH,positionCue}=require('../client/src/render/sceneSetup.ts');
const engine=new NullEngine(), scene=new Scene(engine), cue=new TransformNode('test-cue',scene);
const radius=.03275;
for(const [angle,top,side,elevation] of [[0,0,0,0],[1.2,1,0,75*Math.PI/180],[-.7,-1,0,75*Math.PI/180],[2.3,.8,-.6,.2],[.4,1,1,.1]]) {
 positionCue(cue,.3,-.2,angle,top,side,elevation,radius);
 cue.computeWorldMatrix(true);
 const tip=Vector3.TransformCoordinates(new Vector3(0,-CUE_INDICATOR_LENGTH/2,0),cue.getWorldMatrix());
 const fromBall=tip.subtract(new Vector3(.3,radius,-.2));
 assert.ok(Math.abs(fromBall.length()-radius)<.007,'tip must sit at selected ball surface');
 assert.ok(tip.y>.004,'tip must remain above cloth');
}
positionCue(cue,.3,-.2,0,0,0,0,radius,.08);
cue.computeWorldMatrix(true);
const withdrawn=Vector3.TransformCoordinates(new Vector3(0,-CUE_INDICATOR_LENGTH/2,0),cue.getWorldMatrix());
assert.ok(withdrawn.x<.3-radius-.07,'backswing must pull tip away from cue ball');
scene.dispose();engine.dispose();
console.log('PASS: cue tip reaches selected ball surface and backswing withdraws it');
