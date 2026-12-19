import { createClock } from "./media.js";
import { createEnsemble } from "./ensemble.js";
import { getSample, prepareSounds } from "./packs.js";
const seats = {
  violin: -0.58,
  viola: 0.09,
  cello: 0.44,
  contrabass: 0.64,
  harp: -0.67,
  flute: -0.24,
  piccolo: -0.32,
  oboe: 0.13,
  clarinet: -0.12,
  bassoon: 0.26,
  horn: -0.44,
  trumpet: 0.24,
  trombone: 0.46,
  tuba: 0.58,
  timpani: -0.21,
  drum: 0.31,
  piano: -0.28,
  strings: -0.1,
};
function panFor(p) {
  if (p.original === "violin" && /II|2|二/.test(p.name)) return -0.31;
  return seats[p.original] ?? 0;
}
function resetControls(ch, part, t) {
  const events = part.controls || [];
  const i = locate(events, t, "t");
  ch.control = events[i]?.t <= t ? i : 0;
  ch.resetTime = t;
}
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
    if (c.audioWorklet && typeof AudioWorkletNode !== "undefined") {
      this.loadingEngine = createEnsemble(c, panFor, () => this.fallback(c))
        .then((engine) => {
          if (this.ctx !== c) {
            engine.dispose();
            return;
          }
          this.engine = engine;
          this.loadingEngine = null;
        })
        .catch(() => this.fallback(c));
    }
    comp.threshold.value = -12;
    comp.ratio.value = 5;
    comp.knee.value = 12;
    this.out = c.createGain();
    this.out.connect(comp).connect(c.destination);
    this.room = c.createConvolver();
    let ir = c.createBuffer(2, Math.floor(c.sampleRate * 2.35), c.sampleRate);
    for (let k = 0; k < 2; k++) {
      let x = ir.getChannelData(k);
      let tail = 0;
      for (let j = Math.round(c.sampleRate * 0.025); j < x.length; j++) {
        tail = tail * 0.72 + (Math.random() * 2 - 1) * 0.28;
        x[j] = tail * Math.exp((-6.8 * j) / x.length);
      }
      for (const ms of [16, 28, 39, 62])
        x[Math.round((c.sampleRate * (ms + k * 2)) / 1000)] =
          5 * Math.exp(-ms / 70);
    }
    this.room.buffer = ir;
    let wet = c.createGain();
    wet.gain.value = 0.135;
    this.room.connect(wet).connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    let arr = this.noise.getChannelData(0);
    for (let i = 0; i < arr.length; i++) arr[i] = Math.random() * 2 - 1;
  }
  fallback(ctx) {
    if (ctx !== this.ctx) return;
    const resume = this.playing;
    this.pause();
    this.engine?.dispose();
    this.engine = this.loadingEngine = null;
    if (resume) this.play();
  }
  async prepareSounds() {
    const score = this.score;
    const ready = await prepareSounds(score.parts);
    if (!ready || score !== this.score || !this.engine) return;
    this.engine.invalidate();
    if (this.playing) {
      try {
        this.engine.prepare(score);
        this.pos = this.time;
        this.anchor = this.ctx.currentTime;
        this.mix();
        this.engine.play(this);
      } catch {
        this.fallback(this.ctx);
      }
    }
  }
  get time() {
    return this.playing ? this.timeAt(this.ctx.currentTime) : this.pos;
  }
  timeAt(now) {
    const t = this.pos + Math.max(0, now - this.anchor) * this.rate;
    if (!this.loop || t < this.loop.b) return t;
    return this.loop.a + ((t - this.loop.b) % (this.loop.b - this.loop.a));
  }
  get stop() {
    return this.loop?.b ?? this.score.duration;
  }
  play() {
    if (this.playing) return;
    this.activate?.();
    this.init();
    if (this.pos >= this.stop - 0.001 || this.pos < (this.loop?.a ?? 0))
      this.pos = this.loop?.a ?? 0;
    const c = this.ctx;
    this.running = new Map();
    const bus = (this.bus = c.createGain());
    c.resume().catch(() => {
      if (this.bus === bus) this.pause();
    });
    this.bus.connect(this.out);
    this.bus.connect(this.room);
    if (this.loadingEngine || this.engine) {
      this.playing = true;
      this.anchor = Infinity;
      this.stopClock = createClock(this, true);
      this.state?.();
      const start = () => {
        if (!this.playing || this.bus !== bus || !this.engine) return;
        try {
          this.engine.prepare(this.score);
          this.engine.node.connect(bus);
          this.mix();
          this.anchor = c.currentTime + 0.035;
          this.engine.play(this);
        } catch {
          this.fallback(c);
        }
      };
      if (this.loadingEngine) this.loadingEngine.then(start);
      else start();
      return;
    }
    this.tickBus = c.createGain();
    this.tickBus.connect(this.bus);
    this.channels = this.score.parts.map((p, i) => {
      let gain = c.createGain(),
        pan = c.createStereoPanner();
      pan.pan.value = this.score.parts.length === 1 ? 0 : panFor(p);
      const expression = c.createGain();
      expression.connect(gain).connect(pan).connect(this.bus);
      const ch = {
        gain,
        expression,
        index: locate(p.notes, this.pos, "until"),
      };
      resetControls(ch, p, this.pos);
      return ch;
    });
    this.tickIndex = locate(this.score.clicks, this.pos, "t");
    this.playing = true;
    this.mix();
    this.cursorTime = this.anchor = c.currentTime + 0.026;
    this.cursorStart = this.pos;
    this.schedule();
    this.stopClock = createClock(this);
    this.state?.();
  }
  pause() {
    if (!this.playing) return;
    this.pos = Math.min(this.time, this.stop);
    this.playing = false;
    this.stopClock?.();
    this.state?.();
    let old = this.bus;
    if (this.engine) {
      this.engine.pause();
      this.engine.node.disconnect();
    }
    old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.004);
    for (const source of this.running.keys())
      source.stop(this.ctx.currentTime + 0.032);
    setTimeout(() => old.disconnect(), 42);
  }
  resetAudio() {
    // A pending resume may never settle. Keep the position and let the
    // next user gesture create a new context.
    this.pause();
    this.engine?.dispose();
    this.engine = this.loadingEngine = null;
    this.ctx.close().catch(() => {});
    this.ctx = null;
    this.onAudioStall?.();
  }
  seek(t) {
    const resume = this.playing;
    this.pause();
    this.pos = Math.max(0, Math.min(t, this.score.duration));
    if (this.loop && (this.pos < this.loop.a || this.pos >= this.loop.b)) {
      this.loop = null;
      this.onLoopChange?.();
    }
    if (resume) this.play();
    else this.position?.(true);
  }
  restart(fn) {
    const resume = this.playing;
    this.pause();
    fn();
    if (resume) this.play();
  }
  setRate(rate) {
    if (!Number.isFinite(rate) || rate <= 0 || rate === this.rate) return;
    if (this.playing && (this.engine || this.loadingEngine)) {
      const now = this.ctx.currentTime;
      this.pos = this.timeAt(now);
      this.anchor = Math.max(this.anchor, now);
      this.rate = rate;
      this.engine?.rate(this);
      this.position?.(true);
      return;
    }
    if (!this.playing || this.ctx.currentTime < this.anchor) {
      this.restart(() => (this.rate = rate));
      this.position?.(true);
      return;
    }
    // Keep sounding notes alive. Only future notes and clicks need requeuing.
    const now = this.ctx.currentTime;
    const pos = this.timeAt(now);
    for (const [source, voice] of this.running) {
      if (voice.at > now) {
        source.stop(now);
        this.running.delete(source);
      } else voice.retime?.(now, this.rate / rate);
    }
    this.rate = rate;
    this.pos = this.cursorStart = pos;
    this.anchor = this.cursorTime = now;
    const next = (events) => {
      const i = locate(events, pos, "t");
      return events[i]?.t <= pos ? i + 1 : i;
    };
    this.channels.forEach((ch, i) => {
      const part = this.score.parts[i];
      ch.expression.gain.cancelScheduledValues(now);
      resetControls(ch, part, pos);
      ch.index = next(part.notes);
    });
    this.tickIndex = next(this.score.clicks);
    this.schedule();
    this.position?.(true);
  }
  mix() {
    let solo = this.score.parts.some((p) => p.solo);
    this.score.parts.forEach((p, i) => {
      p.on = !p.mute && (!solo || p.solo);
      if (this.playing && !this.engine && !this.loadingEngine)
        this.channels[i].gain.gain.setTargetAtTime(
          p.on ? p.vol : 0,
          this.ctx.currentTime,
          0.007,
        );
    });
    if (this.playing) {
      if (this.engine) this.engine.mix(this);
      else if (!this.loadingEngine)
        this.tickBus.gain.setTargetAtTime(
          +this.met,
          this.ctx.currentTime,
          0.006,
        );
      this.out.gain.setTargetAtTime(this.master, this.ctx.currentTime, 0.006);
    }
  }
  schedule() {
    if (!this.playing) return;
    this.position?.();
    if (!this.loop && this.time >= this.stop) {
      this.pause();
      return;
    }
    if (this.engine || this.loadingEngine) return;
    // Schedule both sides of a loop boundary against the same audio clock.
    const horizon = this.ctx.currentTime + (document.hidden ? 1.9 : 0.18);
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
      this.channels.forEach((ch, i) => {
        const part = this.score.parts[i];
        ch.index = locate(part.notes, this.cursorStart, "until");
        resetControls(ch, part, this.cursorStart);
      });
      this.tickIndex = locate(this.score.clicks, this.cursorStart, "t");
    }
  }
  queue(ahead) {
    const at = (t) =>
      this.cursorTime +
      (Math.max(this.cursorStart, t) - this.cursorStart) / this.rate;
    this.channels.forEach((ch, i) => {
      const part = this.score.parts[i],
        { notes, controls = [] } = part;
      if (ch.resetTime !== undefined) {
        ch.expression.gain.setValueAtTime(1, at(ch.resetTime));
        ch.resetTime = undefined;
      }
      while (ch.control < controls.length && controls[ch.control].t < ahead) {
        const e = controls[ch.control++];
        ch.expression.gain.setTargetAtTime(
          e.volume * e.expression,
          at(e.t),
          0.006,
        );
      }
      while (ch.index < notes.length && notes[ch.index].t < ahead) {
        let n = notes[ch.index++];
        if (
          n.end > this.cursorStart + 0.001 &&
          at(Math.min(this.stop, n.end)) > this.ctx.currentTime
        )
          this.sound(
            ch.expression,
            part,
            n,
            Math.max(this.ctx.currentTime, at(n.t)),
            at(Math.min(this.stop, n.end)),
          );
      }
    });
    let clicks = this.score.clicks;
    while (this.tickIndex < clicks.length && clicks[this.tickIndex].t < ahead) {
      let beat = clicks[this.tickIndex++];
      if (
        beat.t >= this.cursorStart - 0.001 &&
        at(beat.t) >= this.ctx.currentTime - 0.03
      )
        this.hit(
          this.tickBus,
          at(beat.t),
          beat.accent ? 1430 : 980,
          0.22,
          0.065,
        );
    }
  }
  track(source, at, retime) {
    const active = this.running;
    active.set(source, { at, retime });
    source.onended = () => active.delete(source);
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
    this.track(s, at);
    s.start(at);
    s.stop(at + duration + 0.01);
  }
  sound(dest, part, n, at, end) {
    if (end <= at) return;
    const tone = part.tone,
      sample = getSample(part, n);
    if (!sample && tone === "drum") {
      this.hit(
        dest,
        at,
        n.p <= 36 ? 64 : 0,
        n.v * 0.3,
        n.p === 42 ? 0.055 : 0.24,
      );
      return;
    }
    const c = this.ctx,
      g = c.createGain(),
      filter = c.createBiquadFilter();
    let s;
    if (sample) {
      s = c.createBufferSource();
      if (!sample.buffer) {
        let values = sample.values;
        if (!values) {
          const bytes = Uint8Array.from(atob(sample.pcm), (x) =>
            x.charCodeAt(0),
          );
          values = new Int16Array(bytes.buffer);
        }
        sample.buffer = c.createBuffer(1, values.length, sample.sr);
        const output = sample.buffer.getChannelData(0);
        for (let i = 0; i < values.length; i++)
          output[i] = values[i] * sample.norm;
      }
      s.buffer = sample.buffer;
      s.loop = tone !== "drum";
      s.loopStart = sample.a / sample.sr;
      s.loopEnd = sample.b / sample.sr;
      s.playbackRate.value = 2 ** ((n.p - sample.root) / 12);
    } else {
      s = c.createOscillator();
      s.type = "triangle";
      s.frequency.value = 440 * 2 ** ((n.p - 69) / 12);
    }
    filter.type = "lowpass";
    filter.frequency.value = Math.min(
      0.46 * c.sampleRate,
      1500 + 13500 * n.v ** 1.6,
    );
    filter.Q.value = 0.45;
    const drum = tone === "drum",
      plucked = [
        "piano",
        "guitar",
        "harp",
        "pizz",
        "bass",
        "timpani",
        "bells",
        "marimba",
      ].includes(tone);
    if (drum) end = Math.max(end, at + Math.min(1.5, s.buffer.duration));
    const duration = end - at;
    const attack = Math.min(
      duration * 0.15,
      drum ? 0.001 : plucked ? 0.004 : tone === "strings" ? 0.042 : 0.019,
    );
    const release = drum
      ? 0.035
      : plucked
        ? 0.25
        : Math.min(0.18, 0.05 + duration * 0.22);
    const level =
      (sample ? (plucked ? 0.81 : 0.64) : 0.095) * Math.max(0.01, n.v ** 1.25);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + attack);
    const finish = () => {
      const decay = plucked
        ? Math.exp(-(end - at) * (tone === "piano" ? 0.45 : 1.6))
        : 0.92;
      g.gain.exponentialRampToValueAtTime(
        Math.max(0.00001, level * decay),
        end,
      );
      g.gain.setTargetAtTime(0, end, release / 4);
      s.stop(end + release + 0.005);
    };
    this.track(s, at, (now, scale) => {
      if (drum || end <= now) return;
      g.gain.cancelScheduledValues(end);
      end = Math.max(at + attack, now + (end - now) * scale);
      finish();
    });
    s.connect(filter).connect(g).connect(dest);
    s.start(at);
    finish();
  }
}
