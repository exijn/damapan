const assert=require('node:assert/strict');
require('tsx/cjs');
const {firstContact}=require('../client/src/game/firstContact.ts');
const {createBall,stepPhysics}=require('./dist/game/physics');
const {TABLE_SPECS}=require('./dist/game/tableSpec');
const cue={id:'white',x:-1,y:0};
for(const distance of [.25,1.8]) for(const offset of [0,.015,.03,.05]) {
 const target={id:'red1',x:cue.x+distance,y:offset};
 const prediction=firstContact(cue,[cue,target],0);
 assert.equal(prediction.id,'red1');
 assert.ok(Math.abs(prediction.offset-offset/.0615)<1e-9);
 const a=createBall('white',{x:cue.x,y:cue.y}),b=createBall('red1',{x:target.x,y:target.y});
 a.vel.x=3;
 const events=[];
 for(let i=0;i<1000 && !events.length;i++) stepPhysics([a,b],1/240,i/240,events);
 assert.equal(events[0]?.type,'ball-ball');
 assert.ok(Math.hypot((a.pos.x+b.pos.x)/2-prediction.x,(a.pos.y+b.pos.y)/2-prediction.y)<.015);
}
assert.equal(firstContact(cue,[cue,{id:'red1',x:0,y:.07}],0),null);
assert.equal(firstContact(cue,[cue,{id:'red1',x:-1.2,y:0}],0),null);
assert.equal(firstContact(cue,[cue,{id:'red1',x:0,y:0},{id:'yellow',x:-.5,y:0}],0).id,'yellow');
assert.equal(firstContact(cue,[cue,{id:'red1',x:2,y:0}],0),null);
const centered=firstContact(cue,[cue,{id:'red1',x:0,y:0}],0);
const left=firstContact(cue,[cue,{id:'red1',x:0,y:.04}],0);
const right=firstContact(cue,[cue,{id:'red1',x:0,y:-.04}],0);
assert.equal(centered.offset,0);
assert.ok(left.offset>0 && right.offset<0);
assert.ok(Math.abs(left.offset+right.offset)<1e-9);
for(const spec of Object.values(TABLE_SPECS)) {
 const origin={id:'white',x:-spec.width/2+.20,y:0};
 for(const distance of [.25,1.8]) for(const offset of [0,.02,.05]) {
  const target={id:'red1',x:origin.x+distance,y:offset};
  const expected=firstContact(origin,[origin,target],0,spec);
  assert.equal(expected?.id,'red1');
  assert.ok(Math.abs(expected.offset-offset/(2*spec.ballRadius))<1e-9);
  const a=createBall('white',{x:origin.x,y:0},spec.ballRadius), b=createBall('red1',{x:target.x,y:target.y},spec.ballRadius);
  a.vel.x=3;
  const events=[];
  for(let i=0;i<1200 && !events.length;i++) stepPhysics([a,b],1/240,i/240,events,spec);
  assert.equal(events[0]?.type,'ball-ball');
  assert.ok(Math.hypot((a.pos.x+b.pos.x)/2-expected.x,(a.pos.y+b.pos.y)/2-expected.y)<.015);
 }
}
console.log('PASS: 4-ball/3-cushion near/far first contact vs physics (<15mm), miss, blocker, cushion-first');
