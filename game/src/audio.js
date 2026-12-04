// WebAudio synthesis only: ambient pad, thrust hum, scan ping, pickup chime,
// docking tone. No audio files, no network. Audio starts only after a user gesture.
export function createAudio() {
  const audio = {
    ctx: null,
    muted: false,
    padGain: null,
    thrustGain: null,
    thrustOsc: null,
    started: false,
  };

  audio.ensure = function ensure() {
    if (audio.started) {
      if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      audio.ctx = ctx;
      // Ambient pad: two detuned triangle oscillators through a lowpass, slow LFO.
      const padGain = ctx.createGain();
      padGain.gain.value = 0.05;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.connect(padGain);
      padGain.connect(ctx.destination);
      const o1 = ctx.createOscillator();
      o1.type = 'triangle';
      o1.frequency.value = 110;
      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.value = 164.8;
      const o3 = ctx.createOscillator();
      o3.type = 'sine';
      o3.frequency.value = 55;
      o1.connect(filter); o2.connect(filter); o3.connect(filter);
      o1.start(); o2.start(); o3.start();
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.02;
      lfo.connect(lfoGain);
      lfoGain.connect(padGain.gain);
      lfo.start();
      audio.padGain = padGain;
      // Thrust hum: sawtooth + filtered noise, gain follows thrusting.
      const thrustGain = ctx.createGain();
      thrustGain.gain.value = 0;
      const thrustFilter = ctx.createBiquadFilter();
      thrustFilter.type = 'lowpass';
      thrustFilter.frequency.value = 320;
      const tOsc = ctx.createOscillator();
      tOsc.type = 'sawtooth';
      tOsc.frequency.value = 68;
      tOsc.connect(thrustFilter);
      thrustFilter.connect(thrustGain);
      thrustGain.connect(ctx.destination);
      tOsc.start();
      audio.thrustGain = thrustGain;
      audio.thrustOsc = tOsc;
      audio.started = true;
    } catch {
      // No audio in this browser: the game stays silent, never crashes.
    }
  };

  audio.setMuted = function setMuted(m) {
    audio.muted = m;
    if (audio.padGain) audio.padGain.gain.value = m ? 0 : 0.05;
    if (audio.thrustGain && !audio.thrustingNow) audio.thrustGain.gain.value = 0;
  };

  audio.setThrust = function setThrust(on) {
    audio.thrustingNow = on;
    if (!audio.ctx || !audio.thrustGain) return;
    const target = on && !audio.muted ? 0.06 : 0;
    audio.thrustGain.gain.setTargetAtTime(target, audio.ctx.currentTime, 0.08);
  };

  function blip(freq, dur, type, vol, when) {
    if (!audio.ctx || audio.muted) return;
    const t0 = audio.ctx.currentTime + (when || 0);
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol || 0.12, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(audio.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  audio.ping = function ping() {
    blip(880, 0.7, 'sine', 0.14);
    blip(1320, 0.5, 'sine', 0.06, 0.05);
  };
  audio.chime = function chime() {
    blip(660, 0.25, 'sine', 0.12);
    blip(990, 0.35, 'sine', 0.12, 0.07);
  };
  audio.dock = function dock() {
    blip(392, 0.3, 'triangle', 0.14);
    blip(523, 0.4, 'triangle', 0.14, 0.12);
    blip(659, 0.5, 'triangle', 0.12, 0.24);
  };
  audio.win = function win() {
    [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.5, 'triangle', 0.12, i * 0.13));
  };
  audio.hit = function hit() {
    if (!audio.ctx || audio.muted) return;
    const t0 = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(140, t0);
    osc.frequency.exponentialRampToValueAtTime(50, t0 + 0.18);
    gain.gain.setValueAtTime(0.12, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
    osc.connect(gain);
    gain.connect(audio.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.25);
  };
  return audio;
}
