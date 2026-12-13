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
