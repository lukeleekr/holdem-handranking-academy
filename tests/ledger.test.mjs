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

import {signed} from '../assets/ledger.js';
import {createHistory} from '../assets/hand-history.js';

test('loss zero and legacy signed thousands',()=>{
  assert.equal(signed(-summarize(rows,'','','legacy').loss),'0');
  assert.equal(summarize([{text:'내 손익 -1,250칩\n메모'}]).net,-1250);
  assert.equal(summarize([{text:'내 손익 +1,2칩'}]).unknown,1);
});

test('retry retains failed writes and never replaces a settled hand',async t=>{
  const data=new Map();
  const storage={};
  for(const [name,fn] of Object.entries({
    getItem:k=>storage[k]??null,setItem:(k,v)=>storage[k]=v,removeItem:k=>delete storage[k]
  }))Object.defineProperty(storage,name,{value:fn});
  const db={transaction(){
    const tx={objectStore:()=>({
      getKey(id){
        const request={result:data.has(id)?id:undefined};
        queueMicrotask(()=>{request.onsuccess();tx.oncomplete();});
        return request;
      },
      add(row){assert.ok(!data.has(row.id));data.set(row.id,row);}
    })};
    return tx;
  }};
  let offline=true;
  for(const [key,value] of Object.entries({localStorage:storage,indexedDB:{open(){
    const request={result:db};
    queueMicrotask(()=>offline?request.onerror():request.onsuccess());
    return request;
  }}})){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key]);
  }
  const row={id:'game/1',day:'2026-12-14',text:'내 손익 +1칩'};
  const history=createHistory();
  assert.equal(await history.save(row,false),false);
  assert.equal(Object.keys(storage).length,1);
  offline=false;
  assert.equal(await createHistory().retry(),1);
  assert.equal(Object.keys(storage).length,0);
  assert.equal(await history.retry(),0);
  assert.equal(await history.save({...row,text:'내 손익 +10칩'},false),false);
  assert.deepEqual([...data.values()],[row]);
});
