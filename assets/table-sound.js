// Kenney Casino Audio 1.1, CC0. The mono WAV has 24 equal 200 ms slices.
// Read the fixed PCM layout before the first tap, without opening an AudioContext.
const RATE = 32000, SLOT = RATE / 5;
export function readFoley(bytes) {
  const view = new DataView(bytes);
  if (bytes.byteLength !== 44 + 24 * SLOT * 2 || view.getUint32(24,true) !== RATE ||
      view.getUint16(22,true) !== 1 || view.getUint16(34,true) !== 16 ||
      view.getUint32(36) !== 0x64617461) throw Error('Invalid table audio');
  const pcm = new Float32Array(24 * SLOT);
  for (let i = 0; i < pcm.length; i++) pcm[i] = view.getInt16(44 + i*2,true) / 32768;
  return pcm;
}
let bank, loading;
if (typeof window !== 'undefined' && typeof fetch === 'function') {
  loading = fetch(new URL('./table-foley.wav?v=20261216a', import.meta.url))
    .then(response => response.arrayBuffer())
    .then(bytes => { bank = readFoley(bytes); })
    .catch(() => { bank = null; })
    .finally(() => { loading = undefined; });
}

export function mixTable(name, pcm, variant = 0) {
  const preview = name === 'preview';
  const out = new Float32Array(RATE * (preview ? 2 : 1));
  let end = 0;
  const choose = (base, count, k = 0) => base + (variant + k) % count;
  function layer(slot, ms, volume) {
    const offset = Math.round(ms * RATE / 1000);
    for (let i = 0; i < SLOT; i++) out[offset + i] += pcm[slot*SLOT + i] * volume;
    end = Math.max(end, offset + SLOT);
  }
  function flip(ms, count) {
    // An edge sliding off the deck, then the broader face landing on felt.
    layer(choose(13,4), ms, .34);
    for (let i = 0; i < count; i++) {
      const slot = choose(17,4,i);
      const impact = [87,122,90,125][slot-17];
      layer(slot, ms + 138 + i*66 - impact, i === count-1 ? .79 : .64);
    }
  }
  function bet(ms, pile) {
    layer(choose(0,3), ms, .78);
    layer(choose(3,4), ms + 55, .53);
    layer(choose(7,3), ms + 91 + variant*6, .65);
    if (pile) {
      layer(11, ms + 76, .8);
      layer(12, ms + 191, .85);
      layer(10, ms + 306, .79);
      layer(choose(3,4,1), ms + 444, .46);
    }
  }
  switch (name) {
    case 'preview': bet(0,false); flip(470,3); flip(1040,1); break;
    case 'chips': case 'allIn': bet(0, name === 'allIn'); break;
    case 'card': case 'flop': flip(0, name === 'flop' ? 3 : 1); break;
    case 'deal':
      for (let i = 0; i < 4; i++) layer(choose(13,4,i), i*78, .56);
      break;
    case 'fold': layer(choose(21,2),0,.68); layer(23,55,.42); break;
    case 'win': layer(12,0,.77); layer(11,162,.82); layer(10,306,.8); layer(choose(7,3),440,.68); break;
    case 'loss': layer(11,0,.54); layer(12,148,.37); break;
    case 'split': layer(choose(7,3),0,.67); layer(choose(7,3,1),205,.67); break;
    default: throw Error('Unknown table sound');
  }
  // Leave the individual transients intact. Limit only the louder overlaps.
  for (let i=0; i<end; i++) out[i] = Math.tanh(out[i] * 1.14);
  return out.slice(0,end);
}

