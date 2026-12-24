const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");
const { chromium } = require("playwright-core");

// Count sample and beat accesses directly. Audio silence alone would also pass
// if the processor still rendered every muted sample and multiplied by zero.
function checkProcessor() {
  let processor,
    reads = 0,
    checks = 0;
  runInNewContext(
    readFileSync(resolve(__dirname, "ensemble-processor.js"), "utf8"),
    {
      sampleRate: 48000,
      AudioWorkletProcessor: class {
        port = {};
      },
      registerProcessor: (_, Type) => (processor = new Type()),
    },
  );
  const pcm = new Proxy([], {
    get() {
      reads++;
      return 0;
    },
  });
  const clicks = new Proxy([0, 1, 0.5, 0], {
    get(arr, key) {
      checks++;
      return arr[key];
    },
  });
  processor.command({
    type: "score",
    tracks: [
      { tone: "violin", pan: 0, controls: [], notes: [0, 1, 1, 60, 1, 0] },
    ],
    samples: [{ sr: 48000, root: 60, norm: 1, a: 16, b: 200, pcm }],
    clicks,
  });
  const mix = (gain) =>
    processor.command({ type: "mix", met: false, gains: [gain] });
  mix(0);
  processor.command({ type: "play", stop: 2, rate: 1, pos: 0 });
  let frame = 0;
  function blocks(count) {
    const output = new Float32Array(128);
    for (let i = 0; i < count; i++, frame += 128)
      processor.render(output, output, 0, 128, frame / 48000, 1 / 48000);
  }
  checks = 0;
  blocks(20);
  const v = processor.voices[0];
  assert.equal(reads, 0);
  assert(checks < 100 && processor.beat === 2);
  assert.equal(v.phase, 16 + ((frame - 16) % 184));
  assert(v.level > 0 && !v.attacking);
  mix(1);
  blocks(1);
  assert(reads > 0 && v.active);
  mix(0);
  blocks(50);
  const before = reads;
  blocks(600);
  assert.equal(reads, before);
  assert(!v.active);
  console.log(
    "Muted Worklet: zero PCM reads, block beat advance, sustain and release passed",
  );
}

