const assert=require('node:assert/strict');
const {BilliardsRoom}=require('./dist/rooms/BilliardsRoom');
const socket=()=>({OPEN:1,readyState:1,send(){}});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const account=i=>({id:`id-${i}`,username:`user${i}`,nickname:`Player${i}`,avatarId:'ball-white',createdAt:new Date().toISOString()});
function playing() {
 const room=new BilliardsRoom('ABANDN',Math.random,20),a=socket(),b=socket();
 room.join('a',a,'A',account(0));room.join('b',b,'B',account(1));
 room.handleMessage('a',{type:'setConfig',mode:'threecushion',capacity:2,targetScores:[3,3],finishCushionMins:[0,0]});
 room.handleMessage('a',{type:'ready',ready:true});room.handleMessage('b',{type:'ready',ready:true});
 assert.equal(room.phase,'playing');
 return {room,a,b};
}
(async()=>{
 const abandoned=playing();let abandonedWrites=0;
 abandoned.room.onMatchFinished=()=>abandonedWrites++;
 abandoned.room.leave('a',abandoned.a);abandoned.room.leave('b',abandoned.b);
 await pause(50);
 assert.equal(abandoned.room.phase,'lobby');assert.equal(abandoned.room.engine,null);assert.equal(abandonedWrites,0);
 const forfeited=playing();let completedWrites=0;
 forfeited.room.onMatchFinished=()=>completedWrites++;
 forfeited.room.leave('a',forfeited.a);
 await pause(50);
 assert.equal(forfeited.room.phase,'finished');assert.equal(forfeited.room.engine.result.reason,'quit');assert.equal(completedWrites,1);
 console.log('PASS: all disconnected is abandoned without a record; one remaining player wins by quit');
})().catch(error=>{console.error(error);process.exitCode=1;});