// Lightweight synthesis for the double knock and as a fallback during loading.
const KEY = 'holdem-table-sound-v1';
export function renderCue(name, rate) {
  if (name === 'preview') {
    const out = new Float32Array(Math.ceil(rate * 1.4));
    for (const [cue, ms] of [['chips',0],['flop',470],['card',1040]]) {
      out.set(renderCue(cue,rate), Math.round(rate * ms / 1000));
    }
    return out;
  }
  const samples = new Float32Array(Math.ceil(rate * 0.6));
  let end = 0;
  function hit(start, length, wave) {
    const offset = Math.round(start * rate);
    const count = Math.round(length * rate);
    for (let i = 0; i < count; i++) {
      const t = i / rate;
      const fade = Math.min(1, t * 1000, (count - i) * 300 / rate);
      samples[offset + i] += fade * wave(t);
    }
    end = Math.max(end, offset + count);
  }
  const sine = (hz, t) => Math.sin(2 * Math.PI * hz * t);
  const noise = () => Math.random() * 2 - 1;
  function slide(at, duration) {
    let low = 0;
    hit(at, duration, t => {
      low += 0.38 * (noise() - low);
      return 0.16 * low * Math.sin(Math.PI * t / duration);
    });
    hit(at + duration * 0.72, 0.041, t =>
      (0.14 * sine(460, t) + 0.11 * noise()) * Math.exp(-110 * t));
  }
  function note(at, hz, length, level) {
    hit(at, length, t => level * Math.min(1, t * 180) * Math.exp(-4 * t / length)
      * (sine(hz, t) + 0.24 * sine(2 * hz, t)));
  }
  if (name === 'deal' || name === 'flop' || name === 'card' || name === 'fold') {
    const count = name === 'deal' ? 4 : name === 'flop' ? 3 : 1;
    for (let i = 0; i < count; i++) slide(i * 0.052, name === 'fold' ? 0.15 : 0.075);
  } else if (name === 'chips' || name === 'allIn') {
    const times = name === 'allIn' ? [0, .023, .044, .081, .106, .139, .179] : [0, .036, .064];
    times.forEach((at, i) => {
      const hz = 1730 + (i * 293) % 760;
      hit(at, 0.062, t => Math.exp(-82 * t) *
        (0.14 * sine(hz, t) + 0.07 * sine(hz * 1.61, t) + 0.11 * noise()));
    });
  } else if (name === 'check') {
    for (const at of [0, .078]) hit(at, .057, t =>
      Math.exp(-86 * t) * (.23 * sine(265, t) + .06 * noise()));
  } else {
    const notes = {win: [523, 659, 784, 1047], loss: [392, 294], split: [494, 494]}[name];
    notes.forEach((hz, i) => note(i * .095, hz, .27, name === 'loss' ? .11 : .145));
  }
  return samples.slice(0, end);
}

export function actionCue(entry) {
  if (entry.type === 'street') return entry.cards.length === 3 ? 'flop' : 'card';
  if (['call', 'bet', 'raise'].includes(entry.type)) return entry.allIn ? 'allIn' : 'chips';
  if (entry.type === 'check' || entry.type === 'fold') return entry.type;
  return null;
}

