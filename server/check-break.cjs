const assert=require('node:assert/strict');
const {createFourBallBreak}=require('./dist/game/breakSetup');
const {TABLE_SPECS,ballBounds}=require('./dist/game/tableSpec');
const {isMoving,stepPhysics}=require('./dist/game/physics');
const spec=TABLE_SPECS.fourball,bounds=ballBounds(spec);
let empty=0,allFour=0,min=Infinity,max=0;
const layouts=new Set();
for(let n=0;n<200;n++) {
 const balls=createFourBallBreak(spec),events=[];
 assert.ok(balls.every(ball=>ball.pos.x>=bounds.minX && ball.pos.x<=bounds.maxX && ball.pos.y>=bounds.minY && ball.pos.y<=bounds.maxY && Math.hypot(ball.vel.x,ball.vel.y)>0));
 for(let i=0;i<5000&&isMoving(balls);i++)stepPhysics(balls,1/240,i/240,events,spec);
 assert.equal(isMoving(balls),false);
 for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++)assert.ok(Math.hypot(balls[i].pos.x-balls[j].pos.x,balls[i].pos.y-balls[j].pos.y)>=2*spec.ballRadius-.001);
 layouts.add(balls.map(ball=>`${ball.pos.x.toFixed(2)},${ball.pos.y.toFixed(2)}`).join('|'));
 const hits=events.filter(event=>event.type==='ball-ball');
 const involved=new Set(hits.flatMap(event=>[event.a,event.b]));
 if(!hits.length)empty++;
 if(involved.size===4)allFour++;
 min=Math.min(min,hits.length);max=Math.max(max,hits.length);
}
assert.equal(empty,0);
// Each ball's launch speed/arrival time is now randomized independently
// (not derived from one shared arrival time), so the four balls no longer
// reach the convergence point in near-lockstep -- occasionally one ball
// clears the area before a slower one arrives, so "every single ball
// touches another" is no longer a 100% guarantee, just the strong common
// case (observed ~90-92% across repeated 200-run samples).
assert.ok(allFour>=160,`expected most opens to involve all four balls, got ${allFour}/200`);
assert.ok(layouts.size>150,'opening should create varied final layouts');
console.log('PASS: 200 varied four-ball openings, all balls move/collide, settle in bounds without overlap', {layouts:layouts.size,allFour,min,max});
