const assert=require('node:assert/strict');
require('tsx/cjs');
const {HeldKeys}=require('../client/src/render/HeldKeys.ts');
const previous=global.performance;
let now=0;
global.performance={now:()=>now};
try {
 const keys=new HeldKeys();
 keys.add('ArrowRight');now=5;keys.delete('ArrowRight');
 assert.ok(Math.abs(keys.seconds('ArrowRight')-.020)<1e-9,'short tap has a small fixed step');
 assert.equal(keys.seconds('ArrowRight'),0);
 keys.add('ArrowRight');now=50;keys.add('ArrowRight');now=100;
 assert.ok(Math.abs(keys.seconds('ArrowRight')-.095)<1e-9,'auto-repeat does not restart hold time');
 now=200;assert.ok(Math.abs(keys.seconds('ArrowRight')-.1)<1e-9);
 keys.clear();assert.equal(keys.seconds('ArrowRight'),0);
 console.log('PASS: short tap, held input, repeat independence, key clearing');
} finally {global.performance=previous;}
