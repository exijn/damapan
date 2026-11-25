const assert = require('node:assert/strict');
const { BilliardsEngine } = require('./dist/game/engine');
const { createBall, stepPhysics, isMoving } = require('./dist/game/physics');
const cases = [
  ['center-soft', .15, 0, 0, 'normal'], ['center-medium', .5, 0, 0, 'normal'], ['center-hard', .9, 0, 0, 'normal'],
  ['follow', .5, .65, 0, 'normal'], ['draw', .5, -.65, 0, 'normal'],
  ['left-cushion', .6, 0, -.6, 'normal'], ['right-cushion', .6, 0, .6, 'normal'],
  ['masse', .5, -.4, .5, 'masse'],
];
for (const [name, power, spinTop, spinSide, mode] of cases) {
  const e = new BilliardsEngine('threecushion', {name:'solo',targetScore:50,finishCushionMin:0});
  for(let i=0;i<20000 && e.moving;i++) e.step(1/240);
  // step() reads the opposite-cue ball (yellow) every tick for closest-approach
  // tracking even headless, so it must exist or getBall() throws.
  e.balls = [createBall('white',{x:-1,y:0}), createBall('yellow',{x:1,y:0.5}), createBall('red1',{x:1,y:-0.5})];
  assert.equal(e.shoot({angleRad:0,power,spinTop,spinSide,mode}),true);
  let travel=0, peakDelta=0, previous=Math.hypot(...Object.values(e.balls[0].vel)), steps=0;
  const first=Math.hypot(...Object.values(e.balls[0].vel));
  while(e.moving && steps<10000) {
    const old={...e.balls[0].pos}; e.step(1/240); steps++;
    const b=e.balls[0],speed=Math.hypot(b.vel.x,b.vel.y);
    travel+=Math.hypot(b.pos.x-old.x,b.pos.y-old.y);
    if(b.pos.x > 1.3 || b.pos.x < -1.3 || Math.abs(b.pos.y)>.6) previous=speed;
    else peakDelta=Math.max(peakDelta,Math.abs(speed-previous));
    previous=speed;
  }
  assert.ok(!e.moving && steps<10000);
  assert.ok(Number.isFinite(travel));
  console.log(`${name}: first=${first.toFixed(3)} m/s travel=${travel.toFixed(3)} m stop=(${e.balls[0].pos.x.toFixed(3)},${e.balls[0].pos.y.toFixed(3)}) peak-step-change=${peakDelta.toFixed(3)} m/s`);
}
// A free ball with zero topspin starts in rolling state; no speed cliff at the old threshold.
const b=createBall('white',{x:0,y:0}); b.vel.x=.12; b.angular.z=-b.vel.x/b.radius; b.state='rolling';
let last=.12;
for(let i=0;i<100;i++) {stepPhysics([b],1/240,i/240,[]); const now=Math.hypot(b.vel.x,b.vel.y); assert.ok(now<=last+1e-9 && last-now<.003);last=now;if(!isMoving([b]))break;}
assert.ok(b.orientation[2]<0,'a ball moving right rotates forward around world Z');
console.log('PASS: shot cases settle and low-speed rolling has no abrupt speed drop');
// A spinning cue ball can reverse after losing its forward speed; it must not stop on speed alone.
const draw=createBall('white',{x:0,y:0}); draw.vel.x=.005; draw.angular.z=8; draw.state='sliding';
let reversed=false;
for(let i=0;i<100;i++) { stepPhysics([draw],1/240,i/240,[]); if(draw.vel.x<0) {reversed=true;break;} }
assert.ok(reversed,'backspin survives the momentary zero forward speed');
console.log('PASS: backspin can reverse through zero forward speed');
const fullDraw = new BilliardsEngine('threecushion', {name:'solo',targetScore:50,finishCushionMin:0});
const radius = fullDraw.getBall('white').radius;
// power/distance recalibrated for the corrected (~4m/s full-power) cue-tip
// speed curve -- at the old power:.5/dist:.2 pairing (tuned for the previous
// ~3x-too-fast curve) the cue ball's backspin now fully arrests its forward
// roll before it even reaches the object ball, so there is nothing left to
// draw back with; .5 power over .08m is the equivalent "drawable" shot now.
fullDraw.balls = [createBall('white',{x:-.08,y:0},radius),createBall('red1',{x:0,y:0},radius),createBall('yellow',{x:1,y:0.5},radius)];
assert.equal(fullDraw.shoot({angleRad:0,power:.5,spinTop:-1,spinSide:0,mode:'normal'}),true);
assert.ok(fullDraw.getBall('white').angular.z>0,'full bottom contact starts with reverse rotation');
let contacted=false, drewBack=false;
for(let i=0;i<180 && fullDraw.moving;i++) {
  fullDraw.step(1/240);
  if(fullDraw.getBall('red1').vel.x>0) contacted=true;
  if(contacted && fullDraw.getBall('white').vel.x<0) {drewBack=true;break;}
}
assert.ok(contacted && drewBack,'full draw reverses the cue ball after object-ball contact');
const fullFollow = new BilliardsEngine('threecushion', {name:'solo',targetScore:50,finishCushionMin:0});
assert.equal(fullFollow.shoot({angleRad:0,power:.5,spinTop:1,spinSide:0,mode:'normal'}),true);
assert.ok(fullFollow.getBall('white').angular.z<0,'full top contact starts with forward rotation');
console.log('PASS: shot impact height controls the initial rotation direction');
const yaw=createBall('white',{x:0,y:0});yaw.angular.y=10;
assert.equal(isMoving([yaw]),true);
for(let i=0;i<2000 && isMoving([yaw]);i++)stepPhysics([yaw],1/240,i/240,[]);
assert.equal(isMoving([yaw]),false);
assert.notDeepEqual(yaw.orientation,[0,0,0,1]);
assert.equal(Math.hypot(yaw.vel.x,yaw.vel.y),0);
console.log('PASS: surface markings follow residual vertical spin until it decays');
const guarded = new BilliardsEngine('threecushion', {name:'solo',targetScore:50,finishCushionMin:0});
for(let i=0;i<20000 && guarded.moving;i++) guarded.step(1/240);
assert.equal(guarded.shoot({angleRad:0,power:.5,spinTop:NaN,spinSide:0}),false);
assert.equal(guarded.moving,false);
assert.equal(guarded.shoot({angleRad:0,power:.5,spinTop:100,spinSide:0,mode:'normal',elevation:100}),true);
assert.ok(Math.abs(guarded.getBall('white').angular.z) <= 2.9 * 2.6 / guarded.getBall('white').radius + 1e-9);
console.log('PASS: invalid shot rejected; legacy elevation ignored and spin clamped');
