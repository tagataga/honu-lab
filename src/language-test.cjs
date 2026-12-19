const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const local = pathToFileURL(path.resolve("../outputs/Honu-Lab.html")).href;
const url = process.argv[2] || local;
const key = "honu-lab.language";
const labels = { "zh-CN": "D 大调卡农", ja: "カノン ニ長調", en: "Canon in D" };

(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--mute-audio"],
  });
  try {
    const errors = [];
    const p = await b.newPage({
      locale: "ja-JP",
      viewport: { width: 1440, height: 900 },
    });
    p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errors.push(e.message));
    const lang = async (tag) => {
      assert.equal(await p.locator("html").getAttribute("lang"), tag);
      assert.equal(await p.innerText("#title"), labels[tag]);
    };
    const change = (id) => p.selectOption("#language", id);
    const saved = () => p.evaluate((k) => localStorage.getItem(k), key);
    await p.goto(url, { timeout: 45000 });
    await lang("ja");
    assert.equal(await saved(), null);
    await change("zh");
    await lang("zh-CN");
    await p.reload({ timeout: 45000 });
    await lang("zh-CN");
    await p.click(".track .solo");
    await p.click("#speed");
    await p.locator("#speeds button").last().click();
    const rate = await p.innerText("#rate");
    await p.click("#play");
    await p.waitForFunction(() => document.querySelector("#seek").value > 25);
    const before = Number(await p.inputValue("#seek"));
    await change("en");
    await lang("en");
    assert.equal(await p.getAttribute(".track .solo", "aria-pressed"), "true");
    assert.equal(await p.getAttribute("#play", "aria-label"), "Pause");
    assert.equal(await p.innerText("#rate"), rate);
    assert(Number(await p.inputValue("#seek")) >= before);
    await p.click("#play");
    await p.reload({ timeout: 45000 });
    await lang("en");
    if (url === local) await p.screenshot({ path: "english.png" });
    for (const opener of ["#help", "#import", "#loop", ".name", "#library"]) {
      await p.click(opener);
      const text = await p.innerText(
        opener === "#library" ? "#examples" : "#modal",
      );
      assert.doesNotMatch(text, /[\u4e00-\u9fff]/);
      if (opener === "#library") await p.click(opener);
      else await p.click("#close");
    }
    await p.click("#staffBtn");
    await change("ja");
    await p.waitForSelector("#notation svg");
    assert(await p.isVisible("#sheet"));
    await p.click("#rollBtn");
    await p.reload({ timeout: 45000 });
    await lang("ja");
    await change("auto");
    assert.equal(await saved(), null);
    for (const code of ["en", "ja", "zh"]) {
      await change(code);
      await p.setViewportSize({ width: 320, height: 670 });
      await p.click("#tempo");
      assert.equal(
        await p.innerText('label[for="bpm"]'),
        { en: "Current BPM", ja: "現在の BPM", zh: "当前 BPM" }[code],
      );
      const panel = await p.locator("#speeds").boundingBox();
      assert(panel.x >= 0 && panel.x + panel.width <= 320);
      await p.click("#bpmUp");
      assert.equal(await p.innerText("#tempo"), "77 BPM");
      await p.click("#originalSpeed");
      await p.click("#tempo");
      for (const width of [320, 375, 390, 768, 920, 1280]) {
        await p.setViewportSize({ width, height: 820 });
        const overflow = await p.evaluate(() =>
          Math.max(
            document.body.scrollWidth - innerWidth,
            document.querySelector("#import").getBoundingClientRect().right -
              innerWidth,
          ),
        );
        assert(overflow <= 1, code + " " + width + " overflow " + overflow);
      }
    }
    await change("en");
    await p.setInputFiles("#file", {
      name: "example.mid",
      mimeType: "audio/midi",
      buffer: Buffer.from("invalid"),
    });
    await p.waitForSelector("#error");
    assert.doesNotMatch(await p.innerText("#modal"), /[\u4e00-\u9fff]/);
    await p.click("#close");
    await p.setInputFiles("#file", {
      name: "example.xml",
      mimeType: "text/xml",
      buffer: Buffer.from(
        '<score-partwise><work><work-title>欢乐颂</work-title></work><part-list><score-part id="p"><part-name>长笛</part-name></score-part></part-list><part id="p"><measure number="1"><note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note></measure></part></score-partwise>',
      ),
    });
    await p.waitForFunction(
      () => document.querySelector("#title").innerText === "欢乐颂",
    );
    await change("ja");
    assert.equal(await p.innerText(".name span"), "フルート");
    assert.equal(await p.innerText(".name small"), "长笛");
    await change("en");
    assert.equal(await p.innerText("#parts"), "1 part");
    await p.setInputFiles("#file", {
      name: "test.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%%EOF"),
    });
    await p.click("#convert");
    assert.doesNotMatch(await p.innerText("#modal"), /[\u4e00-\u9fff]/);
    if (await p.isVisible("#omrKey")) {
      await p.click("#startOmr");
      assert.match(await p.innerText("#omrError"), /access code/i);
    }
    await p.click("#close");
    await change("ja");
    assert.match(await p.innerText("#paperName"), /原譜.*test.pdf/);
    assert.deepEqual(errors, []);
    if (url === local) {
      for (const [languages, expected] of [
        [["fr", "zh-Hant", "ja"], "zh-CN"],
        [["it", "fr"], "en"],
        [["en-US", "ja"], "en"],
      ]) {
        const q = await b.newPage({ locale: languages[0] });
        await q.addInitScript((langs) => {
          Object.defineProperty(navigator, "languages", { get: () => langs });
          Object.defineProperty(window, "localStorage", {
            get() {
              throw Error("blocked");
            },
          });
        }, languages);
        await q.goto(local);
        assert.equal(await q.getAttribute("html", "lang"), expected);
        await q.selectOption("#language", "ja");
        assert.equal(await q.getAttribute("html", "lang"), "ja");
        await q.close();
      }
    }
    console.log(
      "Language preference, persistence, playback, score, dialogs, responsive UI passed",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
