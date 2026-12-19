const assert = require("node:assert/strict");
const { writeMidi } = require("midi-file");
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
