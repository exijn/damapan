// Protocol smoke test; not a substitute for two-browser visual verification.
const assert = require('node:assert/strict');
const { WebSocket } = require('ws');
const url = process.argv[2] || 'ws://localhost:2567/ws';
const clients = [];
const wait = async (predicate) => {
  const deadline = Date.now() + 30000;
  while (!predicate()) {
    if (Date.now() > deadline) throw Error('Timed out waiting for room state');
    await new Promise(r => setTimeout(r, 25));
  }
};
const connect = async () => {
  const c = { ws: new WebSocket(url), snapshot: null, id: null };
  clients.push(c);
  c.ws.on('message', raw => {
    const m = JSON.parse(raw);
    if (m.type === 'snapshot') c.snapshot = m.data;
    if (m.type === 'joined') c.id = m.sessionId;
    if (m.type === 'error') c.error = m.message;
  });
  await new Promise((resolve, reject) => { c.ws.once('open', resolve); c.ws.once('error', reject); });
  c.send = msg => c.ws.send(JSON.stringify(msg));
  return c;
};
(async () => {
 for (const [count, mode] of [2,3,4].flatMap(n => ['fourball','threecushion'].map(m => [n,m]))) {
  const group = [];
  for (let i=0;i<count;i++) group.push(await connect());
  const a=group[0];
  a.send({type:'create',name:'QA-0',turnSeconds:30});
  await wait(() => a.id && a.snapshot);
  a.send({type:'setConfig',mode,targetScores:[15],finishCushionMins:[1],capacity:count,backPenalty:mode==='fourball',turnSeconds:30});
  await wait(() => a.snapshot.capacity===count && a.snapshot.mode===mode && a.snapshot.backPenalty===(mode==='fourball'));
  assert.equal(a.snapshot.backPenalty,mode==='fourball');
  for(let i=1;i<count;i++) {
   group[i].send({type:'join',roomId:a.snapshot.roomId,name:'QA-'+i});
   await wait(() => group[i].id && a.snapshot.lobbyPlayers.length===i+1);
  }
  // A ready toggle must reach every viewer before the room starts. This
  // catches a stale roster even when the host's own button has updated.
  a.send({type:'ready',ready:true});
  await wait(() => group.every(c => c.snapshot?.phase==='lobby' && c.snapshot.lobbyPlayers[0]?.ready));
  for(const c of group) assert.deepEqual(c.snapshot.lobbyPlayers.map(p=>p.ready),[true,...Array(count-1).fill(false)]);
  for(const c of group.slice(1)) c.send({type:'ready',ready:true});
  // Match start now holds the break behind a real 5s server-owned countdown
  // before the first real turn deadline appears -- wait for that deadline
  // (not just "!moving", which is already true throughout the countdown)
  // instead of assuming it's instant.
  await wait(() => group.every(c => c.snapshot.phase==='playing' && c.snapshot.deadlineAt !== null));
  assert.equal(a.snapshot.turnSeconds,30);
  assert.ok(a.snapshot.deadlineAt > a.snapshot.serverNow);
  assert.equal(a.snapshot.players.length,count);
  assert.deepEqual(a.snapshot.players.map(p=>p.cueBallId),Array.from({length:count},(_,i)=>i%2?'yellow':'white'));
  for(let shot=0;shot<count;shot++) {
   const before=a.snapshot;
   const shooter=group.find(c=>c.id===before.turnSessionId);
   shooter.send({type:'shoot',shotId:`${mode}-${count}-${shot}`,input:{angleRad:0.4,power:0.05,spinTop:shot===0?.3:0,spinSide:shot===0?.2:0,mode:'normal'}});
   await wait(()=>a.snapshot.moving);
   await wait(()=>group.every(c=>!c.snapshot.moving && c.snapshot.lastOutcome));
   assert.ok(a.snapshot.deadlineAt > a.snapshot.serverNow);
   for(const c of group) { assert.deepEqual(c.snapshot.balls,a.snapshot.balls); assert.deepEqual(c.snapshot.players,a.snapshot.players); assert.equal(c.snapshot.turnIndex,a.snapshot.turnIndex); }
   if(['miss','foul'].includes(a.snapshot.lastOutcome.kind)) assert.equal(a.snapshot.turnIndex,(before.turnIndex+1)%count);
  }
  console.log('PASS '+mode+' '+count+' players: create/join/ready/opening/shots/turns/synchronization');
  group.forEach(c=>c.ws.close());
 }
})().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => clients.forEach(c => c.ws.close()));
