const {createBall,stepPhysics,isMoving}=require('./dist/game/physics');
const {MAX_SHOT_SPEED}=require('./dist/game/constants');
for(const power of [.15,.5,.9]) {
 const b=createBall('white',{x:-1,y:0}); b.vel={x:MAX_SHOT_SPEED*power,y:0}; b.angular.z=b.vel.x/b.radius; b.state='rolling';
 let distance=0,steps=0; const events=[];
 while(isMoving([b]) && steps<240*60) {const old={...b.pos}; stepPhysics([b],1/240,steps/240,events); distance+=Math.hypot(b.pos.x-old.x,b.pos.y-old.y);steps++;}
 if(isMoving([b])) throw Error('Shot did not settle');
 console.log(JSON.stringify({power,distance:+distance.toFixed(3),stopX:+b.pos.x.toFixed(3),seconds:+(steps/240).toFixed(2),cushions:events.filter(e=>e.type==='cushion').length}));
}
