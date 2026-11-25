const assert = require('node:assert/strict');
require('tsx/cjs');
const { NullEngine, Scene, TransformNode, Vector3 } = require('../client/node_modules/@babylonjs/core');
const { GameControls, CONTROL_MAP } = require('../client/src/render/gameControls.ts');
const { impactMarker, cueTipPosition } = require('../client/src/game/impactPoint.ts');
const { initialTravelGuide, canShowInitialGuide } = require('../client/src/game/initialTravelGuide.ts');
const { TABLE_SPECS } = require('../client/src/game/tableSpec.ts');
const { BilliardsEngine: ClientEngine } = require('../client/src/game/engine.ts');
const { BilliardsEngine: ServerEngine } = require('./src/game/engine.ts');
const clientPhysics = require('../client/src/game/physics.ts');
const serverPhysics = require('./src/game/physics.ts');
const { CUE_INDICATOR_LENGTH, positionCue } = require('../client/src/render/sceneSetup.ts');

global.document = { activeElement:null, querySelector:()=>null, removeEventListener(){} };
global.HTMLElement = class HTMLElement {};
const key = (name) => ({ key:name, repeat:false, ctrlKey:false, metaKey:false, altKey:false, preventDefault(){} });
const renderEngine = new NullEngine(), scene = new Scene(renderEngine), cue = new TransformNode('cue',scene);
const spec = TABLE_SPECS.threecushion;
for (const camera of ['top','behind']) {
  for (const [name,field,sign,axis] of [
    ['w','spinTop',1,'up'],['s','spinTop',-1,'down'],
    ['a','spinSide',-1,'left'],['d','spinSide',1,'right'],
  ]) for (const fine of [false,true]) {
    const controls = new GameControls();
    controls.aimAngle = camera === 'behind' ? -1.4 : .3;
    if (fine) controls.keyDown(key('Shift'),false);
    controls.keyDown(key(name),false);
    controls.keyUp(key(name));controls.tick(true);controls.discard();
    const shot = controls.shotInput();
    assert.equal(Math.sign(shot[field]),sign,`${camera} ${name} shot sign`);
    assert.equal(shot[field === 'spinTop' ? 'spinSide' : 'spinTop'],0);
    const marker = impactMarker(shot.spinTop,shot.spinSide);
    assert.equal(Math.sign(marker.left-50),axis==='left'?-1:axis==='right'?1:0,`${camera} ${name} marker horizontal`);
    assert.equal(Math.sign(marker.top-50),axis==='up'?-1:axis==='down'?1:0,`${camera} ${name} marker vertical`);
    const expected=cueTipPosition(0,0,shot.angleRad,shot.spinTop,shot.spinSide,spec.ballRadius);
    positionCue(cue,0,0,shot.angleRad,shot.spinTop,shot.spinSide,0,spec.ballRadius,0,spec);
    cue.computeWorldMatrix(true);
    const actual=Vector3.TransformCoordinates(new Vector3(0,-CUE_INDICATOR_LENGTH/2,0),cue.getWorldMatrix());
    assert.ok(actual.subtract(new Vector3(expected.x,expected.y,expected.z)).length()<1e-5,`${camera} ${name} tip alignment`);
    for (const Engine of [ClientEngine,ServerEngine]) {
      const game = new Engine('threecushion',{name:'tester',targetScore:10,finishCushionMin:0});
      assert.ok(game.shoot(shot));
      const ball=game.getBall(game.getCurrentPlayer().cueBallId);
      assert.equal(Math.sign(ball.spin[field === 'spinTop'?'top':'side']),sign,`${camera} ${name} engine spin`);
      if (field === 'spinSide') assert.equal(Math.sign(ball.angular.y),-sign,`${camera} ${name} vertical angular sign from contact cross product`);
    }
    if (fine) {
      const coarse = new GameControls();coarse.keyDown(key(name),false);coarse.keyUp(key(name));coarse.tick(true);
      assert.ok(Math.abs(shot[field])<Math.abs(coarse.shotInput()[field]),`${name} precision`);
    }
  }
}

const cameraControls = new GameControls();
const before=cameraControls.shotInput();
assert.equal(cameraControls.keyDown(key('c'),false),'cycle');
assert.deepEqual(cameraControls.shotInput(),before,'camera preset must not change shot input');
assert.match(JSON.stringify(CONTROL_MAP.aim),/당점/);

const cueBall={id:'white',x:0,y:0};
const ball={id:'red1',x:.4,y:0};
const hit=initialTravelGuide(cueBall,[cueBall,ball],0,spec);
assert.equal(hit.first,'ball');assert.ok(Math.abs(hit.end.x-(.4-2*spec.ballRadius))<1e-9);
assert.equal(hit.continuation,null,'no continuation guessed past a ball contact');
const blocked=initialTravelGuide(cueBall,[cueBall,{id:'yellow',x:.2,y:0},ball],0,spec);
assert.equal(blocked.first,'ball');assert.ok(blocked.end.x<hit.end.x,'first ball blocks later ball');
const rail=initialTravelGuide({id:'white',x:spec.width/2-spec.ballRadius-.05,y:0},[],0,spec);
assert.equal(rail.first,'rail');assert.ok(Math.abs(rail.end.x-(spec.width/2-spec.ballRadius))<1e-9);
assert.ok(rail.continuation && rail.continuation.x<rail.end.x,'reflects back from the rail it hit');
const open=initialTravelGuide(cueBall,[],0,spec);
assert.equal(open.first,'rail',`default reach must extend to the actual rail, not an arbitrary preview cap`);
assert.ok(Math.abs(open.end.x-(spec.width/2-spec.ballRadius))<1e-9);
const limit=initialTravelGuide(cueBall,[],0,spec,.5);assert.equal(limit.first,'limit');assert.ok(limit.end.x<=.5+1e-9);
for (const physics of [clientPhysics,serverPhysics]) for (const side of [-1,1]) for (const railCase of [
  {name:'right',pos:{x:spec.width/2-spec.ballRadius-.001,y:0},vel:{x:1,y:0},axis:'y',sign:1},
  {name:'left',pos:{x:-spec.width/2+spec.ballRadius+.001,y:0},vel:{x:-1,y:0},axis:'y',sign:-1},
  {name:'bottom',pos:{x:0,y:spec.height/2-spec.ballRadius-.001},vel:{x:0,y:1},axis:'x',sign:-1},
  {name:'top',pos:{x:0,y:-spec.height/2+spec.ballRadius+.001},vel:{x:0,y:-1},axis:'x',sign:1},
]) {
  const ball=physics.createBall('white',railCase.pos,spec.ballRadius);
  ball.vel=railCase.vel;ball.angular.y=side*20;
  physics.stepPhysics([ball],1/240,0,[],spec);
  assert.equal(Math.sign(ball.vel[railCase.axis]),side*railCase.sign,`${railCase.name} spin friction sign`);
}
const allowed={currentTurn:true,stationary:true,inputAvailable:true,aimMode:true,normalShot:true,pendingShot:false};
assert.equal(canShowInitialGuide(allowed),true);
for (const field of Object.keys(allowed)) assert.equal(canShowInitialGuide({...allowed,[field]:!allowed[field]}),false,`${field} hides guide`);
scene.dispose();renderEngine.dispose();
console.log('PASS: W/A/S/D marker, cue tip, client/server spin and cushion deflection, preset invariance, guide');
