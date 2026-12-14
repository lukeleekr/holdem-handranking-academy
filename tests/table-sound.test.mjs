import test from 'node:test';
import assert from 'node:assert/strict';
import { actionCue, createTableSound, renderCue } from '../assets/table-sound.js';

test('game events select the matching cue', () => {
  for (const type of ['raise', 'bet', 'call']) {
    assert.equal(actionCue({type}), 'chips');
    assert.equal(actionCue({type, allIn:true}), 'allIn');
  }
  for (const type of ['blind', 'refund']) assert.equal(actionCue({type}), null);
  for (const type of ['check', 'fold']) assert.equal(actionCue({type}), type);
  assert.equal(actionCue({type:'street',cards:[1,2,3]}), 'flop');
  assert.equal(actionCue({type:'street',cards:[4]}), 'card');
});

test('all ten sounds produce short, non-silent waveforms with headroom', () => {
  for (const rate of [44100,48000]) {
    for (const name of ['deal','card','flop','chips','allIn','check','fold','win','loss','split']) {
      const data = renderCue(name,rate);
      assert.ok(data.length > rate*.05 && data.length < rate*.6);
      const peak = data.reduce((p,x) => Math.max(p,Math.abs(x)),0);
      assert.ok(peak > .02 && peak < .6, name);
      assert.ok(Math.abs(data.at(-1)) < .005);
    }
  }
});

test('mute stops queued sounds, persists, and prevents a new context until enabled', () => {
  let created=0, stopped=0, pref;
  const starts=[];
  const button={setAttribute(){}};
  globalThis.window={ addEventListener(){}, AudioContext:class {
    constructor(){created++}
    state='running'; currentTime=1; sampleRate=44100;
    createBuffer(_,n,r){return {duration:n/r,getChannelData:()=>new Float32Array(n)}}
    createBufferSource(){return {connect(){},start(t){starts.push(t)},stop(){stopped++}}}
  }};
  globalThis.document={hidden:false,addEventListener(){}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>pref,setItem:(_,v)=>{pref=v}
  }});
  const s=createTableSound(button);
  assert.equal(created,0);
  s.unlock();s.play('fold');s.play('loss');
  assert.ok(starts[1]>starts[0]);
  button.onclick();s.play('card');
  assert.equal(stopped,2);
  assert.equal(starts.length,2);
  const restored=createTableSound(button);
  restored.unlock();
  assert.equal(created,1);
  button.onclick();
  assert.equal(starts.length,3);
  document.hidden=true;
  restored.play('win');
  assert.equal(starts.length,3);
});

function phone() {
  const audioSession = {type:'auto'};
  const calls = [], contexts = [], listeners = {};
  const testButton = {}, status = {}, button = {setAttribute(){}};
  class Context {
    constructor() {
      calls.push('init:' + audioSession.type);
      contexts.push(this);
    }
    state='suspended'; currentTime=0; sampleRate=48000;
    resume() {
      calls.push('resume:' + this.state);
      this.state='running';
      this.onstatechange?.();
      return Promise.resolve();
    }
    close(){ this.state='closed'; return Promise.resolve(); }
    createBuffer(_,n,r){return {duration:n/r,getChannelData:()=>new Float32Array(n)}}
    createBufferSource(){
      return {connect(){},start(){calls.push('play')},stop(){calls.push('stop')}};
    }
  }
  globalThis.window={navigator:{audioSession}, webkitAudioContext:Context,
    addEventListener:(event,fn)=>{listeners[event]=fn}};
  globalThis.document={hidden:false,addEventListener:(event,fn)=>{listeners[event]=fn}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,
    value:{getItem(){return null}, setItem(){}}});
  const sound=createTableSound(button,testButton,status);
  return {sound, button, testButton, status, audioSession, contexts, calls, listeners, Context};
}

