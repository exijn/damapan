// Run after `npm --prefix server run build` from the repository root.
const assert = require('node:assert/strict');
require('tsx/cjs');
const { BilliardsEngine } = require('./dist/game/engine');
const { BilliardsRoom, TURN_SECOND_OPTIONS } = require('./dist/rooms/BilliardsRoom');
const { createFourBallBreak } = require('./dist/game/breakSetup');
const { TABLE_SPECS, ballBounds } = require('./dist/game/tableSpec');
const { rollClothTear } = require('./dist/game/clothTear');
const { GameControls, MAX_BACKSWING, releaseBackswing } = require('../client/src/render/gameControls.ts');
const { ShotFeedbackTracker } = require('../client/src/game/shotFeedback.ts');
const { cuePlacementMargin, constrainCueMovement } = require('../client/src/render/sceneSetup.ts');

let passed = 0, failed = 0;
function scenario(ids, name, check) {
  try { check(); passed++; console.log(`PASS ${ids}: ${name}`); }
  catch (error) { failed++; console.error(`FAIL ${ids}: ${name}\n  ${error.stack || error}`); }
}
const config = name => ({ name, targetScore: 100, finishCushionMin: 1 });
const hit = (a, b, t = 0) => ({ type: 'ball-ball', a, b, t });
const rail = (ball, t) => ({ type: 'cushion', ball, rail: 'left', t });
function settle(engine) {
  for (let i = 0; i < 20000 && engine.moving; i++) engine.step(1 / 240);
  assert.equal(engine.moving, false, 'opening must settle');
}
function engine(mode, count = 2, backPenalty = false) {
  const names = Array.from({ length: count }, (_, i) => 'ABCD'[i]);
  const e = new BilliardsEngine(mode, config(names[0]), count > 1 ? config(names[1]) : undefined, names.slice(2).map(config), backPenalty);
  settle(e);
  return e;
}
function adjudicate(e, events) { e.events = events; e.resolveShot(); }
function fakeSocket() { return { OPEN: 1, readyState: 1, messages: [], send(raw) { this.messages.push(JSON.parse(raw)); }, close() {} }; }
function seeded(seed) { let state = seed >>> 0; return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32); }

