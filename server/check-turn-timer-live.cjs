const assert=require('node:assert/strict');
const WebSocket=require('ws');
const url=process.argv[2]||'ws://127.0.0.1:2567/ws';
const wait=async(predicate,limit=5000)=>{const end=Date.now()+limit;while(!predicate()){if(Date.now()>end)throw Error('timed out');await new Promise(resolve=>setTimeout(resolve,25));}};
const connect=async()=>{
 const ws=new WebSocket(url),client={ws,id:null,snapshot:null};
 ws.on('message',raw=>{const msg=JSON.parse(raw);if(msg.type==='joined')client.id=msg.sessionId;if(msg.type==='snapshot')client.snapshot=msg.data;});
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
 client.send=msg=>ws.send(JSON.stringify(msg));return client;
};
(async()=>{
 const a=await connect(),b=await connect();
 try{
  a.send({type:'create',name:'timer-A',turnSeconds:30});await wait(()=>a.id&&a.snapshot);
  b.send({type:'join',roomId:a.snapshot.roomId,name:'timer-B'});await wait(()=>b.id&&b.snapshot);
  a.send({type:'setConfig',mode:'threecushion',capacity:2,targetScores:[5,5],finishCushionMins:[0,0],turnSeconds:30});
  a.send({type:'ready',ready:true});b.send({type:'ready',ready:true});
  // Match start now holds behind a real 5s server-owned pre-break countdown
  // before the first deadline appears; give it headroom above exactly 5s.
  await wait(()=>a.snapshot?.phase==='playing'&&a.snapshot.deadlineAt,8000);
  const before=a.snapshot;
  await wait(()=>a.snapshot.turnIndex!==before.turnIndex,35000);
  await wait(()=>b.snapshot.turnIndex===a.snapshot.turnIndex);
  assert.deepEqual(a.snapshot.balls,before.balls);
  assert.deepEqual(a.snapshot.players.map(p=>p.score),before.players.map(p=>p.score));
  assert.ok(a.snapshot.deadlineAt>before.deadlineAt);
  assert.equal(a.snapshot.turnIndex,1);
  assert.equal(b.snapshot.turnIndex,1);
  console.log('PASS: live 30-second deadline changes turn on both sockets, preserves balls/scores, starts fresh deadline');
 }finally{a.ws.close();b.ws.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