function instrument(worklet, desktop = false) {
  Object.defineProperties(navigator, {
    platform: { value: desktop ? "Win32" : "MacIntel" },
    maxTouchPoints: { value: desktop ? 0 : 5 },
    standalone: { value: worklet },
    audioSession: { value: {} },
  });
  window.$ = (selector) => document.querySelector(selector);
  window.hide = (value) => {
    Object.defineProperty(document, "hidden", { value, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  };
  window.actions = {};
  window.positions = [];
  navigator.mediaSession.setActionHandler = (k, fn) => (actions[k] = fn);
  navigator.mediaSession.setPositionState = (s) => positions.push(s);
  window.intervals = new Map();
  window.delays = new Set();
  window.periods = [];
  window.workers = new Set();
  window.framesRequested = window.ticks = window.suspends = 0;
  const request = requestAnimationFrame,
    start = setInterval,
    stop = clearInterval;
  window.requestAnimationFrame = (fn) => {
    framesRequested++;
    return request(fn);
  };
  window.setInterval = (fn, ms, ...args) => {
    const id = start(fn, ms, ...args);
    intervals.set(id, ms);
    return id;
  };
  window.clearInterval = (id) => {
    intervals.delete(id);
    stop(id);
  };
  const delay = setTimeout,
    cancel = clearTimeout;
  window.setTimeout = (fn, ms, ...args) => {
    if (ms !== 42 && ms !== 200) return delay(fn, ms, ...args);
    const id = delay(() => {
      delays.delete(id);
      fn(...args);
    }, ms);
    delays.add(id);
    return id;
  };
  window.clearTimeout = (id) => {
    delays.delete(id);
    cancel(id);
  };
  window.Worker = class extends Worker {
    constructor(...args) {
      super(...args);
      workers.add(this);
      this.addEventListener("message", () => ticks++);
    }
    postMessage(data, ...args) {
      if (typeof data === "number") periods.push(data);
      super.postMessage(data, ...args);
    }
    terminate() {
      workers.delete(this);
      super.terminate();
    }
  };
  window.events = [];
  if (!worklet) window.AudioWorkletNode = undefined;
  else
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(...args) {
        super(...args);
        window.engine = this;
        this.port.addEventListener("message", ({ data }) =>
          events.push(data.type),
        );
        this.addEventListener("processorerror", () => (window.crashed = true));
      }
    };
  window.sources = [];
  window.beats = [];
  window.offsets = [];
  for (const [Type, times] of [
    [AudioBufferSourceNode, sources],
    [OscillatorNode, beats],
  ]) {
    const play = Type.prototype.start;
    Type.prototype.start = function (at, ...args) {
      times.push(at);
      if (Type === AudioBufferSourceNode && window.ctx)
        window.offsets.push(args[0] ?? 0);
      return play.call(this, at, ...args);
    };
  }
  window.AudioContext = class extends AudioContext {
    constructor() {
      super();
      window.ctx = this;
    }
    suspend() {
      suspends++;
      return super.suspend();
    }
    createDynamicsCompressor() {
      const node = super.createDynamicsCompressor();
      const analyser = node.connect(this.createAnalyser());
      const samples = new Float32Array(analyser.fftSize);
      window.signal = () => {
        analyser.getFloatTimeDomainData(samples);
        return samples.some((x) => Math.abs(x) > 0.001);
      };
      return node;
    }
  };
  window.clocks = () => [...intervals.values()].sort((a, b) => a - b);
}

// Desktop (non-touch) restore regression: real Chrome playback, coalesced
// freeze/resume + pageshow + visibilitychange suspends, 100 mixed transport
// commands without duplicate clocks, and a permanently pending resume that
// must time out, close the stale context and allow replay.
async function verifyDesktop(browser) {
  const p = await browser.newPage({ locale: "en-US", hasTouch: false });
  p.setDefaultTimeout(6500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript({
    content: "(" + instrument.toString() + ")(true,true)",
  });
  // Give blob worklet modules a secure, non-opaque origin without a server.
  const url = "http://localhost/";
  await p.route(url, (route) =>
    route.fulfill({
      path: resolve(__dirname, "../outputs/Honu-Lab.html"),
      contentType: "text/html; charset=utf-8",
    }),
  );
  await p.goto(url);
  const wait = (fn, arg) => p.waitForFunction(fn, arg, { polling: 25 });

  await p.click("#play");
  await wait(
    () => ctx.currentTime > 0.2 && ctx.state === "running" && signal(),
  );
  assert.deepEqual(
    await p.evaluate(() => [
      !!window.engine,
      navigator.audioSession.type,
      navigator.mediaSession.playbackState,
    ]),
    [true, "playback", "playing"],
  );

  // Pause schedules one pending suspend; freeze, resume, pageshow and a
  // visibilitychange must coalesce into exactly one ctx.suspend().
  assert.deepEqual(
    await p.evaluate(() => {
      const before = suspends;
      actions.pause();
      document.dispatchEvent(new Event("freeze"));
      document.dispatchEvent(new Event("resume"));
      window.dispatchEvent(new Event("pageshow"));
      hide(false);
      return [suspends - before, delays.size];
    }),
    [1, 0],
  );
  await wait(() => ctx.state === "suspended");

  // Simulate a delayed WebKit resume: recovery must finish without a second
  // suspend and leave a single foreground clock.
  await p.evaluate(() => {
    window.resumes = 0;
    const resume = ctx.resume.bind(ctx);
    ctx.resume = () => {
      window.resumes++;
      return new Promise((done) => setTimeout(done, 300)).then(resume);
    };
    actions.play();
    document.dispatchEvent(new Event("resume"));
    window.dispatchEvent(new Event("pageshow"));
    hide(false);
  });
  await wait(
    () =>
      window.resumes === 1 &&
      ctx.state === "running" &&
      navigator.mediaSession.playbackState === "playing",
  );
  // Desktop (non-touch) lookahead runs at 120 ms beside the 250 ms engine clock.
  assert.deepEqual(await p.evaluate(() => [suspends, clocks(), delays.size]), [
    1,
    [120, 250],
    0,
  ]);

  // 100 mixed button clicks, Space presses and mediaSession transport
  // commands must end in playback with no duplicate clocks.
  await p.evaluate(() => {
    for (let i = 0; i < 100; i++) {
      if (i % 3 === 0) $("#play").click();
      else if (i % 3 === 1)
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", {
            code: "Space",
            key: " ",
            bubbles: true,
          }),
        );
      else i % 2 ? actions.play() : actions.pause();
    }
  });
  // Drive to a deterministic playing state through the same mixed inputs.
  await p.evaluate(() => actions.play());
  await wait(
    () =>
      ctx.state === "running" &&
      navigator.mediaSession.playbackState === "playing",
  );
  assert.deepEqual(
    await p.evaluate(() => {
      const unique = new Set(clocks());
      return [unique.size, clocks().length];
    }),
    [2, 2],
  );
  await wait(() => signal());

  // An active desktop clock stalls even though state still reports running.
  await p.waitForTimeout(350);
  await p.evaluate(() => {
    Object.defineProperty(ctx, "currentTime", {
      configurable: true,
      value: ctx.currentTime,
    });
  });
  await wait(() => resumes === 2);
  await p.evaluate(() => delete ctx.currentTime);
  await wait(() => ctx.state === "running" && signal());
  await p.evaluate(async () => {
    document.dispatchEvent(new Event("freeze"));
    await ctx.suspend();
    document.dispatchEvent(new Event("resume"));
    window.dispatchEvent(new Event("pageshow"));
  });
  await wait(() => resumes === 3 && ctx.state === "running");

  // A permanently pending resume must time out, close the stale context and
  // allow replay on a fresh one.
  await p.evaluate(async () => {
    actions.pause();
    await new Promise((done) => setTimeout(done, 250));
    window.old = ctx;
    window.old.resume = () => new Promise(() => {});
    hide(true);
    actions.play();
  });
  // Recovery times out after 2 s and resets, closing the stale context.
  await wait(() => window.old.state === "closed");
  await p.evaluate(() => {
    hide(false);
    actions.play();
  });
  await wait(() => ctx !== window.old && ctx.state === "running" && signal());
  assert.deepEqual(
    await p.evaluate(() => {
      const unique = new Set(clocks());
      return [
        unique.size,
        clocks().length,
        navigator.mediaSession.playbackState,
      ];
    }),
    [2, 2, "playing"],
  );
  assert(await p.evaluate(() => signal()));

  // 50 synchronous seeks while playing must keep the same engine and context,
  // add no suspend, and grow the clocks and frame requests by at most one.
  const seeks = await p.evaluate(() => {
    const engine = window.engine,
      ctx = window.ctx,
      suspendsBefore = suspends,
      clocksBefore = clocks().length,
      framesBefore = framesRequested;
    for (let i = 0; i < 50; i++) actions.seekto({ seekTime: i / 50 });
    return {
      sameEngine: !!engine && window.engine === engine,
      sameCtx: !!ctx && window.ctx === ctx,
      newSuspends: suspends - suspendsBefore,
      newClocks: clocks().length - clocksBefore,
      newFrames: framesRequested - framesBefore,
    };
  });
  assert(seeks.sameEngine && seeks.sameCtx, "seek replaced engine or context");
  assert.equal(seeks.newSuspends, 0);
  assert(seeks.newClocks <= 1 && seeks.newFrames <= 1);

  // A hard stop rewinds to zero, restores the Play button and suspends ctx.
  await p.evaluate(() => actions.stop());
  await wait(() => ctx.state === "suspended");
  assert.deepEqual(
    await p.evaluate(() => [
      positions.at(-1)?.position ?? null,
      $("#play").getAttribute("aria-label"),
    ]),
    [0, "Play"],
  );

  // Switch to the staff, scroll the sheet past the cursor so it is off-screen,
  // then freeze and thaw: the beat line must be scrolled back into view.
  await p.click("#staffBtn");
  await wait(() => !document.getElementById("barGlow").hidden);
  const scrolled = await p.evaluate(() => {
    const sc = document.getElementById("sheetScroll"),
      before = sc.scrollTop;
    sc.scrollTop = sc.scrollHeight;
    return [sc.clientHeight, sc.scrollHeight, before, sc.scrollTop];
  });
  assert(scrolled[0] > 0 && scrolled[1] > scrolled[0], "no real scroll height");
  assert(scrolled[3] > scrolled[0], "scroller did not actually move");
  assert(
    await p.evaluate(() => {
      const sc = document.getElementById("sheetScroll"),
        beat = document.getElementById("beatLine");
      return (
        !beat.hidden &&
        beat.getBoundingClientRect().bottom - sc.getBoundingClientRect().top < 0
      );
    }),
    "cursor is not off-screen after scrolling to the bottom",
  );
  await p.evaluate(() => {
    document.dispatchEvent(new Event("freeze"));
    document.dispatchEvent(new Event("resume"));
  });
  await wait(() => {
    const sc = document.getElementById("sheetScroll"),
      beat = document.getElementById("beatLine");
    if (beat.hidden) return false;
    const top =
      beat.getBoundingClientRect().top - sc.getBoundingClientRect().top;
    return top >= -1 && top + beat.offsetHeight <= sc.clientHeight + 1;
  });

  const duration = await p.evaluate(() => {
    actions.seekto({ seekTime: 3 });
    return positions.at(-1).duration;
  });
  await p.click("#library");
  await p.click("#examples button:nth-child(2)");
  await wait((d) => positions.at(-1).duration !== d, duration);
  assert.equal(await p.evaluate(() => positions.at(-1).position), 0);
  assert.deepEqual(
    await p.evaluate(() => {
      ctx.resume = () => Promise.reject(Error("interrupted"));
      actions.play();
      const pending = [
        $("#play").getAttribute("aria-label"),
        navigator.mediaSession.playbackState,
      ];
      actions.pause();
      actions.play();
      return pending;
    }),
    ["Pause", "paused"],
  );
  await wait(
    () => ctx.state === "closed" && $("#play").classList.contains("paused"),
  );

  assert(!(await p.evaluate(() => !!window.crashed)));
  assert.deepEqual(errors, []);
  await p.close();
  console.log(
    "Desktop: suspend coalescing, delayed resume, 100-command replay and stale-context timeout passed",
  );
}

