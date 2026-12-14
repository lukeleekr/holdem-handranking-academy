import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createReview, markedAnswers } from '../assets/hand-review.js';

const load = (legacy = {}, onError = assert.fail) =>
  createReview(['AA', 'TT', 'AKs', 'AKo'], legacy, onError);

beforeEach(() => {
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value)
  }});
});

test('only eligible pairs, no fallback to unplayed hands, no unranked cells', () => {
  const review = load();
  assert.deepEqual(review.pending(1, true), []);
  review.grade([['AA', false], ['TT', true], ['AKs', false], ['72o', false]]);
  assert.deepEqual(review.pending(1, true), ['AA']);
  assert.deepEqual(review.pending(2, false), []);
  review.grade([['AKs', false], ['AA', false], ['AKo', true]]);
  assert.deepEqual(review.pending(2, true), ['AA']);
  assert.deepEqual(review.pending(2, false), ['AA', 'AKs']);
  assert.deepEqual(review.pending(3, false), []);
});

test('reuses the old totals and step once, even after reload', () => {
  const rec = {TT:{n:5,c:2,step:2},AA:{n:7,c:4,step:3},AKs:{n:6,c:6,step:5}};
  const review = load(rec);
  assert.deepEqual(review.pending(3, true), ['TT']);
  review.grade([['TT',true]]);
  assert.deepEqual(load(rec).pending(1, false), []);
  assert.equal(rec.TT.step, 2);
  assert.equal(load(rec).get('TT').errors, 3);
});

test('only three consecutive correct answers clear a hand, a new error reopens it', () => {
  const review = load();
  for (const correct of [false,true,true,false,true,true]) review.grade([['TT',correct]]);
  assert.deepEqual(load().pending(2,true), ['TT']);
  review.grade([['TT',true]]);
  assert.deepEqual(load().pending(2,true), []);
  review.grade([['TT',false]]);
  assert.deepEqual(load().get('TT'), {errors:3,streak:0});
});

test('unavailable storage keeps current session usable and warns the player', () => {
  let warned = false;
  localStorage.setItem = () => { throw Error('quota'); };
  const review = load({}, () => {warned = true;});
  review.grade([['AA',false]]);
  assert.ok(warned);
  assert.deepEqual(review.pending(1,true), ['AA']);
});

test('blank cells in both spatial modes preserve streaks and error counts',()=>{
  const cells=[{h:'AA',g:1},{h:'TT',g:3},{h:'AKo',g:3}];
  const review=load();
  review.grade([['AA',true]]);
  for(let round=0;round<2;round++){
    const selected=new Set(['TT','AKo']);
    review.grade(markedAnswers(cells,selected,x=>x.g===3));
    const painted=new Map([['TT',1],['AKo',3]]);
    review.grade(markedAnswers(cells,painted,x=>painted.get(x.h)===x.g));
  }
  assert.deepEqual(load().get('AA'),{errors:0,streak:1});
  assert.deepEqual(load().pending(2,true),['TT']);
  assert.deepEqual(load().get('AKo'),{errors:0,streak:3});
});
