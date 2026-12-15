import bank from "./bank.json";
import { locate } from "./scores.js";
export class Player {
  constructor() {
    this.pos = 0;
    this.rate = 1;
    this.master = 0.76;
    this.met = false;
    this.playing = false;
  }
  load(score) {
    this.pause();
    this.score = score;
    this.pos = 0;
    this.loop = null;
    this.rate = 1;
    this.reset();
  }
  reset() {
    this.score.parts.forEach((p, i) =>
      Object.assign(p, {
        vol: [0.85, 0.74, 0.77, 0.82][i] ?? 0.78,
        mute: false,
        solo: false,
        tone: p.original,
      }),
    );
    this.mix();
  }
  init() {
    if (this.ctx) return;
    const c = (this.ctx = new AudioContext()),
      comp = c.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 5;
    comp.knee.value = 12;
    this.out = c.createGain();
    this.out.connect(comp).connect(c.destination);
    this.room = c.createConvolver();
    let ir = c.createBuffer(2, Math.floor(c.sampleRate * 1.45), c.sampleRate);
    for (let k = 0; k < 2; k++) {
      let x = ir.getChannelData(k);
      for (let j = 0; j < x.length; j++)
        x[j] = (Math.random() * 2 - 1) * (1 - j / x.length) ** 3;
    }
    this.room.buffer = ir;
    let wet = c.createGain();
    wet.gain.value = 0.135;
    this.room.connect(wet).connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    let arr = this.noise.getChannelData(0);
    for (let i = 0; i < arr.length; i++) arr[i] = Math.random() * 2 - 1;
  }
  get time() {
    if (!this.playing) return this.pos;
    const t =
      this.pos + Math.max(0, this.ctx.currentTime - this.anchor) * this.rate;
    if (!this.loop || t < this.loop.b) return t;
    return this.loop.a + ((t - this.loop.b) % (this.loop.b - this.loop.a));
  }
  get stop() {
    return this.loop?.b ?? this.score.duration;
  }
  play() {
    this.init();
    this.ctx.resume();
    if (this.pos >= this.stop - 0.001 || this.pos < (this.loop?.a ?? 0))
      this.pos = this.loop?.a ?? 0;
    if (this.playing) return;
    const c = this.ctx;
    this.running = new Set();
    this.bus = c.createGain();
    this.bus.connect(this.out);
    this.bus.connect(this.room);
    this.tickBus = c.createGain();
    this.tickBus.connect(this.bus);
    this.channels = this.score.parts.map((p, i) => {
      let gain = c.createGain(),
        pan = c.createStereoPanner();
      pan.pan.value =
        this.score.parts.length === 1 ? 0 : [-0.47, 0.43, -0.19, 0.18][i % 4];
      gain.connect(pan).connect(this.bus);
      return { gain, index: locate(p.notes, this.pos, "until") };
    });
    this.tickIndex = locate(this.score.clicks, this.pos, "t");
    this.playing = true;
    this.mix();
    this.cursorTime = this.anchor = c.currentTime + 0.026;
    this.cursorStart = this.pos;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 28);
  }
  pause() {
    if (!this.playing) return;
    this.pos = Math.min(this.time, this.stop);
    this.playing = false;
    clearInterval(this.timer);
    let old = this.bus;
    old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.004);
    for (const source of this.running)
      source.stop(this.ctx.currentTime + 0.032);
    setTimeout(() => old.disconnect(), 42);
  }
  seek(t) {
    const resume = this.playing;
    this.pause();
    this.pos = Math.max(0, Math.min(t, this.score.duration));
    if (this.loop && (this.pos < this.loop.a || this.pos >= this.loop.b))
      this.loop = null;
    if (resume) this.play();
  }
  restart(fn) {
    const resume = this.playing;
    this.pause();
    fn();
    if (resume) this.play();
  }
  mix() {
    let solo = this.score.parts.some((p) => p.solo);
    this.score.parts.forEach((p, i) => {
      p.on = !p.mute && (!solo || p.solo);
      if (this.playing)
        this.channels[i].gain.gain.setTargetAtTime(
          p.on ? p.vol : 0,
          this.ctx.currentTime,
          0.007,
        );
    });
    if (this.playing) {
      this.tickBus.gain.setTargetAtTime(+this.met, this.ctx.currentTime, 0.006);
      this.out.gain.setTargetAtTime(this.master, this.ctx.currentTime, 0.006);
    }
  }
  schedule() {
    if (!this.loop && this.time >= this.stop) {
      this.pause();
      return;
    }
    // Schedule both sides of a loop boundary against the same audio clock.
    const horizon = this.ctx.currentTime + 0.16;
    while (this.cursorTime < horizon) {
      const end = this.cursorTime + (this.stop - this.cursorStart) / this.rate;
      this.queue(
        Math.min(
          this.stop,
          this.cursorStart + (horizon - this.cursorTime) * this.rate,
        ),
      );
      if (!this.loop || end >= horizon) break;
      const length = (this.loop.b - this.loop.a) / this.rate;
      this.cursorStart = this.loop.a;
      this.cursorTime =
        end +
        Math.max(0, Math.floor((this.ctx.currentTime - end) / length)) * length;
      this.channels.forEach(
        (ch, i) =>
          (ch.index = locate(
            this.score.parts[i].notes,
            this.cursorStart,
            "until",
          )),
      );
      this.tickIndex = locate(this.score.clicks, this.cursorStart, "t");
    }
  }
  queue(ahead) {
    const at = (t) =>
      this.cursorTime +
      (Math.max(this.cursorStart, t) - this.cursorStart) / this.rate;
    this.channels.forEach((ch, i) => {
      const { notes, tone } = this.score.parts[i];
      while (ch.index < notes.length && notes[ch.index].t < ahead) {
        let n = notes[ch.index++];
        if (n.end > this.cursorStart + 0.001)
          this.sound(
            ch.gain,
            tone,
            n,
            at(n.t),
            at(Math.min(this.stop, n.end)),
            i,
          );
      }
    });
    let clicks = this.score.clicks;
    while (this.tickIndex < clicks.length && clicks[this.tickIndex].t < ahead) {
      let beat = clicks[this.tickIndex++];
      if (beat.t >= this.cursorStart - 0.001)
        this.hit(
          this.tickBus,
          at(beat.t),
          beat.accent ? 1430 : 980,
          0.22,
          0.065,
        );
    }
  }
  hit(dest, at, freq, volume, duration) {
    let c = this.ctx,
      s = freq ? c.createOscillator() : c.createBufferSource(),
      g = c.createGain();
    if (freq) s.frequency.value = freq;
    else s.buffer = this.noise;
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    s.connect(g).connect(dest);
    s.start(at);
    s.stop(at + duration + 0.01);
  }
  sound(dest, tone, n, at, end, index) {
    if (tone === "drum") {
      if (n.p <= 36) this.hit(dest, at, 64, n.v * 0.48, 0.28);
      else
        this.hit(
          dest,
          at,
          0,
          n.v * (n.p <= 40 ? 0.3 : 0.14),
          n.p === 42 ? 0.055 : 0.22,
        );
      return;
    }
    const c = this.ctx,
      s = c.createBufferSource(),
      g = c.createGain();
    let sample = bank[tone].reduce((a, b) =>
      Math.abs(b.root - n.p) < Math.abs(a.root - n.p) ? b : a,
    );
    if (!sample.buffer) {
      const str = atob(sample.pcm),
        pcm = new Uint8Array(str.length);
      for (let i = 0; i < str.length; i++) pcm[i] = str.charCodeAt(i);
      const values = new Int16Array(pcm.buffer);
      sample.buffer = c.createBuffer(1, values.length, sample.sr);
      const channel = sample.buffer.getChannelData(0);
      for (let i = 0; i < values.length; i++)
        channel[i] = values[i] * sample.norm;
    }
    s.buffer = sample.buffer;
    s.loop = true;
    s.loopStart = sample.a / sample.sr;
    s.loopEnd = sample.b / sample.sr;
    const ratio =
      2 ** ((n.p - sample.root + (index % 2 ? 0.012 : -0.012)) / 12);
    s.playbackRate.value = ratio;
    const plucked = ["piano", "pizz", "guitar"].includes(tone);
    let level = (plucked ? 0.84 : 0.62) * Math.max(0.025, n.v);
    const duration = end - at;
    let attack = plucked ? 0.003 : Math.min(0.024, duration * 0.15),
      release = plucked ? 0.21 : Math.min(0.105, duration * 0.34);
    let decay = plucked
      ? Math.exp(-duration * (tone === "piano" ? 0.55 : 2.1))
      : 0.91;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + attack);
    g.gain.exponentialRampToValueAtTime(
      Math.max(0.00001, level * decay),
      Math.max(at + attack, end - 0.012),
    );
    g.gain.linearRampToValueAtTime(0, end + release);
    let active = this.running;
    s.onended = () => active.delete(s);
    active.add(s);
    s.connect(g).connect(dest);
    s.start(at);
    s.stop(end + release + 0.005);
  }
}
