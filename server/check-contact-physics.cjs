const assert = require('node:assert/strict');
const {createBall,stepPhysics} = require('./dist/game/physics');
const {TABLE_SPECS} = require('./dist/game/tableSpec');
const {PHYSICS,PHYSICS_DT} = require('./dist/game/constants');
const dt = PHYSICS_DT;
const spec = TABLE_SPECS.threecushion;

for (const [name, spin, side] of [['center',0,0],['follow',.7,0],['draw',-.7,0],['side',0,.8]]) {
  const cue=createBall('white',{x:-.25,y:0},spec.ballRadius);
  const target=createBall('red1',{x:.03,y:0},spec.ballRadius);
  cue.vel.x=2;
  cue.angular.z=-2/spec.ballRadius*(1+.7*spin);
  cue.angular.y=side*2/spec.ballRadius*.45;
  cue.state='sliding';
  let contact=null;
  for(let i=0;i<300;i++) {
    const before={cue:{...cue.vel},target:{...target.vel},angular:{...cue.angular}};
    const events=[]; stepPhysics([cue,target],dt,i*dt,events,spec);
    if(events.some(event=>event.type==='ball-ball')) {contact={before,after:{cue:{...cue.vel},target:{...target.vel},angular:{...cue.angular}}};break;}
  }
  assert.ok(contact, `${name}: ball contact`);
  const momentumBefore=contact.before.cue.x+contact.before.target.x;
  const momentumAfter=contact.after.cue.x+contact.after.target.x;
  assert.ok(Math.abs(momentumAfter-momentumBefore)<.02,`${name}: impact preserves linear momentum`);
  assert.ok(contact.after.target.x>1.4,`${name}: object ball receives normal speed`);
  console.log(name+' ball contact',JSON.stringify(contact));
}

for(const [name,normal,tangential,spin] of [['shallow',.08,.4,70],['strong',2,.4,70],['reverse-spin',1,-.3,-70]]) {
  const ball=createBall('white',{x:spec.width/2-spec.ballRadius-.000001,y:0},spec.ballRadius);
  ball.vel={x:normal,y:tangential};ball.angular.y=spin;ball.state='sliding';
  const events=[]; const before={...ball.vel};
  stepPhysics([ball],dt,0,events,spec);
  assert.ok(events.some(event=>event.type==='cushion'));
  const changed=ball.vel.y-before.y;
  const sine=(spec.cushionNoseHeight-spec.ballRadius)/spec.ballRadius;
  const cap=PHYSICS.cushionSlidingFriction*2*normal*(1+sine)+.01;
  assert.ok(Math.abs(changed)<=cap,`${name}: tangential impulse bounded by normal contact`);
  assert.ok(Math.sign(ball.vel.x)===-1,`${name}: normal rebound`);
  console.log(name+' cushion',JSON.stringify({before,after:ball.vel,spinBefore:spin,spinAfter:ball.angular.y}));
}
console.log('PASS: representative contacts preserve momentum and limit grazing spin impulse');
