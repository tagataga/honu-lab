const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
const { orchestra } = require("./midi-test.cjs");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--mute-audio"],
  });
  try {
    const p = await b.newPage({ locale: "en-US" }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(6000);
    const click = (s) => p.locator(s).first().click();
    await p.goto(
      require("node:url").pathToFileURL(
        require("node:path").resolve("../outputs/Honu-Lab.html"),
      ).href,
    );
    await p.setInputFiles("#file", {
      name: "Suite.mid",
      buffer: orchestra,
      mimeType: "audio/midi",
    });
    await p.waitForSelector(".sectionBar");
    assert.equal(await p.innerText("#tempo"), "100 BPM");
    assert.equal(await p.inputValue("#density"), "compact");
    assert.equal(await p.locator(".sectionBar").count(), 6);
    await click(".foldGroup");
    assert.equal(await p.locator(".track:visible").count(), 8);
    await click(".foldGroup");
    await click(".sectionBar .sm button");
    await p.selectOption("#filter", "solo");
    assert.equal(await p.locator(".track:visible").count(), 2);
    await p.fill("#search", "Oboe");
    assert.equal(await p.locator(".track:visible").count(), 1);
    await click(".track:visible .name");
    await click("[data-key=horn]");
    await click("#savePart");
    await p.fill("#search", "");
    await p.selectOption("#filter", "all");
    for (const width of [320, 390, 820, 1340]) {
      await p.setViewportSize({ width, height: 830 });
      for (const density of ["normal", "compact", "grid"]) {
        await p.selectOption("#density", density);
        assert(
          await p.evaluate(
            () =>
              document.body.scrollWidth <= innerWidth &&
              document.querySelector("#tracks").scrollWidth <=
                document.querySelector("#tracks").clientWidth,
          ),
          width + " " + density,
        );
      }
    }
    await click("#speed");
    await click("[data-rate='0.75']");
    await click("#loop");
    await click("#apply");
    await click("#play");
    const reopen = async (expectedRate) => {
      // A read on the same store waits for pending writes before unloading the page.
      const saved = await p.evaluate(
        () => new Promise((resolve, reject) => {
          const open = indexedDB.open("honu-lab");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const read = db
              .transaction("settings")
              .objectStore("settings")
              .getAll();
            read.onerror = () => reject(read.error);
            read.onsuccess = () => resolve(read.result.map((s) => s.rate));
            db.close();
          };
        }),
      );
      assert.deepEqual(saved, [expectedRate]);
      await p.reload();
      await click("#library");
      await click("#examples .recent div:nth-of-type(2) button");
      await p.waitForSelector(".sectionBar");
    };
    await reopen(0.75);
    assert.equal(await p.locator(".track .solo[aria-pressed=true]").count(), 2);
    assert.equal(await p.innerText("#rate"), "0.75×");
    assert.equal(await p.locator(".instrument[data-tone=horn]").count(), 2);
    assert.equal(await p.getAttribute("#loop", "aria-pressed"), "true");
    await click("#tempo");
    assert.equal(await p.inputValue("#bpm"), "75");
    await p.fill("#bpm", "83");
    await p.press("#bpm", "Enter");
    await reopen(0.83);
    assert.equal(await p.innerText("#tempo"), "83 BPM");
    assert.equal(await p.innerText("#rate"), "0.83×");
    assert.equal(await p.getAttribute("#loop", "aria-pressed"), "true");
    await click("#reset");
    await reopen(1);
    assert.equal(await p.innerText("#tempo"), "100 BPM");
    assert.equal(await p.innerText("#rate"), "1.0×");
    await click("#import");
    await click("#content .recent [aria-label^=Delete]");
    await p.waitForSelector("#content .recent [aria-label^=Delete]", {
      state: "detached",
    });
    assert.deepEqual(errors, []);
    console.log(
      "Orchestra groups, filters, densities, history, reset and deletion passed",
    );
  } finally {
    await b.close();
  }
})();
