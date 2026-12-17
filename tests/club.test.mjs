import test from 'node:test';
import assert from 'node:assert/strict';
import {stackHeights} from '../assets/club.js';

test('pot chips grow without removing earlier chips and fit the mobile table',()=>{
  let last=[0,0,0,0,0,0];
  for(let pot=0;pot<=2400;pot++){
    const stacks=stackHeights(pot);
    assert.equal(stacks.length,6);
    stacks.forEach((height,i)=>assert.ok(height>=last[i] && height<=10));
    last=stacks;
  }
  assert.deepEqual(stackHeights(0),[0,0,0,0,0,0]);
  assert.deepEqual(stackHeights(3),[3,0,0,0,0,0]);
  assert.deepEqual(last,[10,10,10,10,10,10]);
});
