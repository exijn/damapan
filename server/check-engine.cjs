const assert = require('node:assert/strict');
const { BilliardsEngine } = require('./dist/game/engine');
const config = i => ({name: `Player ${i}`, targetScore: 15, finishCushionMin: 1});
const settle = e => { for(let i=0;i<20000 && e.moving;i++) e.step(1/240); assert.equal(e.moving,false); };
const hit = (a,b,t=0) => ({type:'ball-ball',a,b,t});
for(const mode of ['fourball','threecushion']) {
 const e = new BilliardsEngine(mode,config(0),config(1),[config(2),config(3)]);
 settle(e);
 for(const index of [0,2]) {
  e.turnIndex=index;
  e.events=mode==='fourball' ? [hit('white','red1'),hit('white','red2')] : [0,1,2].map(t=>({type:'cushion',ball:'white',rail:'left',t})).concat([hit('white','yellow',3),hit('white','red1',4)]);
  e.resolveShot();
  assert.equal(e.players[index].score,1); assert.equal(e.turnIndex,index);
 }
 assert.deepEqual(e.players.map(p=>p.score),[1,0,1,0]);
 e.turnIndex=3; e.events=[]; e.resolveShot(); assert.equal(e.turnIndex,0);
 const practice = new BilliardsEngine(mode,config(0)); settle(practice);
 practice.events=[hit('white','yellow')]; practice.resolveShot();
 assert.equal(practice.turnIndex,0); assert.equal(practice.players.length,1);
 assert.equal(practice.players[0].cueBallId, 'yellow', 'solo non-scoring attempt (foul or miss) swaps the practice cue ball in both modes');
 assert.equal(practice.players[0].score,0);
 practice.shoot({angleRad:0.7,power:0.3,spinTop:0.5,spinSide:0.4}); settle(practice);
 for(const b of practice.balls) assert.ok(Math.abs(Math.hypot(...b.orientation)-1)<1e-9);
}
const normalWin=new BilliardsEngine('fourball',{name:'winner',targetScore:1,finishCushionMin:0},{name:'opponent',targetScore:1,finishCushionMin:0});
settle(normalWin);
normalWin.events=[hit('white','red1'),hit('white','red2')];
normalWin.resolveShot();
assert.equal(normalWin.result.reason,'target-score');
assert.equal(normalWin.result.winnerIndex,0);
const fixedResult=JSON.stringify(normalWin.result);
normalWin.forfeitPlayer(0,'quit');
assert.equal(JSON.stringify(normalWin.result),fixedResult);
console.log('PASS: 3/4-ball scoring, shared-cue scores, solo rules, normal result finality, rotation');
