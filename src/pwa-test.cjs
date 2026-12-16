const { chromium } = require("playwright-core");
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  http = require("node:http");
const requests = [];
const server = http.createServer((req, res) => {
  const path = req.url === "/" ? "index.html" : req.url.slice(1);
  if (
    !/^(samples\/)?[\w.-]+$/.test(path) ||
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
    const p = await b.newPage({ locale: "en-US" }),
      errors = [];
    p.setDefaultTimeout(10000);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(() => {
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
    assert(await p.evaluate(() => workerCount > 0 && sounds.length >= 5));
    await p.evaluate(() => {
      actions.pause();
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.equal(requests.filter((s) => s.startsWith("samples/")).length, 3);
    assert.equal(await p.evaluate(() => Object.keys(actions).length), 7);
    await p.context().setOffline(true);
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
    assert.deepEqual(errors, []);
    console.log(
      "PWA cache, offline shell, audio samples and Media Session passed",
    );
  } finally {
    await b.close();
    server.close();
  }
})();
