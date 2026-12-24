const assert = require("node:assert/strict");
const { writeMidi } = require("midi-file");

// Offline regression: drive the real processor in a bare VM with fixed-constant
// PCM (not musical data), 48k, 128-sample blocks advancing currentFrame/currentTime.
function checkProcessor() {
  const { readFileSync } = require("node:fs");
  const { resolve } = require("node:path");
  const { runInNewContext } = require("node:vm");
  const SR = 48000;
  const messages = [];
  let processor,
    frame = 0,
    time = 0;
  const sandbox = {
    get currentFrame() {
      return frame;
    },
    get currentTime() {
      return time;
    },
    sampleRate: SR,
    AudioWorkletProcessor: class {
      port = { postMessage: (event) => messages.push(event) };
    },
    registerProcessor: (_, Type) => (processor = new Type()),
  };
  runInNewContext(
    readFileSync(resolve(__dirname, "ensemble-processor.js"), "utf8"),
    sandbox,
  );
  // Fixed-constant PCM: one sustained region, flat values, no musical content.
  const pcm = new Float32Array(4096).fill(0.5);
  const note = [0, 60, 60, 60, 100, 0]; // start, end, maxEnd, pitch, vel, sample
  processor.command({
    type: "score",
    tracks: [
      { tone: "piano", pan: 0, controls: [5, 0], notes: note },
      { tone: "strings", pan: 0, controls: [5, 0], notes: note },
    ],
    samples: [{ sr: SR, root: 60, norm: 1, a: 0, b: pcm.length, pcm }],
    clicks: [],
  });
  processor.command({
    type: "start",
    run: 7,
    stop: 60,
    rate: 1,
    pos: 0,
    anchor: 0,
  });
  frame = SR / 4; // Delayed first render must not skip the opening attack.
  const left = new Float32Array(128),
    right = new Float32Array(128);
  const outputs = [[left, right]];
  const run = (n) => {
    for (let i = 0; i < n; i++) {
      left.fill(0);
      right.fill(0);
      frame += 128;
      time = frame / SR;
      processor.process([], outputs);
    }
  };
  const energy = () => left.reduce((a, b) => a + Math.abs(b), 0);
  // Run past the strings attack (42 ms) into sustain.
  run(20);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, "anchored");
  assert.equal(messages[0].run, 7);
  assert(Math.abs(processor.pos - 2560 / SR) < 1e-6);
  const v = processor.voices.find((x) => x.active);
  assert(v && !v.attacking && v.level > 0.01, "note still sustaining");
  const held = processor.voices.filter((x) => x.active);
  assert.equal(held.length, 2);
  const original = v.sample;
  const replacement = { ...original, norm: 0.7 };
  processor.command({
    type: "samples",
    tracks: processor.tracks.map(({ notes }) => ({ notes: notes.slice() })),
    samples: [replacement],
  });
  assert.equal(v.sample, original);
  assert.equal(processor.samples[0], replacement);
  const boundary = left.at(-1);
  processor.command({ type: "pause" });
  run(1);
  assert(Math.abs(left[0] - boundary) < Math.abs(boundary) * 0.01);
  run(2);
  assert(Math.abs(left.at(-1)) < Math.abs(boundary) * 0.005);
  assert(processor.level < 1e-3, "pause fade reached near zero");
  assert.equal(processor.playing, false);
  run(2); // Fully paused: rendering stops, buffers stay silent.
  assert.equal(energy(), 0, "paused output is silent");
  const frozenPhase = v.phase,
    frozenLevel = held.map((voice) => [voice.phase, voice.level]);
  run(5); // paused: voices frozen in place.
  assert.equal(v.phase, frozenPhase, "phase frozen while paused");
  assert.deepEqual(
    held.map((voice) => [voice.phase, voice.level]),
    frozenLevel,
  );
  // Resume: no re-attack, phase continuous, audible again after the 6 ms fade.
  processor.command({
    type: "resume",
    stop: 60,
    rate: 1,
    pos: processor.pos,
    anchor: frame / SR,
  });
  assert(
    held.every((voice) => !voice.attacking),
    "resume must not re-attack",
  );
  run(1);
  assert.equal(left[0], 0);
  run(2);
  assert(left.at(-1) > 0, "fade ends inside a block without a gap");
  run(1);
  assert.equal(v.phase, frozenPhase + v.step * 4 * 128, "phase continuous");
  assert(energy() > 0.01, "audible 6 ms after resume");
  // Fade-out one block, then immediate resume: bus level never hits zero.
  processor.command({ type: "pause" });
  run(1);
  assert(processor.fadingOut && processor.level > 0, "mid-fade, not silent");
  const levelAtResume = processor.level;
  processor.command({
    type: "resume",
    stop: 60,
    rate: 1,
    pos: processor.pos,
    anchor: frame / SR,
  });
  run(1);
  assert(processor.level > levelAtResume, "resume after partial fade");
  assert(energy() > 0.001, "no silence after immediate resume");
  // Seek onto control [5, 0]: expression zero, output all zero afterwards.
  processor.command({
    type: "seek",
    stop: 60,
    rate: 1,
    pos: 5,
    anchor: frame / SR,
  });
  run(3);
  assert.equal(energy(), 0, "seek at control [0,0] yields all-zero output");
  console.log(
    "Offline processor: attack/pause freeze/resume continuity/seek-zero passed",
  );
}

