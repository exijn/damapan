const assert=require('node:assert/strict');
require('tsx/cjs');
const {NullEngine,Scene,TransformNode,Vector3}=require('../client/node_modules/@babylonjs/core');
const {CUE_INDICATOR_LENGTH,RAIL_SETBACK,positionCue,cueRailClearance}=require('../client/src/render/sceneSetup.ts');
const {TABLE_SPECS}=require('../client/src/game/tableSpec.ts');
const engine=new NullEngine(), scene=new Scene(engine), cue=new TransformNode('test-cue',scene);
const radius=.03275;
for(const [angle,top,side,elevation] of [[0,0,0,0],[1.2,1,0,75*Math.PI/180],[-.7,-1,0,75*Math.PI/180],[2.3,.8,-.6,.2],[.4,1,1,.1]]) {
 positionCue(cue,.3,-.2,angle,top,side,elevation,radius,0,TABLE_SPECS.threecushion,elevation ? 'masse' : 'normal');
 cue.computeWorldMatrix(true);
 const tip=Vector3.TransformCoordinates(new Vector3(0,-CUE_INDICATOR_LENGTH/2,0),cue.getWorldMatrix());
 const fromBall=tip.subtract(new Vector3(.3,radius,-.2));
 assert.ok(Math.abs(fromBall.length()-radius)<1e-5,'tip must sit at selected ball surface');
 assert.ok(tip.y>.004,'tip must remain above cloth');
}
positionCue(cue,.3,-.2,0,0,0,0,radius,.08);
cue.computeWorldMatrix(true);
const withdrawn=Vector3.TransformCoordinates(new Vector3(0,-CUE_INDICATOR_LENGTH/2,0),cue.getWorldMatrix());
assert.ok(withdrawn.x<.3-radius-.07,'backswing must pull tip away from cue ball');
for (const spec of Object.values(TABLE_SPECS)) for (const gap of [0,.005,.01,.02,.04,.08,.2]) {
 const r=spec.ballRadius, w=spec.width/2, h=spec.height/2;
 for (const [name,x,z,angle] of [
  ['left',-w+r+gap,0,0],['right',w-r-gap,0,Math.PI],
  ['near',0,-h+r+gap,Math.PI/2],['far',0,h-r-gap,-Math.PI/2],
  ['corner-a',-w+r+gap,-h+r+gap,Math.PI/4],
  ['corner-b',w-r-gap,-h+r+gap,3*Math.PI/4],
  ['corner-c',w-r-gap,h-r-gap,-3*Math.PI/4],
  ['corner-d',-w+r+gap,h-r-gap,-Math.PI/4],
 ]) for (const top of [-1,-.7,0,.7,1]) for (const side of [-1,0,1]) for (const shotElevation of [0,75*Math.PI/180]) {
  const elevation=cueRailClearance(x,z,angle,top,side,r,spec);
  for (const stroke of [0,.08]) {
   positionCue(cue,x,z,angle,top,side,shotElevation,r,stroke,spec,shotElevation ? 'masse' : 'normal');
   cue.computeWorldMatrix(true);
   const pose=cue.getWorldMatrix();
   if (stroke === 0) {
    const rawTop=top*r*.76,rawSide=side*r*.76, fit=Math.min(1,r*.82/Math.hypot(rawTop,rawSide));
    const contactTop=rawTop*fit,contactSide=rawSide*fit;
    const depth=Math.sqrt(r*r-contactTop*contactTop-contactSide*contactSide);
    const expected=shotElevation
      ? new Vector3(x+contactSide,r+depth,z-contactTop)
      : new Vector3(x-Math.cos(angle)*depth+Math.sin(angle)*contactSide,r+contactTop,z-Math.sin(angle)*depth-Math.cos(angle)*contactSide);
    const actual=Vector3.TransformCoordinates(new Vector3(0,-CUE_INDICATOR_LENGTH/2,0),pose);
    assert.ok(actual.subtract(expected).length()<1e-5,'cue tip must stay at selected impact point');
    if (shotElevation) assert.ok(Math.abs(cue.rotation.z-(Math.PI/2-shotElevation))<1e-6,'massé angle stays fixed');
   }
   for(let d=.002;d<CUE_INDICATOR_LENGTH;d+=.002) {
    const p=Vector3.TransformCoordinates(new Vector3(0,d-CUE_INDICATOR_LENGTH/2,0),pose);
    const shaftRadius=.006+.010*d/CUE_INDICATOR_LENGTH;
    const hit=(Math.abs(p.x)+shaftRadius>w+RAIL_SETBACK && Math.abs(p.x)-shaftRadius<w+RAIL_SETBACK+.07 && Math.abs(p.z)-shaftRadius<h+RAIL_SETBACK+.07) ||
      (Math.abs(p.z)+shaftRadius>h+RAIL_SETBACK && Math.abs(p.z)-shaftRadius<h+RAIL_SETBACK+.07 && Math.abs(p.x)-shaftRadius<w+RAIL_SETBACK+.07);
    if(hit && p.y-shaftRadius<.045 && p.y+shaftRadius>0) throw new Error(`${spec.width} ${name} gap ${gap} top ${top} side ${side} massé ${shotElevation>0} stroke ${stroke} cue crosses rail at ${d.toFixed(3)}m, ${Math.round(elevation*180/Math.PI)} deg`);
    const cushionX=Math.abs(p.x)+shaftRadius-w,cushionZ=Math.abs(p.z)+shaftRadius-h;
    if(cushionX>0 && cushionX<RAIL_SETBACK && Math.abs(p.z)-shaftRadius<h && p.y-shaftRadius<.034*(cushionX/RAIL_SETBACK)**5+.0005 && p.y+shaftRadius>0)
      throw new Error(`${spec.width} ${name} gap ${gap} top ${top} side ${side} massé ${shotElevation>0} stroke ${stroke} cue crosses long cushion at ${d.toFixed(3)}m`);
    if(cushionZ>0 && cushionZ<RAIL_SETBACK && Math.abs(p.x)-shaftRadius<w && p.y-shaftRadius<.034*(cushionZ/RAIL_SETBACK)**5+.0005 && p.y+shaftRadius>0)
      throw new Error(`${spec.width} ${name} gap ${gap} top ${top} side ${side} massé ${shotElevation>0} stroke ${stroke} cue crosses short cushion at ${d.toFixed(3)}m`);
   }
  }
 }
}
scene.dispose();engine.dispose();
console.log('PASS: cue tip, fixed massé angle, and rail clearance for both modes, four sides and corners');
