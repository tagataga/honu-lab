const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { orchestra } = require("./midi-test.cjs");

async function checkPlayer(page, mode, sizes) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    // Locator clicks auto-scroll. Test the actual hit target before any gesture.
    const layout = await page.evaluate(async () => {
      scrollTo(0, 0);
      await new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      );
      const rect = (id) => document.getElementById(id).getBoundingClientRect();
      const bar = rect("player"),
        play = rect("play");
      const hit = document.elementFromPoint(
        play.left + play.width / 2,
        play.top + play.height / 2,
      );
      return {
        visible: bar.top >= 0 && bar.bottom <= innerHeight && scrollY === 0,
        reachable: hit?.closest("button")?.id === "play",
        clear:
          innerHeight < 720 ||
          Math.max(
            ...["mix", "sheet", "paper", "midiScore"].map(
              (id) => rect(id).bottom,
            ),
          ) <= bar.top,
      };
    });
    assert.deepEqual(
      layout,
      { visible: true, reachable: true, clear: true },
      mode + " " + width + "x" + height,
    );
  }
}

(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--mute-audio"],
  });
  try {
    const p = await b.newPage({ hasTouch: true });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      require("url").pathToFileURL(
        require("path").resolve("../outputs/Honu-Lab.html"),
      ).href,
    );
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [1280, 720],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(300);
      console.log(
        await p.evaluate(() => [
          document.body.scrollWidth,
          document.body.scrollHeight,
          document.querySelector("#player").getBoundingClientRect().bottom,
        ]),
      );
      await p.screenshot({ path: "view" + width + ".png", fullPage: true });
    }
    const sizes = [
      [1366, 1024],
      [1366, 920],
      [1024, 1366],
      [1024, 768],
      [1280, 720],
      [390, 844],
      [320, 568],
      [844, 390],
    ];
    await checkPlayer(p, "example", sizes);
    const play = await p.locator("#play").boundingBox();
    await p.touchscreen.tap(play.x + play.width / 2, play.y + play.height / 2);
    await p.waitForFunction(
      () => Number(document.querySelector("#seek").value) > 0,
    );
    assert.equal(await p.evaluate(() => scrollY), 0);
    await p.tap("#play");
    await p.setInputFiles("#file", {
      name: "Suite.mid",
      buffer: orchestra,
      mimeType: "audio/midi",
    });
    await p.waitForSelector("#attach");
    await checkPlayer(p, "MIDI", sizes);
    await p.tap("#staffBtn");
    await p.waitForSelector("#sheetScroll");
    await checkPlayer(p, "staff", sizes);
    const gen = await b.newPage();
    await gen.setContent('<p style="break-after:page">1</p><p>2</p>');
    await p.setInputFiles("#referenceFile", {
      name: "Suite.pdf",
      buffer: await gen.pdf(),
      mimeType: "application/pdf",
    });
    await gen.close();
    await p.waitForSelector("#pdfSheets canvas");
    await checkPlayer(p, "PDF", sizes);
    assert.deepEqual(errors, []);
    console.log(
      "Player reachable before scrolling in all modes and orientations",
    );
  } finally {
    await b.close();
  }
})();