if (require.main === module) checkProcessor();
// This tap runs beside the real processor, measuring output samples even
// while the page's event loop cannot receive messages or run timers.
const tap = `
class Tap extends AudioWorkletProcessor{
  process(inputs){
    const left=inputs[0][0];
    if(left)for(let i=0;i<left.length;i++){
      if(Math.abs(left[i])<0.001)continue;
      const t=(currentFrame+i)/sampleRate;
      if(this.last===undefined || t-this.last>0.06)this.port.postMessage(t);
      this.last=t;
    }
    return true;
  }
}
registerProcessor("tap",Tap);
`;
module.exports = async function verify(b, url) {
  const p = await b.newPage({
    hasTouch: true,
    viewport: { width: 1024, height: 768 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(10000);
  try {
    await p.addInitScript(() => {
      Object.defineProperties(navigator, {
        platform: { value: "MacIntel" },
        maxTouchPoints: { value: 5 },
        standalone: { value: true },
      });
      window.AudioWorkletNode = class extends AudioWorkletNode {
        constructor(ctx, name, opts) {
          super(ctx, name, opts);
          if (name === "honu-ensemble") {
            window.ensemble = this;
            window.ctx = ctx;
            this.addEventListener(
              "processorerror",
              () => (window.crashed = true),
            );
          }
        }
      };
    });
    await p.goto(url);
    await p.waitForSelector("#loading", { state: "hidden" });
    await p.tap("#play");
    await p.waitForFunction(() => window.ensemble && ctx.currentTime > 0.2);
    await p.evaluate(async (source) => {
      const url = URL.createObjectURL(
        new Blob([source], { type: "text/javascript" }),
      );
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      window.tap = new AudioWorkletNode(ctx, "tap");
      window.attacks = [];
      tap.port.onmessage = (e) => attacks.push(e.data);
      tap.connect(ctx.destination);
    }, tap);
    const frozen = await p.evaluate(async () => {
      await ctx.suspend();
      return ctx.currentTime;
    });
    await p.waitForFunction((t) => ctx.currentTime > t + 0.2, frozen);
    await p.tap("#play");
    const midi = writeMidi({
      header: { format: 0, ticksPerBeat: 480 },
      tracks: [
        [
          { type: "setTempo", deltaTime: 0, microsecondsPerBeat: 500000 },
          ...Array.from({ length: 12 }, (_, i) => [
            {
              type: "noteOn",
              deltaTime: i ? 384 : 0,
              channel: 0,
              noteNumber: 60,
              velocity: 100,
            },
            {
              type: "noteOff",
              deltaTime: 96,
              channel: 0,
              noteNumber: 60,
              velocity: 0,
            },
          ]).flat(),
          { type: "endOfTrack", deltaTime: 0 },
        ],
      ],
    });
    await p.setInputFiles("#file", {
      name: "pulse.mid",
      mimeType: "audio/midi",
      buffer: Buffer.from(midi),
    });
    await p.waitForFunction(
      () => document.querySelector("#title").textContent === "pulse",
    );
    await p.waitForSelector("#loading", { state: "hidden" });
    await p.evaluate(() => {
      document.querySelector("#play").click();
      ensemble.connect(tap);
      window.renders = 0;
      new MutationObserver(() => renders++).observe(
        document.querySelector("#notation"),
        { childList: true },
      );
    });
    await p.waitForFunction(() => attacks.length > 0);
    await p.evaluate(() => {
      document.querySelector("#staffBtn").click();
      requestAnimationFrame(() => {
        const until = performance.now() + 2050;
        while (performance.now() < until) {}
      });
    });
    await p.waitForSelector("#barGlow");
    await p.waitForFunction(() => attacks.length >= 6);
    const result = await p.evaluate(() => ({
      attacks,
      renders,
      crashed: !!window.crashed,
    }));
    assert(!result.crashed);
    assert.equal(result.renders, 1);
    for (let i = 1; i < 6; i++)
      assert(
        Math.abs(result.attacks[i] - result.attacks[0] - 0.5 * i) < 0.01,
        JSON.stringify(result),
      );
    assert.deepEqual(errors, []);
    console.log(
      "Worklet: measured MIDI attack times during 2050ms UI block",
      result,
    );
    // With the part muted, only the metronome should cross the loop.
    await p.tap("#play");
    await p.tap("#rollBtn");
    await p.tap(".track .mute");
    await p.tap("#met");
    await p.tap("#speed");
    await p.tap('[data-rate="2"]');
    await p.tap("#loop");
    await p.fill("#from", "1");
    await p.fill("#to", "1");
    await p.evaluate(() => {
      attacks.length = 0;
      document.querySelector("#apply").click();
      ensemble.connect(tap);
    });
    await p.waitForFunction(() => attacks.length > 0);
    await p.evaluate(() => {
      const until = performance.now() + 1300;
      while (performance.now() < until) {}
    });
    await p.waitForFunction(() => attacks.length >= 6);
    const beats = await p.evaluate(() => attacks.slice(0, 6));
    for (let i = 1; i < 6; i++)
      assert(
        Math.abs(beats[i] - beats[0] - 0.25 * i) < 0.005,
        JSON.stringify(beats),
      );
    console.log("Worklet: metronome at double tempo across loop", beats);
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await p.context().setOffline(true);
    await p.reload();
    await p.waitForSelector("#loading", { state: "hidden" });
    await p.tap("#play");
    await p.waitForFunction(() => window.ensemble && ctx.currentTime > 0.2);
    assert(!(await p.evaluate(() => !!window.crashed)));
    console.log("Offline AudioWorklet loaded");
    assert.deepEqual(errors, []);
  } finally {
    await p.close();
  }
};