scenario('DP-01 DP-02', 'mode tables use the verified playfields', () => {
  assert.deepEqual([TABLE_SPECS.fourball.width, TABLE_SPECS.fourball.height], [2.448, 1.224]);
  assert.deepEqual([TABLE_SPECS.threecushion.width, TABLE_SPECS.threecushion.height], [2.840, 1.420]);
});
scenario('DP-03 DP-04', 'seeded four-ball opening moves four independent balls and has no adjudication', () => {
  const random = Math.random;
  const layouts = new Set();
  try {
    Math.random = seeded(0xDADA);
    for (let n = 0; n < 8; n++) {
      const balls = createFourBallBreak(TABLE_SPECS.fourball);
      const bounds = ballBounds(TABLE_SPECS.fourball);
      assert.deepEqual(new Set(balls.map(b => b.id)), new Set(['white', 'yellow', 'red1', 'red2']));
      assert.ok(balls.every(b => b.pos.x >= bounds.minX && b.pos.x <= bounds.maxX && b.pos.y >= bounds.minY && b.pos.y <= bounds.maxY));
      assert.equal(new Set(balls.map(b => Math.hypot(b.vel.x, b.vel.y).toFixed(8))).size, 4);
      layouts.add(balls.map(b => `${b.vel.x.toFixed(3)},${b.vel.y.toFixed(3)}`).join('|'));
    }
    assert.ok(layouts.size > 1, 'seeded openings must vary');
    const e = engine('fourball');
    assert.deepEqual(e.players.map(p => p.score), [0, 0]);
    assert.equal(e.turnIndex, 0);
    assert.equal(e.activeCueColor, 'white');
    assert.equal(e.lastOutcome, null);
  } finally { Math.random = random; }
});
scenario('DP-05', 'four-ball scores on two distinct reds, foul overrides score, miss transfers', () => {
  const e = engine('fourball');
  adjudicate(e, [hit('white', 'red1'), hit('white', 'red1')]);
  assert.deepEqual([e.players[0].score, e.turnIndex, e.lastOutcome.kind], [0, 1, 'miss']);
  adjudicate(e, [hit('yellow', 'red1'), hit('yellow', 'red2')]);
  assert.deepEqual([e.players[1].score, e.turnIndex, e.activeCueColor], [1, 1, 'yellow']);
  adjudicate(e, [hit('yellow', 'red1'), hit('yellow', 'red2'), hit('yellow', 'white')]);
  assert.deepEqual([e.players[1].score, e.turnIndex, e.lastOutcome.kind], [1, 0, 'foul']);
});
scenario('DP-05 DP-07', 'no object contact is a foul; one object contact transfers without foul', () => {
  for (const mode of ['fourball', 'threecushion']) {
    const e = engine(mode);
    adjudicate(e, []);
    assert.deepEqual([e.lastOutcome.kind, e.turnIndex], ['foul', 1]);
    adjudicate(e, [hit('yellow', 'red1')]);
    assert.deepEqual([e.lastOutcome.kind, e.turnIndex], ['miss', 0]);
  }
});
scenario('DP-06', 'four-ball target and finishing cushion apply together', () => {
  const e = engine('fourball'); e.players[0].config.targetScore = 1;
  adjudicate(e, [hit('white', 'red1'), hit('white', 'red2')]);
  assert.equal(e.result, null); assert.equal(e.players[0].reachedTarget, true);
  adjudicate(e, [rail('white', 0), hit('white', 'red1', 1), hit('white', 'red2', 2)]);
  assert.equal(e.result.reason, 'target-score');
});
scenario('DP-06', 'three-cushion wins outright on target score; no finishing-cushion condition applies', () => {
  const e = engine('threecushion'); e.players[0].config.targetScore = 1;
  adjudicate(e, [rail('white', 0), rail('white', 1), rail('white', 2), hit('white', 'yellow', 3), hit('white', 'red1', 4)]);
  assert.equal(e.players[0].score, 1);
  assert.equal(e.result.reason, 'target-score', 'reaching target score alone ends a three-cushion match');
  assert.equal(e.result.winnerIndex, 0);
});
scenario('DP-07', 'three-cushion requires three own-cue rails before second distinct object', () => {
  const e = engine('threecushion');
  const first = [hit('white', 'yellow', 0), rail('white', 1), rail('white', 2), hit('white', 'red1', 3), rail('white', 4)];
  adjudicate(e, first); assert.deepEqual([e.players[0].score, e.lastOutcome.kind], [0, 'miss']);
  const valid = [hit('yellow', 'white', 0), rail('yellow', 1), rail('yellow', 2), rail('yellow', 3), hit('yellow', 'red1', 4)];
  adjudicate(e, valid); assert.deepEqual([e.players[1].score, e.turnIndex, e.lastOutcome.kind], [1, 1, 'score']);
});
scenario('DP-08', 'solo color stays on score and changes on miss or four-ball foul', () => {
  for (const mode of ['fourball', 'threecushion']) {
    const e = engine(mode, 1);
    adjudicate(e, mode === 'fourball' ? [hit('white', 'red1'), hit('white', 'red2')] : [rail('white', 0), rail('white', 1), rail('white', 2), hit('white', 'yellow', 3), hit('white', 'red1', 4)]);
    assert.equal(e.players[0].cueBallId, 'white');
    adjudicate(e, []); assert.equal(e.players[0].cueBallId, 'yellow');
  }
  const e = engine('fourball', 1); adjudicate(e, [hit('white', 'yellow')]);
  assert.equal(e.players[0].cueBallId, 'yellow');
});
scenario('DP-09 DP-10', '2/3/4-player order repeats while cue color alternates by transfer', () => {
  for (const names of [['A', 'B'], ['A', 'B', 'C'], ['A', 'C', 'B', 'D']]) {
    const e = engine('fourball', names.length);
    e.players.forEach((p, i) => { p.config.name = names[i]; });
    const actual = [];
    for (let i = 0; i < names.length * 2; i++) {
      actual.push([e.getCurrentPlayer().config.name, e.activeCueColor]);
      adjudicate(e, []);
    }
    assert.deepEqual(actual, Array.from({length: names.length * 2}, (_, i) => [names[i % names.length], i % 2 ? 'yellow' : 'white']));
  }
});
scenario('DP-11', 'backshot is unlimited before first valid score; miss and later foul do not deduct', () => {
  const e = engine('fourball', 2, true);
  for (let i = 1; i <= 3; i++) {
    e.turnIndex = 0; e.activeCueColor = 'white';
    adjudicate(e, [hit('white', 'yellow')]); assert.equal(e.players[0].score, -i);
  }
  e.turnIndex = 0; e.activeCueColor = 'white'; adjudicate(e, [hit('white', 'red1')]); assert.equal(e.players[0].score, -3);
  e.turnIndex = 0; e.activeCueColor = 'white'; adjudicate(e, [hit('white', 'red1'), hit('white', 'red2')]);
  assert.deepEqual([e.players[0].score, e.players[0].everScored], [-2, true]);
  adjudicate(e, [hit('white', 'yellow')]); assert.equal(e.players[0].score, -2);
});
scenario('DP-05 DP-11 DP-19', 'late opposing cue overrides a provisional two-red hit and deducts exactly once', () => {
  const e = engine('fourball', 2, true);
  const tracker = new ShotFeedbackTracker();
  const twoReds = [hit('white','red1'), hit('white','red2')].map((event, i) => ({...event,x:i,y:0,speed:1}));
  assert.equal(tracker.contact(twoReds, 'fourball', 'white', true, false).label, '득점 후보');
  assert.equal(tracker.previewPoint, 0);
  const opposing = {...hit('white','yellow',3),x:2,y:0,speed:1};
  assert.equal(tracker.contact([opposing], 'fourball', 'white', true, false).label, '-1');
  adjudicate(e, [...twoReds, opposing]);
  assert.deepEqual([e.players[0].score,e.lastOutcome.kind,e.lastOutcome.scoreDelta],[-1,'foul',-1]);
  assert.equal(tracker.final(e.lastOutcome,{x:0,y:0}).label,'-1');
});
scenario('DP-07 DP-19', 'three-cushion second contact can preview a secured point', () => {
  const tracker = new ShotFeedbackTracker();
  const events = [rail('white',0),rail('white',1),rail('white',2),hit('white','yellow',3),hit('white','red1',4)].map((event, i) => ({...event,x:i,y:0,speed:1}));
  assert.equal(tracker.contact(events,'threecushion','white',false,false).label,'+1');
  assert.equal(tracker.previewPoint,1);
});
scenario('DP-12', 'timeout preserves scores and transfers turn/color; interval range/default', () => {
  const e = engine('fourball', 3);
  const scores = e.players.map(p => p.score);
  assert.equal(e.timeoutTurn(), true);
  assert.deepEqual([e.turnIndex, e.activeCueColor, e.players.map(p => p.score)], [1, 'yellow', scores]);
  assert.ok(TURN_SECOND_OPTIONS.includes(30) && TURN_SECOND_OPTIONS.includes(180));
  const room = new BilliardsRoom('contract');
  assert.equal(room.turnSeconds, 60);
});
scenario('DP-04 DP-10 DP-13', 'room owns countdown, shuffle, snapshot and off-turn shot rejection', () => {
  const room = new BilliardsRoom('contract', () => 0.99);
  const sockets = ['A', 'B', 'C'].map(() => fakeSocket());
  room.join('A', sockets[0], 'A');
  room.handleMessage('A', {type:'setConfig', mode:'fourball', capacity:3, targetScores:[15,15,15], finishCushionMins:[1,1,1]});
  room.join('B', sockets[1], 'B'); room.join('C', sockets[2], 'C');
  ['A', 'B', 'C'].forEach(id => room.handleMessage(id, {type:'ready', ready:true}));
  const snap = sockets[0].messages.at(-1).data;
  assert.equal(snap.phase, 'playing'); assert.equal(snap.deadlineAt, null);
  assert.equal(snap.countdownEndAt - snap.serverNow >= 4900, true);
  assert.deepEqual(snap.players.map(p => p.sessionId), ['A','B','C']);
  const before = JSON.stringify(snap.balls);
  room.handleMessage('B', {type:'shoot', shotId:'forbidden', input:{angleRad:0,power:.5,spinTop:0,spinSide:0,mode:'normal'}});
  assert.equal(JSON.stringify(sockets[0].messages.at(-1).data.balls), before);
  assert.equal(room.engine.moving, false);
  room.resume('B', fakeSocket());
  assert.deepEqual(room.sessionIds, ['A','B','C']);
  room.clearCountdown();
});
scenario('DP-14', 'Space release fires once; repeat, blur, lost turn and off-turn input stay inert', () => {
  const oldDocument = global.document, oldPerformance = global.performance, oldHTMLElement = global.HTMLElement;
  global.document = {querySelector:()=>null, activeElement:null};
  global.HTMLElement = class {};
  let now = 0; global.performance = {now:()=>now};
  const key = (value, repeat = false) => ({key:value, repeat, ctrlKey:false, metaKey:false, altKey:false, preventDefault(){}});
  try {
    const c = new GameControls();
    c.keyDown(key(' '), false, false); assert.equal(c.charging, false); assert.equal(c.keyUp(key(' ')), null);
    c.keyDown(key(' '), false, true); c.keyDown(key(' ', true), false);
    assert.equal(c.charging, true); assert.equal(c.keyUp(key(' ')), 'shoot'); assert.equal(c.keyUp(key(' ')), null);
    c.keyDown(key(' '), false, true); c.clear(); assert.equal(c.keyUp(key(' ')), null);
    c.keyDown(key(' '), false, true); c.cancelCharge(); assert.equal(c.keyUp(key(' ')), null);
    const angle = c.aimAngle, power = c.power;
    c.keyDown(key('ArrowRight'), false, false); c.keyDown(key('d'), false, false);
    now = 1000; c.tick(false, true);
    assert.equal(c.aimAngle, angle); assert.equal(c.power, power); assert.ok(c.spinSide > 0);
  } finally { global.document = oldDocument; global.performance = oldPerformance; global.HTMLElement = oldHTMLElement; }
});
scenario('DP-14', 'cue aim clamps before another ball and can retreat from a constrained pose', () => {
  const cue = {id:'white',x:0,y:0}, balls = [cue,{id:'red1',x:-.35,y:0}];
  const clear = {angle:Math.PI/2,top:0,side:0};
  const blocked = {angle:0,top:0,side:0};
  const spec = TABLE_SPECS.fourball;
  assert.ok(cuePlacementMargin(cue,balls,clear,spec.ballRadius,spec,'normal') >= 0);
  assert.ok(cuePlacementMargin(cue,balls,blocked,spec.ballRadius,spec,'normal') < 0);
  const clamped = constrainCueMovement(cue,balls,clear,blocked,spec.ballRadius,spec,'normal');
  assert.ok(clamped.angle > 0 && cuePlacementMargin(cue,balls,clamped,spec.ballRadius,spec,'normal') >= -1e-4);
  const retreat = constrainCueMovement(cue,balls,blocked,{...blocked,angle:.1},spec.ballRadius,spec,'normal');
  assert.ok(retreat.angle > 0, 'must allow movement that improves clearance');
});
scenario('DP-14', 'release stroke moves once from charged backswing into contact', () => {
  assert.equal(releaseBackswing(1, 0), MAX_BACKSWING);
  assert.equal(releaseBackswing(1, 180), 0);
  const samples = [0,25,50,90,140,180].map(t => releaseBackswing(1,t));
  assert.ok(samples.every((value, i) => i === 0 || value <= samples[i-1]));
});
scenario('DP-15', 'masse draw has strict 5% boundary, normal shot never tears, tear forfeits', () => {
  const shot = {angleRad:0,power:.5,spinTop:0,spinSide:0,mode:'masse'};
  assert.equal(rollClothTear(shot, () => .049999), true);
  assert.equal(rollClothTear(shot, () => .05), false);
  assert.equal(rollClothTear({...shot,mode:'normal'}, () => 0), false);
  const e = engine('fourball'); assert.equal(e.shoot(shot, true), true);
  assert.equal(e.result.reason, 'cloth-tear'); assert.equal(e.players[0].forfeited, true);
});

console.log(`Contract baseline: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
