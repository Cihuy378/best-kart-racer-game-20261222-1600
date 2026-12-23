// audio.js — tiny WebAudio bleeps, all synthesised, no files.
// The context only starts after a key press, so nothing autoplays.

let ctx = null;
let engineOsc = null;
let engineGain = null;

export function wakeAudio() {
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return;
  }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    ctx = null;
  }
}

function tone(freq, seconds, type = "square", volume = 0.05, slideTo = null) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + seconds);
  gain.gain.setValueAtTime(volume, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + seconds);
}

export const sfx = {
  countBeep() { tone(440, 0.16, "square", 0.06); },
  goBeep() { tone(880, 0.42, "square", 0.07); },
  pickup() { tone(660, 0.1, "triangle", 0.06, 990); },
  itemReady() { tone(784, 0.12, "triangle", 0.06); setTimeout(() => tone(1046, 0.16, "triangle", 0.06), 90); },
  boost() { tone(220, 0.5, "sawtooth", 0.045, 880); },
  spin() { tone(720, 0.55, "square", 0.05, 140); },
  bump() { tone(120, 0.12, "square", 0.07, 70); },
  horn() { tone(196, 0.4, "sawtooth", 0.08, 392); },
  lap() { tone(587, 0.14, "triangle", 0.06); setTimeout(() => tone(880, 0.22, "triangle", 0.06), 120); },
  finish() {
    [523, 659, 784, 1046].forEach((f, i) =>
      setTimeout(() => tone(f, 0.3, "triangle", 0.07), i * 150));
  },
};

// A soft engine hum whose pitch follows speed; started on race start.
export function engine(speedRatio, boosting) {
  if (!ctx) return;
  if (!engineOsc) {
    engineOsc = ctx.createOscillator();
    engineGain = ctx.createGain();
    engineOsc.type = "triangle";
    engineGain.gain.value = 0.0;
    engineOsc.connect(engineGain).connect(ctx.destination);
    engineOsc.start();
  }
  const freq = 55 + speedRatio * 165 + (boosting ? 40 : 0);
  engineOsc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.08);
  engineGain.gain.setTargetAtTime(speedRatio > 0.02 ? 0.028 : 0.0, ctx.currentTime, 0.1);
}

export function engineOff() {
  if (ctx && engineGain) engineGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.1);
}
