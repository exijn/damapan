const assert = require('node:assert/strict');
require('tsx/cjs');
const {GameControls, CONTROL_MAP, DEFAULT_POWER} = require('../client/src/render/gameControls.ts');
global.document = {activeElement:null,querySelector:()=>null};
global.HTMLElement = class HTMLElement {};
const event = (key, extra={}) => ({key,repeat:false,ctrlKey:false,metaKey:false,altKey:false,preventDefault(){this.prevented=true;},...extra});
const controls = new GameControls();
const initial = controls.shotInput();
assert.equal(controls.keyDown(event('ArrowRight'),false),null);
controls.keyUp(event('ArrowRight'));controls.tick(true);controls.discard();
const tap = controls.aimAngle-initial.angleRad;assert.ok(tap>=.008 && tap<.04,tap);
controls.keyDown(event('Shift'),false);controls.keyDown(event('ArrowRight'),false);
controls.keyUp(event('ArrowRight'));controls.tick(true);controls.discard();controls.keyUp(event('Shift'));
const fine = controls.aimAngle-initial.angleRad-tap;assert.ok(fine>0&&fine<tap/10,{fine,tap});
// Arrow-key power is removed: ArrowUp/ArrowDown are not bound to anything
// and must never change the power gauge, charging or not.
controls.keyDown(event('ArrowUp'),false);controls.keyDown(event('ArrowUp',{repeat:true}),false);
controls.keyUp(event('ArrowUp'));controls.tick(true);controls.discard();
assert.equal(controls.power,initial.power,'ArrowUp must not touch power');
controls.keyDown(event('ArrowDown'),false);controls.keyUp(event('ArrowDown'));controls.tick(true);controls.discard();
assert.equal(controls.power,initial.power,'ArrowDown must not touch power');
const beforeCamera = controls.shotInput();
assert.equal(controls.keyDown(event('c'),false),'cycle');
assert.deepEqual(controls.shotInput(),beforeCamera);
assert.equal(controls.keyDown(event('v'),false),null);
assert.equal(controls.keyDown(event('m'),false),null);assert.equal(controls.shotInput().mode,'masse');
assert.equal(controls.keyDown(event(' '),true),null);
global.document.activeElement=new HTMLElement();global.document.activeElement.closest=selector=>selector.includes('input')?{}:null;
assert.equal(controls.keyDown(event('ArrowLeft'),false),null);controls.tick(false);controls.discard();
assert.equal(controls.keyDown(event(' '),false),null);
assert.equal(controls.charging,false,'blocked by input focus: no charge starts');
global.document.activeElement=null;

// Space hold-to-charge: keydown starts a charge (no immediate fire), the
// matching keyup fires exactly once; OS key-repeat never restarts it.
controls.power = .7; // leftover power from a previous shot must not carry over
const pressedAt = performance.now();
assert.equal(controls.keyDown(event(' '),false),null);
assert.equal(controls.charging,true);
assert.equal(controls.power,DEFAULT_POWER,'a charge always starts at 1%, regardless of prior power');
assert.equal(controls.keyDown(event(' ',{repeat:true}),false),null,'repeat keydown is ignored while already charging');
{
  const realNow = global.performance.now;
  global.performance.now = () => pressedAt + 500; // simulate holding Space for 0.5s
  try {
    controls.tick(true);
    assert.ok(controls.power > DEFAULT_POWER, 'power rises while Space is held');
    assert.ok(controls.power < 1, 'half a second of a full-rate hold must not already max out power');
  } finally { global.performance.now = realNow; }
}
assert.equal(controls.keyUp(event(' ')),'shoot');
assert.equal(controls.charging,false);
assert.equal(controls.keyUp(event(' ')),null,'a second keyup with no active charge never fires again');

// canShootNow=false (e.g. not my turn / a shot already pending) blocks the
// charge from ever starting -- disabled, not just withheld later.
assert.equal(controls.keyDown(event(' '),false,false),null);
assert.equal(controls.charging,false);
assert.equal(controls.keyUp(event(' ')),null,'keyup cannot fire a charge that never started');

// cancelCharge restores the pre-charge power and never leaves `charging` true.
controls.power=.4;
controls.keyDown(event(' '),false);
assert.equal(controls.charging,true);
controls.power=.9; // simulate the gauge having climbed mid-charge
controls.cancelCharge();
assert.equal(controls.charging,false);
assert.equal(controls.power,.4,'cancelling restores the power from before the charge began');
assert.equal(controls.keyUp(event(' ')),null,'the keyup for a cancelled charge cannot fire');

// A toolbar/modal taking focus or a turn transfer between Space down/up
// cancels the pending charge even if no animation frame ran between events.
controls.power=.4;
controls.keyDown(event(' '),false);
controls.power=.8;
assert.equal(controls.keyUp(event(' '),false),null,'release outside game focus must not fire');
assert.equal(controls.power,.4,'blocked release restores pre-charge power');
assert.equal(controls.charging,false);
assert.equal(controls.keyUp(event(' '),true),null,'a later keyup cannot resurrect the shot');

// clear() (blur/modal/turn-loss) also cancels any in-progress charge.
controls.power=.3;
controls.keyDown(event(' '),false);
controls.power=.85;
controls.clear();
assert.equal(controls.charging,false);
assert.equal(controls.power,.3);

assert.ok(!JSON.stringify(CONTROL_MAP).match(/Q\/E|Ctrl\+|E\+S|\bH L\b/));
console.log('PASS: aim, fixed camera toggle, massé, tap/fine, repeat, modal/input focus, shared labels, and Space hold-to-charge/cancel');
