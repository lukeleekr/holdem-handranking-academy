import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarize} from '../assets/ledger.js';
const rows=[
  {room:'2-100',day:'2026-12-13',stats:{net:99}},
  {room:'legacy',day:'2026-12-14',text:'종료 스택 나 107칩 · 내 손익 +7칩'},
  {room:'6-50',day:'2026-12-14',stats:{net:-3}},
  {room:'6-100',day:'2026-12-15',stats:{net:11}},
  {room:'6-100',day:'2026-12-16',stats:{net:-20}},
];
test('range includes both Korean dates and merges old heads-up and cash hands',()=>{
  const {gain,loss,net,rows:included}=summarize(rows,'2026-12-14','2026-12-15');
  assert.deepEqual([gain,loss,net,included.length],[18,3,15,3]);
  assert.equal(summarize(rows,'2026-12-14','2026-12-14').net,4);
  assert.equal(summarize(rows,'','2026-12-14','legacy').net,7);
  assert.equal(summarize(rows,'2026-12-15','','6-100').net,-9);
  assert.equal(summarize(rows,'2026-12-15','2026-12-14').rows.length,0);
});
test('unreadable totals are distinguished from a real split',()=>{
  const result=summarize([{text:'미완료'},{stats:{net:0}},{text:'내 손익 -8칩'}]);
  assert.deepEqual([result.unknown,result.net],[1,-8]);
});
