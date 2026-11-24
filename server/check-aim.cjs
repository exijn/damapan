const assert=require('node:assert/strict');
const {firstContact}=require('../.git/aim-check/firstContact.js');
const {createBall,stepPhysics}=require('./dist/game/physics');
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
console.log('PASS: near/far contact vs physics (<15mm), miss, behind, blocker, cushion-first');