// Loading and gap regression: serve the site from disk with every sample
// binary held behind one manual gate. Play must start exactly once while the
// samples are still pending. Releasing the gate either fulfils them (the
// worklet is refreshed with "samples") or aborts them (loading reports the
// unavailable-tone fallback). No restart in either case.
async function verifyLoading(browser, success) {
  const p = await browser.newPage({
    locale: "en-US",
    hasTouch: true,
    serviceWorkers: "block",
  });
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript({ content: "(" + instrument.toString() + ")(true)" });
  // Record engine downlink message types.
  await p.addInitScript(() => {
    const Native = window.AudioWorkletNode;
    window.AudioWorkletNode = class extends Native {
      constructor(...args) {
        super(...args);
        window.downlinks = [];
        const port = this.port;
        const post = port.postMessage.bind(port);
        port.postMessage = (data, ...rest) => {
          window.downlinks.push(data && data.type);
          return post(data, ...rest);
        };
      }
    };
  });
  const url = "http://localhost/";
  await p.route(url, (route) =>
    route.fulfill({
      path: resolve(__dirname, "../outputs/site/index.html"),
      contentType: "text/html; charset=utf-8",
    }),
  );
  // Hold every sample binary behind one manual gate.
  let release;
  const gate = new Promise((done) => (release = done));
  await p.route(url + "samples/*", async (route) => {
    await gate;
    if (!success) return route.abort();
    const name = route.request().url().split("/").pop();
    return route.fulfill({
      path: resolve(__dirname, "../outputs/site/samples/" + name),
      contentType: "application/octet-stream",
    });
  });
  await p.goto(url);
  const wait = (fn, arg) => p.waitForFunction(fn, arg, { polling: 25 });

  // Samples are still pending: the loading indicator is visible.
  await wait(() => !document.getElementById("loading").hidden);
  // Play once while loading is incomplete; base tones must start producing.
  await p.click("#play");
  await wait(
    () => ctx.currentTime > 0.2 && ctx.state === "running" && signal(),
  );
  // Release the held binaries.
  release();

  if (success) {
    // The worklet is refreshed with the decoded samples.
    await wait(() => downlinks.includes("samples"));
  } else {
    // Loading reports the unavailable-tone fallback and stays visible.
    await wait(() => {
      const el = document.getElementById("loading");
      return !el.hidden && !el.textContent.includes("/");
    });
  }

  // Exactly one start, no restart.
  const result = await p.evaluate(() => ({
    starts: downlinks.filter((t) => t === "start").length,
    resumes: downlinks.filter((t) => t === "resume").length,
    refreshes: downlinks.filter((t) => t === "samples").length,
  }));
  assert.equal(result.starts, 1);
  assert.equal(result.resumes, 0);
  assert.equal(result.refreshes, Number(success));
  assert(!(await p.evaluate(() => !!window.crashed)));
  assert.deepEqual(errors, []);
  await p.close();
  console.log(
    "Loading",
    success ? "fulfilled samples" : "aborted samples",
    "single start, no restart passed",
  );
}