test('direct entry waits for tap and preview uses media mode in the same gesture', () => {
  const {testButton, status, calls, contexts, button, audioSession} = phone();
  assert.deepEqual(calls,[]);
  assert.match(status.textContent,/소리 테스트/);
  testButton.onclick();
  assert.deepEqual(calls,['init:playback','resume:suspended','play']);
  assert.match(status.textContent,/칩 → 플롭/);
  testButton.onclick();
  assert.equal(contexts[0].state,'closed');
  assert.equal(contexts.length,2);
  button.onclick();
  assert.equal(audioSession.type,'auto');
  assert.equal(testButton.disabled,true);
  assert.equal(contexts[1].state,'closed');
});

test('iOS interruption stops old cues, resumes, and releases on exit', () => {
  const {sound, contexts, calls, listeners, audioSession} = phone();
  sound.unlock();
  sound.play('chips');
  document.hidden=true;
  listeners.visibilitychange();
  assert.equal(calls.at(-1),'stop');
  assert.equal(audioSession.type,'auto');
  contexts[0].state='interrupted';
  document.hidden=false;
  listeners.visibilitychange();
  assert.equal(calls.at(-1),'resume:interrupted');
  assert.equal(audioSession.type,'playback');
  sound.release();
  assert.equal(audioSession.type,'auto');
  assert.equal(contexts[0].state,'closed');
});

test('a rejected resume shows a retry and a stale rejection cannot break another attempt', async () => {
  const {testButton,status,Context,contexts} = phone();
  const resume=Context.prototype.resume;
  Context.prototype.resume=()=>Promise.reject(new Error('blocked'));
  testButton.onclick();
  await Promise.resolve();
  assert.match(status.textContent,/시작하지 못했어요/);
  testButton.onclick();
  Context.prototype.resume=resume;
  testButton.onclick();
  await Promise.resolve();
  assert.equal(contexts.at(-1).state,'running');
  assert.match(status.textContent,/칩 → 플롭/);
});

test('missing session API leaves standard audio available', () => {
  const {sound,calls}=phone();
  delete window.navigator.audioSession;
  sound.unlock();
  sound.play('flop');
  assert.equal(calls.at(-1),'play');
});

test('real table samples cover every variation and reproduce the preview in order', async () => {
  const {readFileSync}=await import('node:fs');
  const {readFoley,mixTable}=await import('../assets/table-sound.js');
  const pcm=readFoley(Uint8Array.from(readFileSync(new URL('../assets/table-foley.wav',import.meta.url))).buffer);
  for(const name of ['chips','allIn','flop','card','fold','deal','win','loss','split','preview']){
    for(let v=0;v<4;v++){
      const y=mixTable(name,pcm,v);
      const peak=y.reduce((p,x)=>Math.max(p,Math.abs(x)),0);
      assert.ok(peak>.18 && peak<1,name);
      assert.ok(Math.abs(y.at(-1))<.001);
    }
  }
  const preview=mixTable('preview',pcm);
  for(const [cue,ms] of [['chips',0],['flop',470],['card',1040]]){
    const y=mixTable(cue,pcm);
    assert.deepEqual(preview.slice(ms*32,ms*32+y.length),y);
  }
  assert.notDeepEqual(mixTable('chips',pcm,1),mixTable('chips',pcm,0));
  assert.ok(mixTable('flop',pcm).length > mixTable('card',pcm).length);
  assert.ok(mixTable('allIn',pcm).length > mixTable('chips',pcm).length);
});

test('no bot cues accumulate while a visible phone has interrupted audio',async()=>{
  const {sound,contexts,calls}=phone();
  sound.unlock();
  sound.play('chips');
  contexts[0].state='interrupted';
  contexts[0].onstatechange();
  await Promise.resolve();
  sound.play('flop');
  sound.play('card');
  assert.equal(calls.filter(x=>x==='play').length,1);
  sound.unlock();
  sound.play('check');
  assert.equal(calls.filter(x=>x==='play').length,2);
  sound.release();
});