export function createTableSound(button, test, status) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  let enabled = true, context, nextTime = 0, previousType, timeout;
  let previewSource, unlocking;
  let failure = '', testing = false;
  const playing = new Set(), buffers = new Map(), variants = new Map();
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch {}

  function draw() {
    if (!button) return;
    button.disabled = !Audio;
    button.textContent = !Audio ? '소리 미지원' : enabled ? '효과음 끄기' : '효과음 켜기';
    button.setAttribute('aria-pressed', String(Boolean(Audio && enabled)));
    if (test) {
      test.disabled = !Audio || !enabled || Boolean(loading);
      test.textContent = loading ? '소리 준비 중' : '소리 테스트';
    }
    if (!status) return;
    const ready = context?.state === 'running';
    const message = !Audio || !enabled ? '' : failure ||
      (bank === null ? '카드와 칩 소리를 불러오지 못해 기본 효과음을 사용해요.' :
       !ready ? '소리 테스트를 누르거나 게임을 시작하면 효과음이 재생돼요.' :
        testing ? '칩 → 플롭 세 장 → 카드 한 장 순서로 들려요.' : '');
    status.hidden = !message;
    status.textContent = message;
  }

  // WebKit may otherwise treat Web Audio as ambient sound. Restore the
  // previous session when the player leaves the table or mutes the game.
  function mediaMode(on) {
    try {
      const session = window.navigator?.audioSession;
      if (!session) return;
      if (on) {
        previousType ??= session.type;
        if (session.type !== 'playback') session.type = 'playback';
      } else if (previousType !== undefined) {
        if (session.type === 'playback') session.type = previousType;
        previousType = undefined;
      }
    } catch { /* Optional API. The context still works without it. */ }
  }

  function stop() {
    for (const source of playing) {
      try { source.stop(); } catch {}
    }
    playing.clear();
    unlocking = undefined;
    previewSource = undefined;
    nextTime = 0;
  }

  function release() {
    clearTimeout(timeout);
    stop();
    const old = context;
    context = undefined;
    buffers.clear();
    if (old) {
      old.onstatechange = null;
      try { old.close().catch(() => {}); } catch {}
    }
    mediaMode(false);
    testing = false;
    failure = '';
    draw();
  }

  function failed(ctx) {
    if (ctx !== context) return;
    release();
    failure = '효과음을 시작하지 못했어요. 소리 테스트를 다시 눌러 주세요.';
    draw();
  }

  // Create/resume and schedule the first sound in the tap handler itself.
  function unlock(previewing = false) {
    if (!enabled || !Audio || document.hidden) return;
    if (context?.state === 'closed') release();
    testing = previewing === true;
    mediaMode(true);
    failure = '';
    try {
      context ??= new Audio();
      const ctx = context;
      ctx.onstatechange = () => {
        if (ctx !== context) return;
        if (ctx.state === 'running') clearTimeout(timeout);
        else stop();
        draw();
      };
      if (ctx.state !== 'running') {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
          if (ctx.state !== 'running') failed(ctx);
        }, 1500);
        // Keep the first tap cue in the gesture, but never queue later bot
        // actions while the audio clock is suspended.
        unlocking = ctx;
        queueMicrotask(() => { if (unlocking === ctx) unlocking = undefined; });
        ctx.resume().then(() => {
          if (ctx === context) draw();
        }, () => failed(ctx));
      }
      draw();
    } catch { failed(context); }
  }

  function play(name) {
    if (!enabled || !name || !context || document.hidden) return;
    if (context.state !== 'running' && unlocking !== context) return;
    unlocking = undefined;
    try {
      if (previewSource) {
        previewSource.stop();
        previewSource = undefined;
        nextTime = 0;
      }
      const sampled = bank && name !== 'check';
      const variant = sampled ? ((variants.get(name) ?? -1) + 1) % 4 : 0;
      if (sampled) variants.set(name, variant);
      const key = sampled ? name + variant : name;
      if (!buffers.has(key)) {
        const rate = sampled ? RATE : context.sampleRate;
        const data = sampled ? mixTable(name, bank, variant) : renderCue(name, rate);
        const buf = context.createBuffer(1, data.length, rate);
        const channel = buf.getChannelData(0);
        // Boost quiet cues on phone speakers and soft-limit the peaks.
        if (sampled) channel.set(data);
        else for (let i = 0; i < data.length; i++) channel[i] = Math.tanh(data[i] * 2);
        buffers.set(key, buf);
      }
      const source = context.createBufferSource();
      source.buffer = buffers.get(key);
      source.connect(context.destination);
      if (name === 'preview') previewSource = source;
      source.onended = () => {
        playing.delete(source);
        if (source === previewSource) previewSource = undefined;
      };
      const time = Math.max(context.currentTime, nextTime);
      source.start(time);
      playing.add(source);
      nextTime = time + Math.min(source.buffer.duration, name === 'allIn' ? .32 : .16);
    } catch { failed(context); }
  }

  function preview() {
    // A fresh context also recovers an apparently running but stalled engine.
    release();
    unlock(true);
    play('preview');
  }
  if (test) test.onclick = preview;
  if (button) button.onclick = () => {
    enabled = !enabled;
    try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch {}
    if (enabled) preview();
    else release();
  };
  draw();
  loading?.then(draw);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stop();
      clearTimeout(timeout);
      mediaMode(false);
    } else if (context) {
      unlock();
    }
  });
  window.addEventListener('pagehide', release);
  return { unlock, play, stop, release };
}
