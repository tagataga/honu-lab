const { chromium } = require("playwright-core");
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  http = require("node:http");
const requests = [];
const server = http.createServer((req, res) => {
  const pathname = req.url.split("?")[0];
  const path =
    pathname === "/"
      ? "index.html"
      : ["/privacy/", "/terms/"].includes(pathname)
        ? pathname.slice(1) + "index.html"
        : pathname.slice(1);
  if (
    !/^((?:privacy|terms|samples)\/)?[\w.-]+$/.test(path) ||
    path.includes("..") ||
    !fs.existsSync("cloud/site/dist/" + path)
  ) {
    res.writeHead(404);
    res.end();
    return;
  }
  requests.push(path);
  const mime = {
    js: "text/javascript",
    html: "text/html",
    webmanifest: "application/manifest+json",
    png: "image/png",
    webp: "image/webp",
    woff2: "font/woff2",
  };
  res.setHeader(
    "Content-Type",
    mime[path.split(".").pop()] || "application/octet-stream",
  );
  fs.createReadStream("cloud/site/dist/" + path).pipe(res);
});
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--mute-audio"],
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const context = await b.newContext({ locale: "en-US" });
    const p = await context.newPage(),
      errors = [];
    p.setDefaultTimeout(10000);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(() => {
      // Exercise the compatibility path explicitly, including offline reload.
      window.AudioWorkletNode = undefined;
      window.actions = {};
      navigator.mediaSession.setActionHandler = (key, fn) =>
        (actions[key] = fn);
      const start = AudioBufferSourceNode.prototype.start;
      window.sounds = [];
      AudioBufferSourceNode.prototype.start = function (...args) {
        sounds.push([this.buffer.sampleRate, this.loop]);
        return start.apply(this, args);
      };
    });
    await p.goto("http://127.0.0.1:" + server.address().port + "/");
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    const loaded = async () => {
      await p.waitForSelector("#loading", { state: "hidden" });
      await p.click("#play");
      await p.waitForFunction(() => sounds.some(([sr]) => sr === 32000));
      assert.equal(
        await p.evaluate(() => navigator.mediaSession.metadata.title),
        "Canon in D",
      );
      await p.evaluate(() => {
        actions.pause();
        actions.nexttrack();
      });
      await p.waitForFunction(
        () => document.querySelector("#seek").value > 150,
      );
    };
    await loaded();
    await p.evaluate(() => {
      window.workerCount = 0;
      const Original = Worker;
      window.Worker = class extends Original {
        constructor(...args) {
          super(...args);
          workerCount++;
        }
      };
      Object.defineProperty(document, "hidden", {
        value: true,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      actions.seekto({ seekTime: 0 });
      sounds.length = 0;
      actions.play();
    });
    // At 76 BPM the second bass note enters after 1.58s, inside the background horizon.
    await p.waitForFunction(
      () => navigator.mediaSession.playbackState === "playing",
    );
    assert(await p.evaluate(() => workerCount > 0 && sounds.length >= 5));
    await p.evaluate(() => {
      actions.pause();
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.equal(requests.filter((s) => s.startsWith("samples/")).length, 3);
    assert.equal(await p.evaluate(() => Object.keys(actions).length), 8);
    assert(await p.evaluate(() => typeof actions.stop === "function"));
    const termsURL = new URL("/terms/", p.url()).href;
    assert.equal(await p.getAttribute("#terms", "href"), "/terms/");
    const policyURL = new URL("/privacy/", p.url()).href;
    assert.equal(await p.locator("#privacy").getAttribute("href"), "/privacy/");
    await p.click("#import");
    if (await p.locator("#drive").count())
      assert.equal(await p.getAttribute(".driveNotice a", "href"), "/privacy/");
    await p.click("#close");
    const policy = await context.newPage();
    policy.on("pageerror", (e) => errors.push(e.message));
    await policy.goto(policyURL);
    assert.equal(
      await policy.innerText("article:visible h1"),
      "Privacy Policy",
    );
    for (const [lang, title] of [
      ["zh", "隐私政策"],
      ["ja", "プライバシーポリシー"],
      ["en", "Privacy Policy"],
    ]) {
      await policy.click('.languages a[href="#' + lang + '"]');
      await policy.waitForSelector("#" + lang + ":visible");
      assert.equal(await policy.innerText("article:visible h1"), title);
      assert.equal(await policy.locator("article:visible section").count(), 7);
      assert.equal(
        await policy.locator("article:visible code").innerText(),
        "https://www.googleapis.com/auth/drive.file",
      );
      assert.equal(
        await policy
          .locator(
            'article:visible a[href="https://github.com/tagataga/honu-lab/issues"]',
          )
          .count(),
        1,
      );
      await policy.click("#" + lang + ' nav a[href="#' + lang + '-6"]');
      assert(await policy.locator("#" + lang + "-6").isVisible());
      for (const width of [320, 390, 768, 1280]) {
        await policy.setViewportSize({ width, height: 840 });
        assert(
          await policy.evaluate(() => document.body.scrollWidth <= innerWidth),
          lang + " privacy overflow at " + width,
        );
      }
    }
    for (const [lang, title] of [
      ["zh", "服务条款"],
      ["ja", "利用規約"],
      ["en", "Terms of Service"],
    ]) {
      await policy.goto(policyURL + "#" + lang);
      await policy.click("article:visible footer a[href^='/terms/']");
      assert.equal(policy.url(), termsURL + "#" + lang);
      assert.equal(await policy.innerText("article:visible h1"), title);
      assert.equal(await policy.locator("article:visible section").count(), 7);
      assert.equal(
        await policy.getAttribute(
          "article:visible footer a[href^='/privacy/']",
          "href",
        ),
        "/privacy/#" + lang,
      );
      for (const width of [320, 390, 768, 1280]) {
        await policy.setViewportSize({ width, height: 840 });
        assert(
          await policy.evaluate(() => document.body.scrollWidth <= innerWidth),
          lang + " terms overflow at " + width,
        );
      }
    }
    const staticPage = await b.newPage({ javaScriptEnabled: false });
    assert.equal((await staticPage.goto(policyURL)).status(), 200);
    assert.equal(await staticPage.locator("article:visible h1").count(), 3);
    assert.equal((await staticPage.goto(termsURL)).status(), 200);
    assert.equal(await staticPage.locator("article:visible h1").count(), 3);
    await staticPage.close();
    await p.selectOption("#language", "ja");
    await policy.goto(policyURL + "?check=1");
    assert.equal(
      await policy.innerText("article:visible h1"),
      "プライバシーポリシー",
    );
    await p.selectOption("#language", "en");
    await p.context().setOffline(true);
    await policy.goto(policyURL + "?offline=1");
    assert.equal(
      await policy.innerText("article:visible h1"),
      "Privacy Policy",
    );
    await policy.goto(termsURL + "#ja");
    assert.equal(await policy.innerText("article:visible h1"), "利用規約");
    await policy.close();
    console.log(
      "Public trilingual privacy and terms pages, anchors, local language, layout, no-JS and offline checks passed",
    );
    await p.reload();
    await loaded();
    assert.equal(
      await p.evaluate(async () => {
        try {
          return (await fetch("/api/status")).ok;
        } catch {
          return false;
        }
      }),
      false,
    );
    // Model the desktop UA used by iPadOS in Safari and on the Home Screen.
    for (const standalone of [true, false]) {
      const ipad = await b.newPage({
        hasTouch: true,
        viewport: { width: 1024, height: 768 },
      });
      ipad.setDefaultTimeout(7000);
      ipad.on("pageerror", (e) => errors.push(e.message));
      await ipad.addInitScript((standalone) => {
        window.AudioWorkletNode = undefined;
        Object.defineProperties(navigator, {
          platform: { value: "MacIntel" },
          maxTouchPoints: { value: 5 },
          standalone: { value: standalone },
        });
        // Also model a Worker that never emits a tick or error.
        if (standalone)
          window.Worker = class {
            terminate() {}
          };
        window.mediaPlays = 0;
        HTMLMediaElement.prototype.play = async () => ++mediaPlays;
        window.notes = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (at) {
          window.ctx = this.context;
          notes.push(at);
          return start.call(this, at);
        };
      }, standalone);
      await ipad.goto(p.url());
      await ipad.waitForSelector("#loading", { state: "hidden" });
      await ipad.tap("#play");
      await ipad.waitForFunction(() => window.ctx?.currentTime > 2);
      const initial = await ipad.evaluate(() => ({
        mediaPlays,
        subsequentNotes: notes.some((t) => t > 1),
      }));
      assert.deepEqual(initial, { mediaPlays: 0, subsequentNotes: true });
      // Interrupt while visible, without a pageshow or visibilitychange event.
      const frozen = await ipad.evaluate(async () => {
        await ctx.suspend();
        // WebKit sometimes reports "running" with a frozen clock. Require
        // the suspend/resume cycle in that case.
        const state = navigator.standalone ? "interrupted" : "running";
        Object.defineProperty(ctx, "state", {
          value: state,
          configurable: true,
        });
        const suspend = ctx.suspend.bind(ctx);
        ctx.suspend = () => {
          delete ctx.state;
          return suspend();
        };
        const resume = ctx.resume.bind(ctx);
        ctx.resume = () => {
          if (ctx.state === "running") return Promise.resolve();
          delete ctx.state;
          return resume();
        };
        return ctx.currentTime;
      });
      await ipad.waitForFunction((t) => ctx.currentTime > t + 0.5, frozen);
      assert.equal(await ipad.locator("#play.paused").count(), 0);
      if (!standalone) {
        // No resolution or rejection: allow the next tap to start a new
        // context at the saved position instead of hanging in Pause forever.
        const pos = await ipad.evaluate(async () => {
          window.stuck = ctx;
          await ctx.suspend();
          ctx.resume = () => new Promise(() => {});
          return document.querySelector("#seek").valueAsNumber;
        });
        await ipad.waitForSelector("#play.paused");
        await ipad.waitForSelector("#toast:visible");
        await ipad.tap("#play");
        await ipad.waitForFunction(
          (pos) =>
            ctx !== stuck &&
            stuck.state === "closed" &&
            document.querySelector("#seek").valueAsNumber > pos + 5,
          pos,
        );
      }
      await ipad.tap("#play");
      await ipad.waitForSelector("#play.paused");
      await ipad.close();
    }
    console.log("Simulated iPad Safari and Home Screen audio recovery passed");
    await require("./ensemble-test.cjs")(b, p.url());
    await require("./reference-test.cjs")(b, p.url());
    assert.deepEqual(errors, []);
    console.log(
      "PWA cache, offline shell, audio samples and Media Session passed",
    );
  } finally {
    await b.close();
    server.close();
  }
})();
