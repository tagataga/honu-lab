const { chromium } = require("playwright-core"),
  path = require("path"),
  { pathToFileURL } = require("url"),
  { spawn } = require("child_process"),
  assert = require("assert/strict");
const start = spawn(process.execPath, ["server.cjs"], { windowsHide: true });
start.stderr.pipe(process.stderr);
start.stdout.once("data", async () => {
  const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--mute-audio"],
  });
  try {
    const context = await b.newContext({
      locale: "zh-CN",
      viewport: { width: 1280, height: 810 },
    });
    const offline = await context.newPage();
    const errors = [];
    context.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
    await offline.goto(
      pathToFileURL(path.resolve("../outputs/Honu-Lab.html")).href,
    );
    await offline.setInputFiles("#file", "setup/Dichterliebe01.pdf");
    await offline.click("#convert");
    const [p] = await Promise.all([
      context.waitForEvent("page", { timeout: 5000 }),
      offline.click("#handoff"),
    ]);
    p.setDefaultTimeout(8000);
    await p.waitForSelector("#pages");
    console.log("file to local handoff ok", p.url());
    await p.fill("#pages", "3-1");
    await p.click("#startOmr");
    assert.match(await p.innerText("#omrError"), /页码/);
    await p.fill("#pages", "1");
    await p.screenshot({ path: "omr-dialog.png" });
    await p.click("#startOmr");
    await p.waitForSelector("#stage");
    await p.screenshot({ path: "omr-working.png" });
    await p.waitForSelector("#finishOmr,#failure", { timeout: 130000 });
    console.log("Result", await p.innerText("#content"));
    assert(await p.isVisible("#finishOmr"));
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#movements a"),
    ]);
    assert.match(download.suggestedFilename(), /\.mxl$/);
    await p.click("#finishOmr");
    await p.waitForSelector("#barGlow");
    await p.screenshot({ path: "omr-done.png" });
    await p.click("#play");
    await p.waitForFunction(
      () => Number(document.querySelector("#seek").value) > 5,
    );
    assert(+(await p.inputValue("#seek")) > 0);
    await p.click("#rollBtn");
    assert(await p.isVisible("#tracks"));
    await p.click("#staffBtn");
    assert(await p.isVisible("#notation svg"));
    await p.click("#zoomIn");
    await p.waitForTimeout(550);
    await p.click("#play");
    await p.click("#fold");
    assert(await p.isVisible("#paperView iframe"));
    await p.setInputFiles("#file", "setup/chula.png");
    await p.click("#convert");
    await p.click("#startOmr");
    await p.waitForTimeout(1100);
    await p.click("#cancelOmr");
    await p.waitForTimeout(1200);
    await p.click("#convert");
    await p.click("#startOmr");
    await p.waitForSelector("#finishOmr,#failure", { timeout: 90000 });
    console.log("Image after cancel:", await p.innerText("#content"));
    assert(await p.isVisible("#finishOmr"));
    await p.click("#finishOmr");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(800);
    await p.screenshot({ path: "omr-mobile.png" });
    assert.deepEqual(errors, []);
    console.log("PASS");
  } finally {
    await b.close();
    start.kill();
  }
});
