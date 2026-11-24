const assert = require('node:assert/strict');
const { BilliardsEngine } = require('./dist/game/engine');
const { BilliardsRoom } = require('./dist/rooms/BilliardsRoom');
const { TABLE_SPECS, ballBounds } = require('./dist/game/tableSpec');

const dig = {angleRad:0,power:.6,spinTop:-.8,spinSide:0,mode:'masse'};
const ordinary = {...dig,mode:'normal'};
const legacyHeight = {...ordinary,elevation:75};
const fake = () => ({OPEN:1,readyState:1,messages:[],send(raw){this.messages.push(JSON.parse(raw));}});
const settle = engine => {for(let i=0;i<20000 && engine.moving;i++) engine.step(1/240);assert.equal(engine.moving,false);};

for (const [mode, spec] of Object.entries(TABLE_SPECS)) {
 const engine = new BilliardsEngine(mode,{name:'solo',targetScore:15,finishCushionMin:1});
 assert.equal(engine.balls.length, mode==='fourball'?4:3);
 assert.ok(engine.balls.every(b=>b.radius===spec.ballRadius));
 const bounds=ballBounds(spec);
 assert.ok(engine.balls.every(b=>b.pos.x>=bounds.minX && b.pos.x<=bounds.maxX && b.pos.y>=bounds.minY && b.pos.y<=bounds.maxY));
 if(mode==='fourball') {
  assert.ok(engine.balls.every(b=>Math.hypot(b.vel.x,b.vel.y)>0));
  assert.ok(engine.balls[0].pos.x<0 && engine.balls[1].pos.x<0 && engine.balls[2].pos.x>0 && engine.balls[3].pos.x>0);
  for(let i=0;i<4;i++) for(let j=i+1;j<4;j++) assert.ok(Math.hypot(engine.balls[i].pos.x-engine.balls[j].pos.x,engine.balls[i].pos.y-engine.balls[j].pos.y)>2*spec.ballRadius);
 }
 settle(engine);
 assert.equal(engine.players[0].score,0);
 assert.equal(engine.lastOutcome,null);
 assert.equal(BilliardsEngine.isDigShot(ordinary),false);
 assert.equal(BilliardsEngine.isDigShot(legacyHeight),false);
 assert.equal(BilliardsEngine.isDigShot(dig),true);
}

const setup = count => {
 let draws=0;
 const room=new BilliardsRoom('TESTRM',()=>{draws++;return 0;});
 const ids=Array.from({length:count},(_,i)=>`p${i}`);
 const sockets=ids.map(fake);
 room.startSimLoop=()=>{const engine=room.engine;settle(engine);if(engine.result)room.phase='finished';room.broadcastSnapshot();};
 ids.forEach((id,i)=>room.join(id,sockets[i],`P${i}`));
 room.handleMessage(ids[0],{type:'setConfig',mode:'fourball',targetScores:Array(count).fill(15),finishCushionMins:Array(count).fill(1),capacity:count});
 ids.forEach(id=>room.handleMessage(id,{type:'ready',ready:true}));
 assert.equal(room.phase,'playing');
 room.startDeadline();
 return {room,ids,sockets,draws:()=>draws};
};

for (const count of [2,3,4]) {
 const {room,ids,sockets,draws}=setup(count);
 room.handleMessage(ids[0],{type:'shoot',shotId:'normal',input:ordinary});
 assert.equal(draws(),0);
 settle(room.engine);
 room.engine.turnIndex=0;
 const scoreBeforeTear=room.engine.players[0].score;
 if(count>2) room.engine.players[2].score=3;
 room.handleMessage(ids[0],{type:'shoot',shotId:'invalid',input:{...dig,power:NaN}});
 assert.equal(draws(),0);
 room.handleMessage(ids[0],{type:'shoot',shotId:'out-of-range',input:{...dig,power:2}});
 room.handleMessage(ids[0],{type:'shoot',input:dig});
 assert.equal(draws(),0);
 room.handleMessage(ids[0],{type:'shoot',shotId:'dig',input:dig});
 assert.equal(draws(),1);
 assert.equal(room.engine.players[0].forfeited,true);
 assert.equal(room.engine.players[0].score,scoreBeforeTear);
 assert.ok(room.engine.tear);
 room.handleMessage(ids[0],{type:'shoot',shotId:'dig',input:dig});
 assert.equal(draws(),1);
 if(count>2) assert.equal(room.engine.turnIndex,1);
 assert.ok(sockets.every(ws=>ws.messages.at(-1).data.tear?.serial===room.engine.tear.serial));
 if(count===2) {
  assert.equal(room.phase,'finished'); assert.equal(room.engine.result.reason,'cloth-tear'); assert.equal(room.engine.result.winnerIndex,1);
  const sameResult=JSON.stringify(room.engine.result);
  const resumed=fake();
  assert.equal(room.resume(ids[0],resumed),true);
  assert.equal(JSON.stringify(resumed.messages.at(-1).data.result),sameResult);
  room.handleMessage(ids[0],{type:'rematchReady',ready:true});
  assert.equal(room.phase,'finished');
  room.handleMessage(ids[1],{type:'rematchReady',ready:true});
  assert.equal(room.phase,'playing'); assert.equal(room.engine.result,null); assert.equal(room.engine.tear,null);
 } else {
  assert.equal(room.phase,'playing');
  assert.equal(room.engine.players[2].cueBallId,'white');
  assert.equal(room.engine.players[2].score,3);
  room.engine.forfeitPlayer(1,'cloth-tear');
  if(count===3) {assert.equal(room.engine.result.winnerIndex,2);assert.equal(room.engine.result.reason,'cloth-tear');}
  else {assert.equal(room.engine.result,null);assert.equal(room.engine.turnIndex,2);room.engine.forfeitPlayer(2,'cloth-tear');assert.equal(room.engine.result.winnerIndex,3);}
 }
 console.log(`PASS: ${count} players, one draw per valid dig shot, dedupe, forfeit and result`);
}

const practice=new BilliardsEngine('fourball',{name:'solo',targetScore:15,finishCushionMin:1});settle(practice);
assert.equal(practice.shoot(dig,true),true);
assert.equal(practice.result,null);assert.ok(practice.tear);assert.equal(practice.canShoot(),false);
console.log('PASS: practice tear has no winner and is reset by a new engine');

const quitting=setup(2);
quitting.room.engine.forfeitPlayer(0,'quit');
assert.equal(quitting.room.engine.result.reason,'quit');
assert.equal(quitting.room.engine.result.winnerIndex,1);
console.log('PASS: opponent quit has a distinct final reason');
