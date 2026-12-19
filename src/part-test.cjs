const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { orchestra } = require("./midi-test.cjs");
const url =
  process.argv[2] ||
  require("node:url").pathToFileURL(
    require("node:path").resolve(__dirname, "../outputs/Honu-Lab.html"),
  ).href;

(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--mute-audio"],
  });
  try {
    const p = await browser.newPage({
      locale: "zh-CN",
      hasTouch: true,
      viewport: { width: 1366, height: 1024 },
    });
    p.setDefaultTimeout(9000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const tap = (selector) => p.locator(selector).first().tap();
    const part = () =>
      p.locator(".track").filter({ hasText: "Violin II" }).first();
    const save = () => tap("#savePart");
    const upload = async () => {
      await p.setInputFiles("#file", {
        name: "Suite.mid",
        buffer: orchestra,
        mimeType: "audio/midi",
      });
      await p.waitForSelector(".sectionBar");
    };
    await p.goto(url);
    await tap(".name");
    await p.fill("#partName", "My first desk");
    await tap("[data-key=tremolo]");
    await save();
    await p.reload();
    assert.equal(await p.innerText(".name span"), "弦乐震弓");
    assert.equal(await p.innerText(".name small"), "My first desk");
    assert(
      await p.evaluate(() => {
        const s = document.querySelector(".name span").getBoundingClientRect();
        const m = document.querySelector(".name small").getBoundingClientRect();
        return s.top < m.top;
      }),
    );
    await tap(".name");
    await tap("#resetName");
    await tap("#resetTone");
    await save();

    await upload();
    assert.equal(
      await part().locator(".name span").innerText(),
      "弦乐合奏（快速起音）",
    );
    await part().locator(".name").tap();
    const alias = "第二小提琴 <A> & B";
    await p.fill("#partName", alias);
    await save();
    const row = p.locator(".track").filter({ hasText: alias });
    assert.equal(
      await row.locator(".instrument").getAttribute("data-tone"),
      "strings",
    );
    await row.locator(".name").tap();
    for (const query of [
      "弦乐群 2",
      "ストリングス 2",
      "String Ensemble 2",
      "GM 50",
      "50",
    ]) {
      await p.fill("#toneSearch", query);
      // A Japanese substring can also match シンセストリングス 2.
      const matches = p.locator(".choices button:visible");
      assert.equal(await matches.first().getAttribute("data-key"), "gm49");
      if (query.endsWith("50")) assert.equal(await matches.count(), 1);
    }
    await tap("[data-key=gm49]");
    await tap("#cancelPart");
    assert.equal(
      await row.locator(".instrument").getAttribute("data-tone"),
      "strings",
    );
    await tap("#staffBtn");
    const quick = p.locator(".quickName").filter({ hasText: alias });
    await quick.tap();
    await p.fill("#toneSearch", "50");
    await tap("[data-key=gm49]");
    await save();
    assert.match(await quick.locator("span").innerText(), /缓慢起音/);
    assert.equal(await quick.locator("small").textContent(), alias);
    await tap("#rollBtn");
    for (const [code, sound, width, height] of [
      ["ja", /緩やか/, 390, 844],
      ["en", /slow attack/, 320, 568],
      ["zh", /缓慢起音/, 844, 390],
    ]) {
      await p.setViewportSize({ width, height });
      await p.selectOption("#language", code);
      assert.equal(await row.locator(".name small").textContent(), alias);
      assert.match(await row.locator(".name span").innerText(), sound);
      await row.locator(".name").tap();
      assert.equal(await p.inputValue("#partName"), alias);
      assert.equal(await p.locator(".choices button").count(), 129);
      assert(
        await p.evaluate(() =>
          ["#modal", ".choices"].every((s) => {
            const el = document.querySelector(s);
            return el.scrollWidth <= el.clientWidth;
          }),
        ),
      );
      await tap("#close");
    }
    await p.setViewportSize({ width: 1024, height: 768 });
    await p.reload();
    await upload();
    assert.equal(
      await row.locator(".instrument").getAttribute("data-tone"),
      "gm49",
    );
    await row.locator(".name").tap();
    await tap("#resetName");
    await save();
    assert.equal(
      await part().locator(".instrument").getAttribute("data-tone"),
      "gm49",
    );
    await part().locator(".name").tap();
    await p.fill("#partName", alias);
    await tap("#resetTone");
    await save();
    assert.equal(
      await row.locator(".instrument").getAttribute("data-tone"),
      "strings",
    );
    await p.fill("#search", "<A>");
    assert.equal(await p.locator(".track:visible").count(), 1);
    await p.fill("#search", "");
    await tap("#reset");
    assert.equal(await row.locator(".name small").textContent(), alias);
    const xml = {
      name: "Desk.musicxml",
      mimeType: "application/xml",
      buffer: Buffer.from(`<score-partwise version="4.0">
        <part-list><score-part id="P1"><part-name>Violin I</part-name>
        <midi-instrument id="I1"><midi-program>50</midi-program></midi-instrument>
        </score-part></part-list><part id="P1"><measure number="1">
        <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef></attributes>
        <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration>
        <type>whole</type></note></measure></part></score-partwise>`),
    };
    await p.setInputFiles("#file", xml);
    await p.waitForSelector(".instrument[data-tone=gm49]");
    assert.equal(await p.innerText(".name small"), "Violin I");
    await tap(".name");
    await p.fill("#partName", "Desk A");
    await tap("[data-key=violin]");
    await save();
    await p.reload();
    await p.setInputFiles("#file", xml);
    await p.waitForFunction(
      () => document.querySelector(".name small").textContent === "Desk A",
    );
    assert.equal(await p.getAttribute(".instrument", "data-tone"), "violin");
    await tap("#staffBtn");
    await p.waitForSelector("#notation svg");
    assert.match(await p.textContent("#notation"), /Desk A/);
    assert.deepEqual(errors, []);
    console.log(
      "Part edits, independent reset, cancel, multilingual sound search, quick controls and local persistence passed",
    );
  } finally {
    await browser.close();
  }
})();
