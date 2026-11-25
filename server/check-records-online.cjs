const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const WebSocket = require('ws');

const dir = mkdtempSync(join(tmpdir(), 'damapan-records-'));
const port = 27100 + Math.floor(Math.random() * 500);
const base = `http://127.0.0.1:${port}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let child;
const start = () => {child=spawn(process.execPath,['dist/index.js'],{env:{...process.env,PORT:String(port),DAMAPAN_DATA_DIR:dir},stdio:'ignore'});};
async function ready() {for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok)return;}catch{}await pause(50);}throw Error('server not ready');}
async function signup(username) {
  const response=await fetch(base+'/api/auth/signup',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password:'example-passphrase-123',nickname:username})});
  assert.equal(response.status,201);
  return {account:(await response.json()).account,cookie:response.headers.get('set-cookie').split(';')[0]};
}
async function client(cookie) {
  const ws=new WebSocket(`ws://127.0.0.1:${port}/ws`,{headers:{cookie}});
  const messages=[];
  ws.on('message',raw=>messages.push(JSON.parse(raw)));
  await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
  return {ws,send:message=>ws.send(JSON.stringify(message)),wait:async predicate=>{for(let i=0;i<900;i++){const found=messages.find(predicate);if(found)return found;await pause(20);}throw Error('missing room message');}};
}
async function records(cookie) {const response=await fetch(base+'/api/records',{headers:{cookie}});assert.equal(response.status,200);return response.json();}
async function main() {
  start(); await ready();
  const alice=await signup('match_alice'), bob=await signup('match_bob');
  const a=await client(alice.cookie), b=await client(bob.cookie);
  a.send({type:'create',name:'spoofed'});
  const room=(await a.wait(m=>m.type==='joined')).roomId;
  b.send({type:'join',roomId:room,name:'spoofed'});
  await b.wait(m=>m.type==='joined');
  a.send({type:'setConfig',mode:'threecushion',capacity:2,targetScores:[2,2],finishCushionMins:[0,0]});
  a.send({type:'ready',ready:true}); b.send({type:'ready',ready:true});
  await b.wait(m=>m.type==='snapshot' && m.data.phase==='playing');
  a.ws.close();
  const result=(await b.wait(m=>m.type==='snapshot' && m.data.phase==='finished')).data;
  assert.equal(result.result.reason,'quit');
  // Turn order is shuffled once at match start, so bob is not guaranteed to
  // land at a specific position -- just confirm bob is present.
  assert.ok(result.players.some(p=>p.accountId===bob.account.id));
  const record=await records(bob.cookie);
  assert.equal(record.overall.wins,1);
  assert.equal(record.recent[0].id,result.matchId);
  assert.equal(record.recent[0].winnerAccountId,bob.account.id);
  assert.equal((await records(alice.cookie)).overall.forfeits,1);
  b.ws.close(); child.kill(); await new Promise(resolve=>child.once('exit',resolve));
  start(); await ready();
  assert.equal((await records(bob.cookie)).recent[0].id,result.matchId);
  console.log('PASS: two account WebSocket match, authoritative quit result, unique persistent record after restart');
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{child?.kill();rmSync(dir,{recursive:true,force:true});});
