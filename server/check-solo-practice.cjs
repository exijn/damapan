const assert=require('node:assert/strict');
const {BilliardsEngine}=require('./dist/game/engine');
const {createBall}=require('./dist/game/physics');
const {TABLE_SPECS}=require('./dist/game/tableSpec');
const {PracticeSessions}=require('./dist/practice/PracticeSessions');

const config={name:'Solo',targetScore:15,finishCushionMin:1};
const shot={angleRad:0,power:.25,spinTop:0,spinSide:0,mode:'normal'};
const settle=engine=>{for(let i=0;i<16000&&engine.moving;i++)engine.step(1/240);assert.equal(engine.moving,false);};
const place=(engine,positions)=>{
 const spec=TABLE_SPECS[engine.mode];
 engine.balls=Object.entries(positions).map(([id,pos])=>createBall(id,pos,spec.ballRadius));
};

for(const [start,other] of [['white','yellow'],['yellow','white']]) {
 const engine=new BilliardsEngine('fourball',config);settle(engine);
 engine.players[0].cueBallId=start;
 place(engine,{[start]:{x:-.4,y:0},[other]:{x:0,y:0},red1:{x:.65,y:.3},red2:{x:.8,y:-.3}});
 const balls=engine.balls,score=engine.players[0].score;
 assert.equal(engine.shoot(shot),true);assert.equal(engine.canShoot(),false);
 settle(engine);
 assert.equal(engine.lastOutcome.kind,'foul');
 assert.equal(engine.players.length,1);
 assert.equal(engine.players[0].cueBallId,other);
 assert.equal(engine.players[0].score,score);
 assert.equal(engine.balls,balls,'foul does not reset the layout');
 assert.equal(engine.canShoot(),true);
 console.log('PASS: four-ball practice foul swaps '+start+' to '+other+' only after settling');
}

for(const mode of ['fourball','threecushion']) {
 const engine=new BilliardsEngine(mode,config);settle(engine);
 place(engine,mode==='fourball'
  ? {white:{x:-.4,y:0},yellow:{x:0,y:.4},red1:{x:.5,y:.4},red2:{x:.5,y:-.4}}
  : {white:{x:-.4,y:0},yellow:{x:0,y:.4},red1:{x:.5,y:-.4}});
 assert.equal(engine.shoot(shot),true);settle(engine);
 assert.equal(engine.lastOutcome.kind,'miss');
 assert.equal(engine.players[0].cueBallId,'yellow','a failed attempt swaps the practice cue ball even though it is not classified as a foul');
 console.log('PASS: '+mode+' practice miss is not classified as a foul, but still swaps the practice cue ball');
}

let rolls=0;
const sessions=new PracticeSessions(()=>{rolls++;return 0;});
const sessionId=sessions.start();
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
assert.deepEqual(sessions.shoot(sessionId,id(1),shot),{tear:false});
assert.equal(rolls,0,'ordinary shot never draws');
assert.throws(()=>sessions.shoot(sessionId,id(2),{...shot,power:2,mode:'masse'}));
assert.equal(rolls,0,'invalid shot never draws');
const masse={...shot,mode:'masse'};
assert.deepEqual(sessions.shoot(sessionId,id(3),masse),{tear:true});
assert.deepEqual(sessions.shoot(sessionId,id(3),masse),{tear:true});
assert.equal(rolls,1,'same shot is drawn once');
assert.throws(()=>sessions.shoot(sessionId,id(4),masse));
const practice=new BilliardsEngine('threecushion',config);
assert.equal(practice.shoot(masse,true),true);
assert.equal(practice.practiceResult.reason,'cloth-tear');
assert.equal(practice.result,null,'no multiplayer result or opponent');
assert.equal(practice.canShoot(),false);
assert.equal(new BilliardsEngine('threecushion',config).practiceResult,null,'retry starts clean');
assert.notEqual(sessions.start(),sessionId,'retry receives a fresh server session');
console.log('PASS: server massé roll is once per accepted solo shot; tear ends only solo session');
