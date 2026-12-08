"use client";

/** Tiny procedural sound engine (WebAudio, no external assets). */
type SfxName =
  | "step"
  | "door"
  | "lock"
  | "alarm"
  | "flash"
  | "ability"
  | "shadow"
  | "pick"
  | "ui"
  | "event"
  | "win"
  | "lose"
  | "capture";

class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  ambience: { osc: OscillatorNode[]; gain: GainNode; noise: AudioBufferSourceNode | null } | null = null;
  volume = 0.6;
  muted = false;
  private lastStep = 0;

  init() {
    if (this.ctx) return;
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume * 0.7;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  resume() {
    this.init();
    if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
  }

  setVolume(v: number, muted: boolean) {
    this.volume = v;
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : v * 0.7;
  }

  private env(dur: number, peak = 0.5) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.master!);
    return g;
  }

  private tone(freq: number, dur: number, type: OscillatorType, peak = 0.4, slideTo?: number) {
    if (!this.ctx || !this.master || this.muted) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), this.ctx.currentTime + dur);
    osc.connect(this.env(dur, peak));
    osc.start();
    osc.stop(this.ctx.currentTime + dur + 0.05);
  }

  private noise(dur: number, peak = 0.3, filterFreq = 900, q = 1) {
    if (!this.ctx || !this.master || this.muted) return;
    const ctx = this.ctx;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = filterFreq;
    bp.Q.value = q;
    src.connect(bp);
    bp.connect(this.env(dur, peak));
    src.start();
  }

  play(name: SfxName, intensity = 1) {
    if (!this.ctx || this.ctx.state !== "running") return;
    switch (name) {
      case "step": {
        const now = performance.now();
        if (now - this.lastStep < 260) return;
        this.lastStep = now;
        this.noise(0.07, 0.09 * intensity, 380, 1.4);
        break;
      }
      case "door":
        this.tone(160, 0.5, "sawtooth", 0.1, 90);
        this.noise(0.4, 0.07, 320, 0.8);
        break;
      case "lock":
        this.noise(0.08, 0.22, 2200, 6);
        this.tone(900, 0.06, "square", 0.09, 500);
        break;
      case "alarm":
        this.tone(880, 0.25, "square", 0.16, 660);
        this.tone(660, 0.3, "square", 0.1, 880);
        break;
      case "flash":
        this.tone(1400, 0.07, "sine", 0.08, 900);
        break;
      case "ability":
        this.tone(420, 0.35, "triangle", 0.14, 900);
        this.noise(0.25, 0.05, 1600, 2);
        break;
      case "shadow":
        this.tone(70, 1.1, "sine", 0.2, 44);
        this.noise(0.9, 0.06, 240, 0.6);
        break;
      case "pick":
        this.tone(1200, 0.05, "square", 0.07, 1600);
        break;
      case "ui":
        this.tone(660, 0.06, "sine", 0.06, 880);
        break;
      case "event":
        this.tone(220, 0.9, "sine", 0.15, 110);
        this.tone(330, 1.2, "triangle", 0.07, 165);
        break;
      case "win":
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.5, "triangle", 0.12), i * 130));
        break;
      case "lose":
        [392, 330, 262, 196].forEach((f, i) => setTimeout(() => this.tone(f, 0.6, "sine", 0.12), i * 160));
        break;
      case "capture":
        this.tone(180, 0.6, "sawtooth", 0.18, 60);
        this.noise(0.5, 0.11, 500, 1);
        break;
    }
  }

  startAmbience() {
    this.init();
    if (!this.ctx || !this.master || this.ambience) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    gain.connect(this.master);
    const oscs: OscillatorNode[] = [];
    const mk = (type: OscillatorType, freq: number, g: number) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og);
      og.connect(gain);
      o.start();
      oscs.push(o);
      return o;
    };
    mk("sine", 55, 0.5);
    mk("sine", 55.6, 0.5);
    mk("triangle", 110.3, 0.2);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.03;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lfo.start();
    oscs.push(lfo);
    let noiseSrc: AudioBufferSourceNode | null = null;
    try {
      const len = ctx.sampleRate * 4;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 340;
      const ng = ctx.createGain();
      ng.gain.value = 0.5;
      src.connect(lp);
      lp.connect(ng);
      ng.connect(gain);
      src.start();
      noiseSrc = src;
    } catch {
      noiseSrc = null;
    }
    this.ambience = { osc: oscs, gain, noise: noiseSrc };
  }

  stopAmbience() {
    if (!this.ambience) return;
    try {
      this.ambience.noise?.stop();
      this.ambience.osc.forEach((o) => o.stop());
    } catch {
      /* ignore */
    }
    this.ambience = null;
  }
}

export const audio = new AudioEngine();
