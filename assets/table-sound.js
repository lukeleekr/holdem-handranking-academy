// Small mono samples, synthesized once per cue. No network requests during play.
const KEY = 'holdem-table-sound-v1';
export function renderCue(name, rate) {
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
  let failure = '', testing = false;
  const playing = new Set(), buffers = new Map();
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch {}

  function draw() {
    if (!button) return;
    button.disabled = !Audio;
    button.textContent = !Audio ? '소리 미지원' : enabled ? '효과음 끄기' : '효과음 켜기';
    button.setAttribute('aria-pressed', String(Boolean(Audio && enabled)));
    if (test) test.disabled = !Audio || !enabled;
    if (!status) return;
    const ready = context?.state === 'running';
    const message = !Audio || !enabled ? '' : failure ||
      (!ready ? '소리 테스트를 누르거나 게임을 시작하면 효과음이 재생돼요.' :
        testing ? '네 음이 들리지 않으면 제어 센터에서 음량과 오디오 출력 기기를 확인하세요.' : '');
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
        ctx.resume().then(() => {
          if (ctx === context) draw();
        }, () => failed(ctx));
      }
      draw();
    } catch { failed(context); }
  }

  function play(name) {
    if (!enabled || !name || !context || document.hidden) return;
    try {
      if (!buffers.has(name)) {
        const data = renderCue(name, context.sampleRate);
        const buf = context.createBuffer(1, data.length, context.sampleRate);
        const channel = buf.getChannelData(0);
        // Boost quiet cues on phone speakers and soft-limit the peaks.
        for (let i = 0; i < data.length; i++) channel[i] = Math.tanh(data[i] * 2);
        buffers.set(name, buf);
      }
      const source = context.createBufferSource();
      source.buffer = buffers.get(name);
      source.connect(context.destination);
      source.onended = () => playing.delete(source);
      const time = Math.max(context.currentTime, nextTime);
      source.start(time);
      playing.add(source);
      nextTime = time + Math.min(source.buffer.duration, .16);
    } catch { failed(context); }
  }

  function preview() {
    // A fresh context also recovers an apparently running but stalled engine.
    release();
    unlock(true);
    play('win');
  }
  if (test) test.onclick = preview;
  if (button) button.onclick = () => {
    enabled = !enabled;
    try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch {}
    if (enabled) preview();
    else release();
  };
  draw();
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
