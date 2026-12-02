// audio.js — every sound is synthesised with WebAudio. No audio files,
// no network. Engine hum, drift skid, countdown beeps, finish fanfare.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.skidSrc = null;
    this.skidGain = null;
    this.skidFilter = null;
    this.started = false;
  }

  // Call from any user gesture (keydown / click). Browsers require it.
  ensure() {
    if (this.started) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.started = true;
      this.buildEngine();
      this.buildSkid();
    } catch (err) {
      this.ctx = null;
    }
  }

  buildEngine() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 60;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 90;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(ctx.destination);
    this.engineOsc.start();
    this.engineOsc2.start();
  }

  buildSkid() {
    const ctx = this.ctx;
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.skidSrc = ctx.createBufferSource();
    this.skidSrc.buffer = buf;
    this.skidSrc.loop = true;
    this.skidFilter = ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 900;
    this.skidFilter.Q.value = 1.2;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSrc.connect(this.skidFilter);
    this.skidFilter.connect(this.skidGain);
    this.skidGain.connect(ctx.destination);
    this.skidSrc.start();
  }

  // Called every frame while racing: pitch follows speed, skid hisses.
  update(speedRatio, drifting, racing) {
    if (!this.ctx || this.muted) {
      if (this.engineGain) this.engineGain.gain.value = 0;
      if (this.skidGain) this.skidGain.gain.value = 0;
      return;
    }
    const t = this.ctx.currentTime;
    const target = racing ? 0.045 + speedRatio * 0.03 : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    const f = 55 + speedRatio * 190;
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(f * 1.5 + 4, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 2200, t, 0.1);
    this.skidGain.gain.setTargetAtTime(drifting && racing ? 0.09 : 0, t, 0.06);
  }

  setMuted(m) {
    this.muted = m;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, t, 0.02);
    if (this.skidGain) this.skidGain.gain.setTargetAtTime(0, t, 0.02);
  }

  beep(freq, dur = 0.12, type = 'sine', vol = 0.16) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch (err) { /* headless or blocked: stay silent */ }
  }

  countdownBeep(final) {
    this.beep(final ? 880 : 440, final ? 0.35 : 0.14, 'square', 0.14);
  }

  // Short rising fanfare when the player finishes.
  fanfare() {
    if (!this.ctx || this.muted) return;
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      window.setTimeout(() => this.beep(f, 0.22, 'triangle', 0.18), i * 130);
    });
  }
}
