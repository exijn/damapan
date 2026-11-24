const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const WebSocket = require('ws');

const dir = mkdtempSync(join(tmpdir(), 'damapan-http-'));
const port = 26871 + Math.floor(Math.random() * 500);
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['dist/index.js'], {env:{...process.env, PORT:String(port), DAMAPAN_DATA_DIR:dir}, stdio:'ignore'});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitReady() {
  for (let i=0;i<60;i++) {try {if ((await fetch(`${base}/health`)).ok) return;} catch {} await pause(50);}
  throw new Error('server did not start');
}
async function request(path, method='GET', body, cookie) {
  const response = await fetch(base+path, {method, headers:{...(body?{'content-type':'application/json'}:{}), ...(cookie?{cookie}:{})}, body:body?JSON.stringify(body):undefined});
  return {status:response.status, cookie:response.headers.get('set-cookie'), json:await response.json()};
}
async function connect(cookie) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {headers:{cookie}});
  await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
  return ws;
}
async function next(ws, type) {
  return await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error(`missing ${type}`)),2000);
    const receive=raw=>{const msg=JSON.parse(raw);if(msg.type===type){clearTimeout(timer);ws.off('message',receive);resolve(msg);}};
    ws.on('message',receive);
  });
}
async function main() {
  await waitReady();
  const localProxy = await fetch(base+'/api/auth/me',{headers:{origin:'http://localhost:5174'}});
  assert.equal(localProxy.status,200,'localhost and 127.0.0.1 are equivalent for local dev');
  const foreign = await fetch(base+'/api/auth/me',{headers:{origin:'https://unrelated.example'}});
  assert.equal(foreign.status,403);
  const signup = await request('/api/auth/signup','POST',{username:'http_user',password:'passphrase-123',nickname:'HTTP 선수'});
  assert.equal(signup.status,201);
  assert.ok(signup.json.account.createdAt);
  const nicknameOnly=await request('/api/auth/signup','POST',{nickname:'한글선수',password:'long-secret-999'});
  assert.equal(nicknameOnly.status,201);
  assert.equal((await request('/api/auth/login','POST',{nickname:'한글선수',password:'long-secret-999'})).json.account.id,nicknameOnly.json.account.id);
  const cookie = signup.cookie.split(';')[0];
  assert.equal((await fetch(base+'/api/auth/me',{headers:{cookie}})).headers.get('cache-control'),'no-store');
  assert.equal((await request('/api/auth/me','GET',null,cookie)).json.account.nickname,'HTTP 선수');
  assert.equal((await request('/api/auth/me','PATCH',{nickname:'새 닉네임'},cookie)).json.account.nickname,'새 닉네임');
  assert.equal((await request('/api/records','GET',null,cookie)).json.overall.played,0);
  const ws = await connect(cookie);
  const invalid = next(ws,'error');
  ws.send('null');
  assert.equal((await invalid).message,'invalid message');
  const joined = next(ws,'joined');
  ws.send(JSON.stringify({type:'create',name:'spoofed'}));
  const room = await joined;
  assert.ok(room.roomId);
  const duplicateRoom=next(ws,'error');
  ws.send(JSON.stringify({type:'create',name:'another room'}));
  assert.equal((await duplicateRoom).message,'이미 방에 참가 중입니다.');
  const snapshot = next(ws,'snapshot');
  ws.send(JSON.stringify({type:'setConfig',mode:'threecushion',capacity:2,targetScores:[3],finishCushionMins:[0]}));
  assert.equal((await snapshot).data.lobbyPlayers[0].accountId,signup.json.account.id);
  const replacement = await connect(cookie);
  const oldClosed = new Promise(resolve=>ws.once('close',resolve));
  const resumed = next(replacement,'joined');
  replacement.send(JSON.stringify({type:'resume',roomId:room.roomId,sessionId:room.sessionId}));
  assert.equal((await resumed).sessionId,room.sessionId);
  await oldClosed;
  replacement.close();
  const oversized = await connect(cookie);
  const closed = new Promise(resolve=>oversized.once('close',resolve));
  oversized.send('x'.repeat(9000));
  await closed;
  assert.equal((await fetch(`${base}/health`)).status,200);
  assert.equal((await request('/api/auth/logout','POST',{},cookie)).status,200);
  assert.equal((await request('/api/auth/me','GET',null,cookie)).json.account,null);
  assert.equal((await request('/api/auth/login','POST',{username:'http_user',password:'passphrase-123'})).status,200);
  const secureLogin=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json','x-forwarded-proto':'https'},body:JSON.stringify({username:'http_user',password:'passphrase-123'})});
  assert.equal(secureLogin.status,200);
  assert.ok(secureLogin.headers.get('set-cookie').includes('; Secure'));
  console.log('PASS: HTTP signup/login/logout, cookie auth, records, authenticated WebSocket room');
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{child.kill();rmSync(dir,{recursive:true,force:true});});
