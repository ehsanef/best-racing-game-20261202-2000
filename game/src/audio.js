// All sound is synthesised with WebAudio: an engine hum that follows the
// car's speed, a skid hiss, countdown beeps and a finish fanfare. No audio
// files, nothing fetched. Sound starts on the first user gesture.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let skidSrc = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
      const len = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      skidSrc = ctx.createBufferSource();
      skidSrc.buffer = buffer;
      skidSrc.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidFilter.Q.value = 0.8;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter).connect(skidGain).connect(ctx.destination);
      skidSrc.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function tone(freq, at, dur, type = 'sine', vol = 0.18) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, ctx.currentTime + at);
    gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + at);
    osc.stop(ctx.currentTime + at + dur + 0.05);
  }

  return {
    ensure,
    get muted() { return muted; },
    toggleMute() { muted = !muted; if (engineGain) engineGain.gain.value = 0; if (skidGain) skidGain.gain.value = 0; return muted; },
    /** Call every frame with the player's speed fraction (0..1) and drift. */
    engine(speed01, drifting, racing) {
      if (!ctx || muted || !racing) {
        if (engineGain) engineGain.gain.value = 0;
        if (skidGain) skidGain.gain.value = 0;
        return;
      }
      engineOsc.frequency.value = 55 + speed01 * 165 + (drifting ? 18 : 0);
      engineFilter.frequency.value = 320 + speed01 * 1400;
      engineGain.gain.value = 0.028 + speed01 * 0.05;
      skidGain.gain.value = drifting ? 0.05 : 0;
    },
    beep(final) {
      if (!ensure()) return;
      tone(final ? 880 : 440, 0, final ? 0.5 : 0.18, 'square', 0.12);
    },
    click() { if (ensure()) tone(660, 0, 0.07, 'triangle', 0.1); },
    fanfare() {
      if (!ensure()) return;
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.34, 'triangle', 0.16));
    },
  };
}
