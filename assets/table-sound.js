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

export function createTableSound(button) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  let enabled = true, context, nextTime = 0;
  const playing = new Set(), buffers = new Map();
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch {}
  function draw() {
    if (!button) return;
    button.disabled = !Audio;
    button.textContent = !Audio ? '소리 미지원' : enabled ? '소리 켜짐' : '소리 꺼짐';
    button.setAttribute('aria-pressed', String(Boolean(Audio && enabled)));
  }
  function stop() {
    for (const source of playing) {
      try { source.stop(); } catch {}
    }
    playing.clear();
    nextTime = 0;
  }
  // Called inside a user gesture, including the tap that opens the game.
  function unlock() {
    if (!enabled || !Audio) return;
    try {
      context ??= new Audio();
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch { /* Audio is optional. */ }
  }
  function play(name) {
    if (!enabled || !name || !context || document.hidden) return;
    try {
      if (!buffers.has(name)) {
        const data = renderCue(name, context.sampleRate);
        const buf = context.createBuffer(1, data.length, context.sampleRate);
        buf.getChannelData(0).set(data);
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
    } catch { /* Never interrupt a hand for a failed sound. */ }
  }
  if (button) button.onclick = () => {
    enabled = !enabled;
    try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch {}
    draw();
    if (enabled) { unlock(); play('chips'); } else stop();
  };
  draw();
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);
  return { unlock, play, stop };
}
