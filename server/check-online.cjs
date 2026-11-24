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
  const a = await connect(), b = await connect();
  a.send({ type: 'create', name: 'QA-A' });
  await wait(() => a.snapshot && a.id);
  b.send({ type: 'join', roomId: a.snapshot.roomId, name: 'QA-B' });
  await wait(() => b.id && a.snapshot.lobbyPlayers.length === 2);
  a.send({ type: 'ready', ready: true }); b.send({ type: 'ready', ready: true });
  await wait(() => a.snapshot.phase === 'playing' && b.snapshot.phase === 'playing');
  a.send({ type: 'shoot', input: { angleRad: 0.4, power: 0.2, spinTop: 0.2, spinSide: 0.1 } });
  await wait(() => a.snapshot.moving);
  await wait(() => !a.snapshot.moving && !b.snapshot.moving && a.snapshot.lastOutcome && b.snapshot.lastOutcome);
  assert.deepEqual(a.snapshot.balls, b.snapshot.balls);
  assert.deepEqual(a.snapshot.players, b.snapshot.players);
  assert.equal(a.snapshot.turnIndex, b.snapshot.turnIndex);
  console.log('PASS: create, join, ready, start, shot, matching balls/scores/turn');
})().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => clients.forEach(c => c.ws.close()));
