// All sound is synthesized with WebAudio oscillators — no audio files, no
// network. The context only starts after the player's first gesture, as browsers
// require, and M toggles it off entirely.
let ctx = null;
let muted = false;

export function ensureAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function tone(freq, dur, type, gain, slideTo) {
  if (!ctx || muted) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch {
    // Sound is garnish; a failure here must never break the game.
  }
}

/** One named sound effect. */
export function sfx(name) {
  if (!ctx || muted) return;
  switch (name) {
    case 'pickup': tone(660, 0.09, 'sine', 0.12); tone(990, 0.12, 'sine', 0.1); break;
    case 'chop': tone(180, 0.08, 'square', 0.08, 90); break;
    case 'build': tone(140, 0.16, 'triangle', 0.16, 70); tone(220, 0.1, 'triangle', 0.1); break;
    case 'eat': tone(520, 0.07, 'sine', 0.12, 780); break;
    case 'hurt': tone(160, 0.25, 'sawtooth', 0.14, 60); break;
    case 'howl': tone(420, 0.9, 'sine', 0.06, 640); break;
    case 'alpha': tone(180, 1.4, 'sawtooth', 0.1, 420); tone(90, 1.4, 'sine', 0.08, 60); break;
    case 'bear': tone(70, 1.2, 'sawtooth', 0.14, 45); tone(55, 1.2, 'sine', 0.1, 38); break;
    case 'upgrade': tone(520, 0.1, 'triangle', 0.12, 660); tone(780, 0.16, 'triangle', 0.1, 1040); break;
    case 'trap': tone(900, 0.06, 'square', 0.14, 200); tone(120, 0.2, 'square', 0.12, 50); break;
    case 'fish': tone(700, 0.1, 'sine', 0.12, 1100); tone(1050, 0.14, 'sine', 0.1, 1400); break;
    case 'splash': tone(300, 0.18, 'sine', 0.08, 140); break;
    case 'lantern': tone(520, 0.12, 'triangle', 0.1, 780); tone(780, 0.16, 'triangle', 0.08); break;
    case 'torch': tone(300, 0.2, 'sine', 0.1, 520); break;
    case 'night': tone(98, 1.2, 'sine', 0.07, 65); break;
    case 'over': tone(220, 0.5, 'triangle', 0.12, 55); tone(110, 0.9, 'triangle', 0.1, 40); break;
    default: break;
  }
}
