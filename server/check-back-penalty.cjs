const assert = require('node:assert/strict');
const {BilliardsEngine} = require('./dist/game/engine');
const {BilliardsRoom} = require('./dist/rooms/BilliardsRoom');
const player = i => ({name:`P${i}`,targetScore:15,finishCushionMin:1});
const hit = (a,b) => ({type:'ball-ball',a,b,t:0});
const settle = engine => {for(let i=0;i<20000&&engine.moving;i++)engine.step(1/240);assert.equal(engine.moving,false);};
for(const count of [2,3,4]) {
 const e=new BilliardsEngine('fourball',player(0),player(1),Array.from({length:count-2},(_,i)=>player(i+2)),true);settle(e);
 for(let n=1;n<=2;n++) {e.turnIndex=0;e.events=[hit('white','yellow')];e.resolveShot();assert.equal(e.players[0].score,-n);assert.equal(e.players[0].everScored,false);}
 e.turnIndex=0;e.events=[hit('white','red1'),hit('white','red2')];e.resolveShot();assert.equal(e.players[0].score,-1);assert.equal(e.players[0].everScored,true);
 e.events=[hit('white','yellow')];e.resolveShot();assert.equal(e.players[0].score,-1);
 e.turnIndex=count-1;e.events=[hit(count%2===0?'yellow':'white',count%2===0?'white':'yellow')];e.resolveShot();assert.equal(e.players[count-1].score,-1);assert.equal(e.players[0].score,-1);
 const off=new BilliardsEngine('fourball',player(0),player(1),[],false);settle(off);off.events=[hit('white','yellow')];off.resolveShot();assert.equal(off.players[0].score,0);
 const solo=new BilliardsEngine('fourball',player(0),undefined,[],true);settle(solo);solo.events=[hit('white','yellow')];solo.resolveShot();assert.equal(solo.players[0].score,0);
 const fake=()=>({OPEN:1,readyState:1,messages:[],send(raw){this.messages.push(JSON.parse(raw));}});
 const room=new BilliardsRoom('TEST'); const ids=Array.from({length:count},(_,i)=>`id${i}`);
 ids.forEach((id,i)=>room.join(id,fake(),`P${i}`));
 room.handleMessage(ids[0],{type:'setConfig',mode:'fourball',targetScores:ids.map(()=>15),finishCushionMins:ids.map(()=>1),capacity:count,backPenalty:true});
 assert.equal(room.backPenalty,true);assert.equal(room.conns[0].ws.messages.at(-1).data.backPenalty,true);
 ids.forEach(id=>room.handleMessage(id,{type:'ready',ready:true}));assert.equal(room.engine.backPenalty,true);
 settle(room.engine);room.engine.events=[hit('white','yellow')];room.engine.resolveShot();room.broadcastSnapshot();
 const live=room.conns[0].ws.messages.at(-1).data;
 assert.equal(live.players[0].score,-1);assert.equal(live.players[0].everScored,false);assert.equal(live.backPenalty,true);
 console.log(`PASS: ${count}-player early fouls, first score, disabled/solo, room sync`);
}
