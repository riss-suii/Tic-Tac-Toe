// Sound effects, synthesized with the Web Audio API (no audio files needed).
// Browsers keep audio locked until the first click/tap, so call unlock() from a click handler.
class GameAudio {
  constructor() {
    this.storeKey = "marioTicTacToeMuted";
    this.ctx = null;
    this.master = null;
    this.muted = this.loadMuted();
  }

  loadMuted() {
    try {
      return localStorage.getItem(this.storeKey) === "1";
    } catch (e) {
      return false;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    try {
      localStorage.setItem(this.storeKey, this.muted ? "1" : "0");
    } catch (e) {
      // storage unavailable: mute still works for this visit
    }
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // Create / resume the AudioContext. Safe to call on every click.
  unlock() {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return false;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
      return true;
    } catch (e) {
      return false;
    }
  }

  // One note. `when` is seconds from now.
  tone({ freq, to = null, start = 0, duration = 0.12, type = "square", volume = 0.25 }) {
    if (this.muted || !this.unlock()) return;
    const t0 = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + duration);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  noise({ start = 0, duration = 0.05, volume = 0.15 }) {
    if (this.muted || !this.unlock()) return;
    const t0 = this.ctx.currentTime + start;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);

    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(this.master);
    source.start(t0);
  }

  // Block hit ("bump")
  bump() {
    this.tone({ freq: 140, to: 70, duration: 0.1, type: "square", volume: 0.3 });
  }

  // Coin
  coin() {
    this.tone({ freq: 988, duration: 0.07, type: "square", volume: 0.2 });
    this.tone({ freq: 1319, start: 0.07, duration: 0.3, type: "square", volume: 0.2 });
  }

  // Dice tumbling: short rattle
  roll() {
    for (let i = 0; i < 6; i++) {
      this.noise({ start: i * 0.15, duration: 0.05, volume: 0.18 });
      this.tone({ freq: 300 + Math.random() * 300, start: i * 0.15, duration: 0.04, type: "triangle", volume: 0.12 });
    }
  }

  // Button press
  click() {
    this.tone({ freq: 660, duration: 0.05, type: "square", volume: 0.15 });
  }

  // A mark placed on the board: bump then coin
  mark() {
    this.bump();
    setTimeout(() => this.coin(), 90);
  }

  // Opponent / Bowser move
  enemyMark() {
    this.tone({ freq: 220, to: 110, duration: 0.12, type: "sawtooth", volume: 0.22 });
  }

  // "goes first!" jingle
  start() {
    [523, 659, 784].forEach((freq, i) => this.tone({ freq, start: i * 0.09, duration: 0.12, volume: 0.2 }));
  }

  // Stage clear
  win() {
    [523, 659, 784, 1047, 784, 1047].forEach((freq, i) =>
      this.tone({ freq, start: i * 0.11, duration: 0.14, volume: 0.22 })
    );
  }

  // Game over
  lose() {
    [392, 370, 349, 330].forEach((freq, i) =>
      this.tone({ freq, start: i * 0.2, duration: 0.22, type: "triangle", volume: 0.28 })
    );
  }

  draw() {
    this.tone({ freq: 440, duration: 0.15, type: "triangle", volume: 0.22 });
    this.tone({ freq: 440, start: 0.2, duration: 0.25, type: "triangle", volume: 0.22 });
  }
}
