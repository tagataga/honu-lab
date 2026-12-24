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
    // playing is the intent behind the button; phase tracks the audio clock.
    this.playing = false;
    this.phase = "paused";
    this.suspendTimer = null;
    this.recovering = null;
    this.fading = new Map();
  }
  get audible() {
    return (
      this.master > 0 &&
      (this.met || this.score.parts.some((p) => p.on && p.vol > 0))
    );
  }
  cancelPendingSuspend() {
    clearTimeout(this.suspendTimer);
    this.suspendTimer = null;
  }
  // One shared entry for every recovery trigger: a suspended or interrupted
  // context, returning to the page, a frozen clock, or a play that never took.
  recover(force = false) {
    if (!this.playing || !this.ctx) return Promise.resolve();
    const ctx = this.ctx,
      bus = this.bus;
    // Concurrent triggers share one in-flight recovery bound to ctx and bus.
    if (this.recovering?.ctx === ctx && this.recovering?.bus === bus)
      return this.recovering.promise;
    this.cancelPendingSuspend();
    if (this.phase !== "starting") {
      this.phase = "recovering";
      this.state?.();
    }
    const promise = (async () => {
      let timer;
      try {
        await Promise.race([
          (async () => {
            if (force || ctx.state !== "running") {
              // WebKit can report "running" with a frozen clock: cycle once.
              if (ctx.state === "running") await ctx.suspend();
              if (!this.playing || this.ctx !== ctx || this.bus !== bus) return;
              await ctx.resume();
            }
            // A stale callback must never touch a newer playback.
            if (!this.playing || this.ctx !== ctx || this.bus !== bus) return;
            // onstatechange -> settled() may already have published.
            if (this.phase === "playing" && ctx.state === "running") return;
            if (ctx.state !== "running") throw Error("Audio clock unavailable");
            this.settled(ctx, bus);
          })(),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(Error("Audio recovery timed out")),
              2000,
            );
          }),
        ]);
      } catch {
        if (this.playing && this.ctx === ctx && this.bus === bus)
          this.resetAudio();
      } finally {
        clearTimeout(timer);
        if (this.recovering?.promise === promise) this.recovering = null;
      }
    })();
    this.recovering = { ctx, bus, promise };
    return promise;
  }
  disconnectFading() {
    for (const [bus, timer] of this.fading) {
      clearTimeout(timer);
      bus.disconnect();
    }
    this.fading.clear();
  }
  suspendAudio(immediate = false) {
    this.cancelPendingSuspend();
    if (this.playing || !this.ctx) return;
    if (!immediate) {
      this.suspendTimer = setTimeout(() => this.suspendAudio(true), 200);
      return;
    }
    this.disconnectFading();
    if (this.ctx.state === "running" || this.ctx.state === "interrupted")
      this.ctx.suspend().catch(() => {});
  }
  load(score) {
    const replacing = !!this.score;
    this.pause();
    this.resumable = false;
    this.score = score;
    this.pos = 0;
    this.loop = null;
    this.rate = 1;
    this.reset();
    if (replacing) this.position?.(true);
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
    c.onstatechange = () => {
      if (this.ctx !== c) return;
      if (!this.playing) {
        // A delayed resume can complete after pause or pagehide.
        if (this.suspendTimer === null && c.state === "running")
          this.suspendAudio(true);
        return;
      }
      // Suspended or interrupted mid-play: one shared recovery entry.
      if (c.state === "running") this.settled(c, this.bus);
      else this.recover();
    };
    if (c.audioWorklet && typeof AudioWorkletNode !== "undefined") {
      this.loadingEngine = createEnsemble(
        c,
        panFor,
        () => this.fallback(c),
        (type, anchor) => {
          if (!this.playing || this.ctx !== c) return;
          if (type === "anchored") {
            this.anchor = anchor;
            this.position?.(true);
            return;
          }
          if (type === "ended") {
            this.pos = this.endTime;
            this.pause();
          } else if (type === "loop" && this.loop) {
            // The render thread can wrap one quantum ahead of currentTime.
            const t = this.time;
            this.position?.(
              true,
              this.loop.b - t < 0.03 * this.rate ? this.loop.a : t,
            );
          }
        },
      )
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
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    let arr = this.noise.getChannelData(0);
    for (let i = 0; i < arr.length; i++) arr[i] = Math.random() * 2 - 1;
  }
  // Rebuild the reverb bus; the IR itself is generated once per context.
  initRoom() {
    const c = this.ctx;
    if (this.room) {
      if (this.roomSource && this.roomSource === this.engine?.node)
        this.roomSource.disconnect(this.room);
      this.roomSource = null;
      this.room.disconnect();
      this.wet.disconnect();
    }
    if (!this.ir || this.ir.sampleRate !== c.sampleRate) {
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
      this.ir = ir;
    }
    this.room = c.createConvolver();
    this.room.buffer = this.ir;
    this.wet = c.createGain();
    this.wet.gain.value = 0.135;
    this.room.connect(this.wet).connect(this.out);
  }
  fallback(ctx) {
    if (ctx !== this.ctx) return;
    const resume = this.playing;
    this.pause(true);
    this.engine?.dispose();
    this.engine = this.loadingEngine = null;
    if (resume) this.play();
  }
  async prepareSounds() {
    const score = this.score;
    const ready = await prepareSounds(score.parts);
    if (!ready || score !== this.score || !this.engine) return;
    try {
      this.engine.refresh(score);
    } catch {
      this.fallback(this.ctx);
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
  // Where the transport ends: the loop end when looping, else the score end.
  get endTime() {
    return this.loop?.b ?? this.score.duration;
  }
  play() {
    this.cancelPendingSuspend();
    if (this.playing) {
      // The intent is set but audio never started (or Web froze the clock
      // while still reporting "running"). Retry through the shared path.
      const ctx = this.ctx;
      if (ctx && (ctx.state !== "running" || this.clockStalled))
        this.recover(true);
      return;
    }
    if (document.hidden && !this.audible) {
      this.suspendAudio(true);
      this.state?.();
      return;
    }
    this.activate?.();
    this.init();
    this.initRoom();
    if (this.pos >= this.endTime - 0.001 || this.pos < (this.loop?.a ?? 0))
      this.pos = this.loop?.a ?? 0;
    const c = this.ctx;
    this.running = new Map();
    const bus = (this.bus = c.createGain());
    this.playing = true;
    this.phase = "starting";
    this.scheduledUntil = null;
    this.soundingEnd = undefined;
    this.clockStalled = false;
    this.channels = null;
    this.anchor = Infinity;
    this.onStateChange?.();
    this.bus.connect(this.out);
    this.bus.connect(this.room);
    // The shared recovery path owns resume and its timeout; a context that
    // is already running keeps the synchronous start below.
    if (c.state !== "running") this.recover(true);
    if (this.loadingEngine || this.engine) {
      this.stopClock = createClock(this, true);
      const start = () => {
        if (!this.playing || this.bus !== bus || !this.engine) return;
        try {
          this.engine.prepare(this.score);
          this.engine.node.connect(this.out);
          this.engine.node.connect(this.room);
          this.roomSource = this.engine.node;
          this.mix();
          if (!this.playing) return;
          this.settled(c, bus);
        } catch {
          this.fallback(c);
        }
      };
      if (this.loadingEngine) this.loadingEngine.then(start);
      // start() -> settled() publishes synchronously when ctx is already running.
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
        skipped: [],
        index: locate(p.notes, this.pos, "until"),
      };
      resetControls(ch, p, this.pos);
      return ch;
    });
    this.tickIndex = locate(this.score.clicks, this.pos, "t");
    this.skippedClicks = [];
    this.loopPass = 0;
    this.cursorStart = this.pos;
    this.mix();
    if (!this.playing) return;
    this.stopClock = createClock(this);
    // Already running: start synchronously, keeping seek/rate notifications.
    if (c.state === "running") {
      this.phase = "playing";
      this.cursorTime = this.anchor = c.currentTime + 0.026;
      this.schedule();
      this.state?.();
    }
  }
  // Publish media playback and position only once the clock is actually
  // running and the engine or channels are ready.
  settled(c, bus) {
    if (!this.playing || this.ctx !== c || this.bus !== bus) return;
    if (c.state !== "running") return;
    if (this.loadingEngine || (!this.engine && !this.channels)) return;
    if (this.phase === "playing") return;
    // The audio clock stopped with the transport. Keep both anchor and pos.
    if (Number.isFinite(this.anchor)) {
      this.phase = "playing";
      this.schedule();
      this.state?.();
      return;
    }
    // Fresh start (Infinity anchor): anchor and start the transport now.
    this.phase = "playing";
    if (this.engine) {
      if (this.resumable) {
        // Continuation: no rewind, anchor at the current clock.
        this.anchor = c.currentTime;
        this.engine.play(this, "resume");
      } else {
        this.anchor = c.currentTime + 0.035;
        this.engine.play(this, "start");
      }
    } else {
      this.rebaseChannels(c.currentTime);
    }
    this.state?.();
  }
  // Rebuild the compatibility transport from the current position after the
  // clock froze or resumed: stop stale sources, re-anchor the cursor and
  // requeue notes and clicks from here.
  rebaseChannels(now) {
    for (const source of this.running.keys()) source.stop(now + 0.02);
    this.running.clear();
    this.cursorTime = this.anchor = now + 0.02;
    this.cursorStart = this.pos;
    this.scheduledUntil = now + 0.02;
    this.soundingEnd = undefined;
    this.channels.forEach((ch, i) => {
      const part = this.score.parts[i];
      ch.skipped.length = 0;
      ch.index = locate(part.notes, this.pos, "until");
      resetControls(ch, part, this.pos);
    });
    this.tickIndex = locate(this.score.clicks, this.pos, "t");
    this.skippedClicks = [];
    this.loopPass = 0;
    this.schedule();
  }
  pause(restarting = false) {
    if (!this.playing) return;
    this.pos = Math.min(this.time, this.endTime);
    // Only a mid-playback pause can be resumed; load/seek/restart/end clear it.
    this.resumable =
      this.phase === "playing" &&
      !restarting &&
      this.pos < this.endTime - 0.001;
    this.playing = false;
    this.phase = "paused";
    this.stopClock?.();
    this.stopClock = null;
    const old = this.bus;
    this.bus = null;
    if (this.engine) {
      // Keep the node connected; the processor fades out over 8 ms.
      this.engine.pause();
    }
    this.wet?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.004);
    old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.004);
    for (const source of this.running.keys())
      source.stop(this.ctx.currentTime + 0.032);
    if (document.hidden) old.disconnect();
    else {
      const timer = setTimeout(() => {
        old.disconnect();
        this.fading.delete(old);
      }, 42);
      this.fading.set(old, timer);
    }
    if (!restarting) {
      this.suspendAudio(document.hidden);
      this.state?.();
    }
  }
  resetAudio() {
    // A pending resume may never settle. Keep the position and let the
    // next user gesture create a new context.
    this.pause();
    this.resumable = false;
    this.cancelPendingSuspend();
    this.disconnectFading();
    this.recovering = null;
    this.ctx.onstatechange = null;
    this.engine?.dispose();
    this.engine = this.loadingEngine = null;
    this.ctx.close().catch(() => {});
    this.ctx = null;
    this.onAudioStall?.();
  }
  // Hard stop: pause, drop any resume intent, clear the loop, rewind to the
  // top and tell the engine the run is over.
  stop() {
    this.pause(true);
    this.resumable = false;
    if (this.loop) {
      this.loop = null;
      this.onLoopChange?.();
    }
    this.pos = 0;
    this.engine?.stop();
    this.suspendAudio(document.hidden);
    this.state?.();
  }
  seek(t) {
    if (!Number.isFinite(t)) return;
    this.resumable = false;
    this.pos = Math.max(0, Math.min(t, this.score.duration));
    if (this.loop && (this.pos < this.loop.a || this.pos >= this.loop.b)) {
      this.loop = null;
      this.onLoopChange?.();
    }
    if (!this.playing) {
      this.position?.(true);
      this.onStateChange?.();
      return;
    }
    if (this.phase !== "playing") {
      this.anchor = Infinity;
      this.onStateChange?.();
      return;
    }
    // Live seek without rebuilding the clock: isolate the reverb, reconnect
    // the wet send and re-anchor the transport in place.
    if (this.seekBus !== this.bus) {
      this.seekBus = this.bus;
      queueMicrotask(() => (this.seekBus = null));
      this.bus.disconnect(this.room);
      this.initRoom();
      this.bus.connect(this.room);
      if (this.engine) {
        this.roomSource = this.engine.node;
        this.engine.node.connect(this.room);
      }
    }
    if (this.engine) {
      this.anchor = this.ctx.currentTime + 0.012;
      this.engine.play(this, "seek");
    } else {
      const now = this.ctx.currentTime;
      for (const ch of this.channels)
        ch.expression.gain.cancelScheduledValues(now);
      this.rebaseChannels(now);
    }
    this.position?.(true);
    this.onStateChange?.();
  }
  restart(fn) {
    const resume = this.playing;
    this.pause(true);
    this.resumable = false;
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
      if (this.playing) this.restart(() => (this.rate = rate));
      else {
        this.rate = rate;
        this.position?.(true);
      }
      return;
    }
    // Keep sounding notes alive. Only future notes and clicks need requeuing.
    const now = this.ctx.currentTime;
    const pos = this.timeAt(now);
    const scale = this.rate / rate;
    for (const [source, voice] of this.running) {
      if (voice.at > now) {
        source.stop(now);
        this.running.delete(source);
      } else voice.retime?.(now, scale);
    }
    this.rate = rate;
    this.pos = this.cursorStart = pos;
    this.anchor = this.cursorTime = now;
    this.scheduledUntil = null;
    this.loopPass = 0;
    const next = (events) => {
      const i = locate(events, pos, "t");
      return events[i]?.t <= pos ? i + 1 : i;
    };
    this.channels.forEach((ch, i) => {
      const part = this.score.parts[i];
      ch.expression.gain.cancelScheduledValues(now);
      resetControls(ch, part, pos);
      ch.index = next(part.notes);
      // Future events are queued again. Retain only sounding muted notes.
      ch.skipped = ch.skipped.filter((n) => n.at <= now && n.end > now);
      for (const n of ch.skipped) n.end = now + (n.end - now) * scale;
    });
    this.skippedClicks = [];
    this.tickIndex = next(this.score.clicks);
    this.schedule();
    this.position?.(true);
  }
  mix() {
    const solo = this.score.parts.some((p) => p.solo);
    for (const p of this.score.parts) p.on = !p.mute && (!solo || p.solo);
    if (!this.playing) return;
    if (document.hidden && !this.audible) return this.pause();
    const now = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(this.master, now, 0.006);
    if (this.loadingEngine) return;
    if (this.engine) return this.engine.mix(this);
    this.channels.forEach((ch, i) => {
      const p = this.score.parts[i];
      ch.gain.gain.setTargetAtTime(p.on ? p.vol : 0, now, 0.007);
      if (!p.on || !p.vol) return;
      for (const { note, at, end, elapsed } of ch.skipped)
        if (end > now)
          this.sound(ch.expression, p, note, Math.max(now, at), end, elapsed);
      ch.skipped.length = 0;
    });
    this.tickBus.gain.setTargetAtTime(+this.met, now, 0.006);
    if (this.met) {
      for (const { beat, at } of this.skippedClicks)
        if (at >= now) this.click(beat, at);
      this.skippedClicks.length = 0;
    }
  }
  schedule() {
    if (!this.playing) return;
    // While starting the transport is not established yet; never schedule
    // channels or clicks against an Infinity anchor.
    if (this.phase === "starting" || this.phase === "recovering") return;
    if (!this.loop && this.time >= this.endTime) {
      this.pause();
      return;
    }
    if (this.engine || this.loadingEngine) return;
    const now = this.ctx.currentTime;
    // Gap relocation: the compatibility clock stalled (frozen tab, suspended
    // context). Re-anchor the cursor at the audible position; notes already
    // sounding across the gap keep playing and are never re-triggered.
    if (this.scheduledUntil != null && now > this.scheduledUntil + 0.03) {
      const soundingEnd = this.scheduledUntil;
      this.cursorTime = now;
      this.cursorStart = this.timeAt(now);
      this.channels.forEach((ch, i) => {
        const part = this.score.parts[i];
        ch.index = locate(part.notes, this.cursorStart, "until");
        resetControls(ch, part, this.cursorStart);
        ch.skipped.length = 0;
      });
      this.tickIndex = locate(this.score.clicks, this.cursorStart, "t");
      this.skippedClicks = [];
      // Endpoint already scheduled before the gap: notes still sounding
      // across it must not be re-triggered.
      this.soundingEnd = soundingEnd;
    }
    if (this.loop) {
      // The lookahead cursor can be several passes ahead of the audible one.
      const elapsed = Math.max(0, now - this.anchor) * this.rate;
      const pass = Math.floor(
        (this.pos + elapsed - this.loop.a) / (this.loop.b - this.loop.a),
      );
      if (pass !== this.loopPass) {
        this.loopPass = pass;
        this.position?.(true);
      }
    }
    for (const ch of this.channels) {
      if (!ch.skipped.length) continue;
      let active = 0;
      for (const n of ch.skipped) if (n.end > now) ch.skipped[active++] = n;
      ch.skipped.length = active;
    }
    if (this.skippedClicks[0]?.at < now)
      this.skippedClicks = this.skippedClicks.filter((x) => x.at >= now);
    // Schedule both sides of a loop boundary against the same audio clock.
    const horizon = now + (document.hidden ? 1.9 : 0.18);
    while (this.cursorTime < horizon) {
      const end =
        this.cursorTime + (this.endTime - this.cursorStart) / this.rate;
      this.queue(
        Math.min(
          this.endTime,
          this.cursorStart + (horizon - this.cursorTime) * this.rate,
        ),
      );
      this.soundingEnd = undefined;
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
    // Record the new horizon: scheduling has now covered up to here.
    this.scheduledUntil = Math.max(this.scheduledUntil ?? 0, horizon);
  }
  queue(ahead) {
    const at = (t) =>
      this.cursorTime +
      (Math.max(this.cursorStart, t) - this.cursorStart) / this.rate;
    this.channels.forEach((ch, i) => {
      const part = this.score.parts[i],
        { notes, controls = [] } = part;
      if (ch.resetTime !== undefined) {
        const e = controls[ch.control];
        const level = e?.t <= ch.resetTime ? e.volume * e.expression : 1;
        ch.expression.gain.setValueAtTime(level, at(ch.resetTime));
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
        const n = notes[ch.index++];
        const end = at(Math.min(this.endTime, n.end));
        if (n.end <= this.cursorStart + 0.001 || end <= this.ctx.currentTime)
          continue;
        const start = Math.max(this.ctx.currentTime, at(n.t));
        // Across a gap relocation: soundingEnd holds the old scheduling
        // horizon. A note already sounding across the gap resumes mid-note
        // with an elapsed amount converted to a sample offset. Late drums
        // and near-expired sounds are dropped.
        if (this.soundingEnd !== undefined && n.t < this.cursorStart) {
          const elapsed = this.cursorStart - n.t;
          if (
            this.cursorTime - elapsed / this.rate < this.soundingEnd ||
            part.tone === "drum" ||
            end - start < 0.05
          )
            continue;
          if (part.on && part.vol)
            this.sound(ch.expression, part, n, start, end, elapsed);
          else ch.skipped.push({ note: n, at: start, end, elapsed });
          continue;
        }
        if (part.on && part.vol) this.sound(ch.expression, part, n, start, end);
        else ch.skipped.push({ note: n, at: start, end });
      }
    });
    let clicks = this.score.clicks;
    while (this.tickIndex < clicks.length && clicks[this.tickIndex].t < ahead) {
      const beat = clicks[this.tickIndex++],
        start = at(beat.t);
      if (
        beat.t < this.cursorStart - 0.001 ||
        start < this.ctx.currentTime - 0.03
      )
        continue;
      if (this.met) this.click(beat, start);
      else this.skippedClicks.push({ beat, at: start });
    }
  }
  click(beat, at) {
    this.hit(this.tickBus, at, beat.accent ? 1430 : 980, 0.22, 0.065);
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
  sound(dest, part, n, at, end, elapsed = 0) {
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
    // Resumed mid-note after a gap: short fade-in, decay compensated for the
    // elapsed part, and the sample restarts from the elapsed offset.
    const resumed = elapsed > 0 && !drum;
    const attack = resumed
      ? Math.min(0.012, duration * 0.15)
      : Math.min(
          duration * 0.15,
          drum ? 0.001 : plucked ? 0.004 : tone === "strings" ? 0.042 : 0.019,
        );
    const release = drum
      ? 0.035
      : plucked
        ? 0.25
        : Math.min(0.18, 0.05 + duration * 0.22);
    const decayRate = tone === "piano" ? 0.45 : 1.6;
    const level =
      (sample ? (plucked ? 0.81 : 0.64) : 0.095) *
      Math.max(0.01, n.v ** 1.25) *
      (plucked ? Math.exp((-elapsed * decayRate) / this.rate) : 1);
    let offset = 0;
    if (resumed && sample) {
      // Score seconds elapsed -> audio seconds -> buffer seconds at the
      // sample playback rate. Wrap into the loop region only past loopEnd.
      const rate = s.playbackRate.value;
      const span = Math.max(0.001, (sample.b - sample.a) / sample.sr);
      offset = (elapsed / this.rate) * rate;
      if (offset >= s.loopEnd)
        offset = s.loopStart + ((offset - s.loopStart) % span);
    }
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + attack);
    const finish = () => {
      const decay = plucked ? Math.exp(-(end - at) * decayRate) : 0.92;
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
    if (sample) s.start(at, offset);
    else s.start(at);
    finish();
  }
}
