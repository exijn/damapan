import assert from 'node:assert/strict';
import {firstContact} from './src/game/firstContact';
import {initialTravelGuide} from './src/game/initialTravelGuide';
import {TABLE_SPECS,ballBounds} from './src/game/tableSpec';
import {contactHint} from './src/render/contactHint';

for (const spec of Object.values(TABLE_SPECS)) {
  const cue={id:'white',x:-.4,y:0};
  const red={id:'red1',x:0,y:spec.ballRadius};
  const balls=[cue,red];
  const hit=firstContact(cue,balls,0,spec);
  const hint=contactHint(cue,balls,0,true,spec);
  const guide=initialTravelGuide(cue,balls,0,spec);
  assert.equal(hit?.id,'red1');
  assert.equal(hint?.target,'red');
  assert.equal(hint?.offset,hit?.offset);
  assert.equal(guide?.first,'ball');
  assert.ok(Math.abs(guide!.end.x-cue.x-hit!.distance)<1e-9);
  assert.ok(Math.abs(guide!.start.x-cue.x-spec.ballRadius-.002)<1e-9);
  const noBall=firstContact(cue,balls,Math.PI/2,spec);
  assert.equal(noBall,null);
  assert.equal(contactHint(cue,balls,Math.PI/2,true,spec),null);
  assert.equal(initialTravelGuide(cue,balls,Math.PI/2,spec)?.first,'rail');
  const bounds=ballBounds(spec);
  const nearRail={id:'white',x:bounds.maxX-.01,y:0};
  assert.equal(initialTravelGuide(nearRail,[nearRail],0,spec),null);
}
console.log('PASS: first-contact circles and guide share ball geometry, stop at first ball/rail, start at visible edge');
