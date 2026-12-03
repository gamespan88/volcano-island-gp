// sound.js — a tiny WebAudio synth: engine hum, drift screech, countdown beeps
// and a finish jingle. No audio files, everything is oscillators and noise.
// One job: make noise when the race asks for it, and stay silent in shot mode.

export function createSound(enabled = true) {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (!enabled || ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
  }

  function beep(freq, dur, type = 'square', vol = 0.12, when = 0) {
    if (!enabled || !ctx || muted) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  return {
    unlock() { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume(); },
    engine(speedRatio, drifting) {
      if (!ctx || !engineOsc) return;
      const target = muted ? 0 : 0.028 + speedRatio * 0.05 + (drifting ? 0.02 : 0);
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165 + (drifting ? 22 : 0), ctx.currentTime, 0.06);
    },
    count(final) { beep(final ? 880 : 440, final ? 0.34 : 0.16, 'square', 0.14); },
    lap() { beep(660, 0.1, 'triangle', 0.12); beep(990, 0.16, 'triangle', 0.12, 0.09); },
    jingle() {
      [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.22, 'triangle', 0.13, i * 0.13));
    },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
  };
}
