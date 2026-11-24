const assert = require('node:assert/strict');
const { BilliardsRoom } = require('./dist/rooms/BilliardsRoom');
const { BilliardsEngine } = require('./dist/game/engine');

for (const count of [2, 3, 4]) {
  const room = new BilliardsRoom(`timer-${count}`);
  const configs = Array.from({length: count}, (_, i) => ({name:`P${i+1}`,targetScore:5,finishCushionMin:1}));
  room.engine = new BilliardsEngine('threecushion', configs[0], configs[1], configs.slice(2));
  room.phase = 'playing';
  room.sessionIds = configs.map((_,i) => `session-${i}`);
  room.lobbyPlayers = room.sessionIds.map((sessionId,i) => ({sessionId,name:configs[i].name,ready:true,connected:true,targetScoreDraft:5,finishCushionMinDraft:1}));
  room.turnSeconds = 40;
  const positions = room.engine.balls.map(ball => ({...ball.pos}));
  room.startDeadline();
  assert.ok(room.deadlineAt > Date.now());
  for (let i=0; i<count; i++) {
    const shooter = room.sessionIds[room.engine.turnIndex];
    room.deadlineAt = Date.now()-1;
    room.handleMessage(shooter,{type:'shoot',shotId:`late-${i}`,input:{angleRad:0,power:.5,spinTop:0,spinSide:0}});
    assert.equal(room.engine.turnIndex, (i+1)%count);
    assert.ok(room.deadlineAt > Date.now());
    assert.deepEqual(room.engine.balls.map(ball => ball.pos), positions);
    assert.ok(room.engine.players.every(player => player.score === 0 && !player.forfeited));
  }
  room.engine.players[1].forfeited = true;
  room.engine.turnIndex = 0;
  room.deadlineAt = Date.now()-1;
  room.expireTurn();
  assert.equal(room.engine.turnIndex, count === 2 ? 0 : 2);
  room.clearDeadline();
  console.log(`PASS ${count} players: timeout advances eligible turn once, no shot/score/position change`);
}

let rolls=0;
const room=new BilliardsRoom('once',()=>{rolls++;return .5});
room.engine=new BilliardsEngine('threecushion',{name:'A',targetScore:5,finishCushionMin:1},{name:'B',targetScore:5,finishCushionMin:1});
room.phase='playing';room.sessionIds=['a','b'];room.lobbyPlayers=[];room.startDeadline();
const input={angleRad:0,power:.3,spinTop:-.4,spinSide:.2,mode:'masse'};
room.handleMessage('a',{type:'shoot',shotId:'once',input});
assert.equal(rolls,1);
assert.equal(room.deadlineAt,null);
room.handleMessage('a',{type:'shoot',shotId:'once',input});
assert.equal(rolls,1,'duplicate shot cannot reroll cloth tear');
room.stopSimLoop();room.clearDeadline();
console.log('PASS: accepted elevated shot rolls once; duplicate cannot reroll');