async function verify(browser, worklet) {
  const p = await browser.newPage({ locale: "en-US", hasTouch: true });
  p.setDefaultTimeout(6500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(instrument, worklet);
  // Give blob worklet modules a secure, non-opaque origin without a server.
  const url = "http://localhost/";
  await p.route(url, (route) =>
    route.fulfill({
      path: resolve(__dirname, "../outputs/Honu-Lab.html"),
      contentType: "text/html; charset=utf-8",
    }),
  );
  await p.goto(url);
  const wait = (fn, arg) => p.waitForFunction(fn, arg, { polling: 25 });
  const still = async () => {
    const count = await p.evaluate(() => framesRequested);
    await p.waitForTimeout(220);
    assert.equal(await p.evaluate(() => framesRequested), count);
  };
  const idle = async () => {
    await wait(() => ctx.state === "suspended");
    assert.deepEqual(
      await p.evaluate(() => [
        navigator.audioSession.type,
        navigator.mediaSession.playbackState,
        workers.size,
        clocks(),
        delays.size,
        $("#play").getAttribute("aria-label"),
      ]),
      ["auto", "paused", 0, [], 0, "Play"],
    );
  };
  await still();
  assert.deepEqual(
    await p.evaluate(() => {
      hide(true);
      hide(false);
      return [
        !!window.ctx,
        navigator.audioSession.type,
        clocks(),
        workers.size,
      ];
    }),
    [false, "auto", [], 0],
  );
  await p.click("#play");
  await wait(() => ctx.currentTime > 0.2 && signal());
  const foreground = worklet ? [60, 250] : [60];
  assert.deepEqual(
    await p.evaluate(() => [
      !!window.engine,
      clocks(),
      workers.size,
      positions.length,
      navigator.audioSession.type,
    ]),
    [worklet, foreground, worklet ? 0 : 1, 1, "playback"],
  );
  await p.waitForTimeout(650);
  assert.equal(await p.evaluate(() => positions.length), 1);
  assert.deepEqual(
    await p.evaluate(() => {
      hide(true);
      ticks = 0;
      return [
        clocks(),
        periods,
        navigator.audioSession.type,
        navigator.mediaSession.playbackState,
      ];
    }),
    [worklet ? [1000] : [], worklet ? [] : [50, 450], "playback", "playing"],
  );
  await still();
  await p.waitForTimeout(900);
  const hidden = await p.evaluate(() => [
    positions.length,
    ctx.state,
    signal(),
    ticks,
  ]);
  assert.deepEqual(hidden.slice(0, 3), [1, "running", true]);
  if (worklet) assert.equal(hidden[3], 0);
  else
    assert(
      hidden[3] >= 2 && hidden[3] <= 3,
      "unexpected Worker ticks: " + hidden[3],
    );
  assert.deepEqual(
    await p.evaluate(() => {
      hide(false);
      return [positions.length, periods, clocks()];
    }),
    [2, worklet ? [] : [50, 450, 50], foreground],
  );
  for (const [off, on, target] of [
    ["freeze", "resume", "document"],
    ["pagehide", "pageshow", "window"],
  ]) {
    await p.evaluate(
      ([type, target]) => window[target].dispatchEvent(new Event(type)),
      [off, target],
    );
    await still();
    const count = await p.evaluate(() => framesRequested);
    await p.evaluate(
      ([type, target]) => window[target].dispatchEvent(new Event(type)),
      [on, target],
    );
    await wait((count) => framesRequested > count, count);
  }

  // A seek, an edit that restarts playback, and immediate replay must not
  // suspend the context or leave extra clocks behind.
  assert.deepEqual(
    await p.evaluate(() => {
      positions.length = 0;
      actions.seekto({ seekTime: 1 });
      $('[data-rate="1.25"]').click();
      const updates = positions.map((s) => [s.position, s.playbackRate]);
      $("#reset").click();
      actions.pause();
      actions.play();
      return updates;
    }),
    [
      [1, 1],
      [1, 1.25],
    ],
  );
  await p.waitForTimeout(320);
  assert.deepEqual(
    await p.evaluate(() => [suspends, clocks(), workers.size, delays.size]),
    [0, foreground, worklet ? 0 : 1, 0],
  );
  assert.deepEqual(
    await p.evaluate(() => {
      positions.length = 0;
      actions.pause();
      actions.seekto({ seekTime: 0 });
      const initial = $("#seek").value;
      actions.nexttrack();
      const moved = +$("#seek").value > 150;
      actions.previoustrack();
      return [
        initial,
        moved,
        $("#seek").value,
        positions.length,
        suspends,
        clocks(),
      ];
    }),
    ["0", true, "0", 4, 0, []],
  );
  await idle();
  await still();
  assert.equal(await p.evaluate(() => suspends), 1);

  for (const event of ["visibilitychange", "pagehide", "freeze"]) {
    await p.evaluate(() => actions.play());
    await wait(() => ctx.state === "running");
    assert.deepEqual(
      await p.evaluate((event) => {
        const before = suspends;
        actions.pause();
        if (event === "visibilitychange") hide(true);
        else
          (event === "pagehide" ? window : document).dispatchEvent(
            new Event(event),
          );
        return [suspends - before, delays.size];
      }, event),
      [1, 0],
    );
    await idle();
    await p.evaluate(() => hide(false));
  }

  // Simulate a late WebKit resume, then a genuinely stalled foreground clock.
  const prior = await p.evaluate(() => {
    hide(true);
    const before = suspends;
    void ctx.resume();
    return before;
  });
  await wait((before) => suspends > before, prior);
  await idle();
  await p.evaluate(() => {
    hide(false);
    actions.play();
  });
  await wait(() => ctx.state === "running");
  const frozen = await p.evaluate(async () => {
    await ctx.suspend();
    return ctx.currentTime;
  });
  await wait((time) => ctx.currentTime > time + 0.1, frozen);
  await p.evaluate(() => {
    $("#speaker").click();
    hide(true);
  });
  await idle();
  console.log(
    worklet ? "Worklet" : "Worker",
    "idle, frame, clock, IPC, late resume and recovery passed",
  );

  await p.evaluate(() => {
    hide(false);
    $("#speaker").click();
    actions.seekto({ seekTime: 0 });
    for (const mute of document.querySelectorAll(".track .mute")) mute.click();
    sources.length = beats.length = 0;
    actions.play();
  });
  await p.waitForTimeout(150);
  assert.deepEqual(
    await p.evaluate(() => [sources.length, beats.length]),
    [0, 0],
  );
  assert.deepEqual(
    await p.evaluate(() => {
      $('[data-rate="0.5"]').click();
      const mute = $(".track .mute");
      mute.click();
      const started = sources.length;
      mute.click();
      mute.click();
      return [started, sources.length];
    }),
    worklet ? [0, 0] : [1, 1],
  );
  await wait(() => signal());
  await p.evaluate(() => {
    $(".track .mute").click();
    hide(true);
  });
  await idle();
  await p.evaluate(() => {
    hide(false);
    actions.seekto({ seekTime: 0 });
    $("#met").click();
    actions.play();
    hide(true);
  });
  await wait(() => ctx.state === "running");
  assert.equal(
    await p.evaluate(() => navigator.mediaSession.playbackState),
    "playing",
  );
  await p.evaluate(() => $("#met").click());
  await idle();

  if (!worklet) {
    // Use the long background lookahead to test previously skipped beats and
    // bass notes. Changing speed must rebuild future times exactly once.
    await p.evaluate(() => {
      hide(false);
      $("#reset").click();
      actions.seekto({ seekTime: 0 });
      $(".track:last-child .mute").click();
      actions.play();
      hide(true);
    });
    await p.waitForTimeout(120);
    const timing = await p.evaluate(() => {
      $('[data-rate="2"]').click();
      beats.length = 0;
      sources.length = 0;
      const bass = $(".track:last-child input");
      bass.value = 0;
      bass.dispatchEvent(new Event("input"));
      $(".track:last-child .mute").click();
      const zero = sources.length;
      bass.value = 80;
      bass.dispatchEvent(new Event("input"));
      bass.dispatchEvent(new Event("input"));
      $("#met").click();
      const gaps = (times) =>
        times.slice(2).map((x, i) => Math.round((x - times[i + 1]) * 1000));
      return { zero, notes: gaps(sources), clicks: gaps(beats) };
    });
    assert.equal(timing.zero, 0);
    assert(timing.notes.length >= 2 && timing.notes.every((n) => n === 395));
    assert(timing.clicks.length >= 2 && timing.clicks.every((n) => n === 395));
    await p.evaluate(() => {
      actions.pause();
      $("#met").click();
    });
    await idle();
  }
  await p.evaluate(() => {
    hide(false);
    $("#reset").click();
    actions.seekto({ seekTime: 0 });
    $("#loop").click();
    $("#to").value = 1;
    $("#apply").click();
    actions.seekto({ seekTime: 2.6 });
  });
  // A suspended context publishes its initial position only after resume.
  await wait(() => navigator.mediaSession.playbackState === "playing");
  await p.evaluate(() => {
    positions.length = events.length = 0;
    hide(true);
  });
  // Lookahead already includes the next pass. Do not notify until it plays.
  assert.equal(await p.evaluate(() => positions.length), 0);
  await wait(() => positions.length > 0);
  assert.deepEqual(
    await p.evaluate(() => [
      positions.length,
      positions[0].position < 1,
      events,
    ]),
    [1, true, worklet ? ["loop"] : []],
  );
  await p.evaluate(() => {
    actions.pause();
    hide(false);
    $("#loop").click();
    $("#cancel").click();
  });
  assert.equal(await p.getAttribute("#loop", "aria-pressed"), "false");
  await idle();

  await p.evaluate(() => {
    events.length = 0;
    actions.seekto({ seekTime: positions.at(-1).duration - 0.15 });
    hide(true);
    actions.play();
  });
  await wait(() => navigator.mediaSession.playbackState === "playing");
  await wait(() => navigator.mediaSession.playbackState === "paused");
  await idle();
  assert.deepEqual(
    await p.evaluate(() => [
      $("#seek").value,
      positions.at(-1).position === positions.at(-1).duration,
      events,
    ]),
    ["10000", true, worklet ? ["ended"] : []],
  );
  await p.evaluate(() => {
    hide(false);
    actions.seekto({ seekTime: positions.at(-1).duration - 0.35 });
    actions.play();
  });
  await wait(() => navigator.mediaSession.playbackState === "playing");
  await wait(() => navigator.mediaSession.playbackState === "paused");
  await idle();
  await still();
  assert.equal(await p.inputValue("#seek"), "10000");
  if (!worklet) {
    // A Worker may silently stall without throwing or firing onerror.
    await p.evaluate(() => {
      window.Worker = class {
        postMessage() {}
        terminate() {}
      };
      sources.length = 0;
      actions.play();
    });
    assert.deepEqual(await p.evaluate(() => clocks()), [60]);
    await wait(() => sources.length > 4);
    await p.evaluate(() => actions.pause());
    await idle();
    assert.deepEqual(
      await p.evaluate(() => {
        window.Worker = undefined;
        hide(false);
        actions.play();
        const result = [clocks()];
        for (const hidden of [true, false]) {
          hide(hidden);
          result.push(clocks());
        }
        actions.pause();
        hide(true);
        hide(false);
        result.push(clocks());
        return result;
      }),
      [[50, 60], [450], [50, 60], []],
    );
    await idle();

    // Block the fallback timer while the audio clock keeps advancing.
    await p.evaluate(() => {
      hide(false);
      $("#reset").click();
      actions.seekto({ seekTime: 0 });
      $("#met").click();
      sources.length = beats.length = offsets.length = 0;
      actions.play();
    });
    await wait(() => ctx.state === "running" && signal());
    const before = await p.evaluate(() => ctx.currentTime);
    await p.evaluate(() => {
      const end = Date.now() + 1400;
      while (Date.now() < end);
    });
    // ctx.currentTime kept advancing during the block.
    await wait((time) => ctx.currentTime > time + 1, before);
    await p.waitForTimeout(250);
    const blocked = await p.evaluate(() => {
      const off = offsets.slice();
      const past = beats.filter((x, i) => i && x - beats[i - 1] < 0.03);
      return {
        positive: off.filter((x) => x > 0).length,
        pastCount: past.length,
        total: off.length,
      };
    });
    assert(blocked.total > 0, "no BufferSource started during the block test");
    assert(
      blocked.positive >= 1,
      "missing mid-sample offset after scheduling gap",
    );
    // Expired beats are dropped on rebase, not re-fired as one burst: the past
    // starts must not all collapse onto a single instant.
    assert(
      blocked.pastCount === 0,
      "expired beats were dumped in one concentrated burst",
    );
    await p.evaluate(() => {
      $("#met").click();
      actions.pause();
    });
    await idle();
  } else {
    const gen = await browser.newPage();
    await gen.setContent('<div style="break-after:page">1</div><div>2</div>');
    const pdf = await gen.pdf();
    await gen.close();
    await p.setInputFiles("#file", {
      name: "pages.pdf",
      mimeType: "application/pdf",
      buffer: pdf,
    });
    await p.waitForSelector("#pdfSheets canvas");
    await p.click("#pdfSingle");
    await p.waitForSelector("#pdfSheets canvas:only-child");
    assert.equal(await p.evaluate(() => workers.size), 1);
    await p.evaluate(() => {
      window.savedPage = $("#pdfSheets canvas");
      hide(true);
    });
    await wait(() => workers.size === 0);
    await idle();
    assert.deepEqual(
      await p.evaluate(() => {
        hide(false);
        return [$("#pdfSheets canvas") === savedPage, workers.size];
      }),
      [true, 0],
    );
    await p.click("#pdfNext");
    await p.waitForSelector('#pdfSheets canvas[data-page="2"]');
    await p.click("#closePaper");
    await wait(() => workers.size === 0);
    console.log(
      "PDF decoder released, retained page and lazy navigation passed",
    );
  }
  assert(!(await p.evaluate(() => !!window.crashed)));
  assert.deepEqual(errors, []);
  await p.close();
  console.log(
    worklet ? "Worklet" : "Worker",
    "mute, unmute, metronome, loop, natural end and cleanup passed",
  );
}

(async () => {
  checkProcessor();
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--mute-audio"],
  });
  try {
    await verifyDesktop(browser);
    await verifyLoading(browser, true);
    await verifyLoading(browser, false);
    await verify(browser, true);
    await verify(browser, false);
  } finally {
    await browser.close();
  }
})();
