const assert = require("node:assert/strict");
const { writeMidi } = require("midi-file");

const forward =
  '<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>';
const ending = (n) =>
  '<barline location="left"><ending number="' +
  n +
  '" type="start"/></barline>';
const close = (n) => '<ending number="' + n + '" type="stop"/>';
const backward =
  '<barline location="right"><bar-style>light-heavy</bar-style>' +
  close(1) +
  '<repeat direction="backward"/></barline>';
const attrs =
  "<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>";
const score = (bars) =>
  '<score-partwise version="4.0"><part-list><score-part id="P"><part-name>Piano</part-name></score-part></part-list><part id="P">' +
  bars
    .map(
      ([start = "", end = ""], i) =>
        '<measure number="' +
        (i + 1) +
        '">' +
        start +
        (i === 0 ? attrs : "") +
        "<note><pitch><step>" +
        "CDEFGAB"[i % 7] +
        "</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>" +
        end +
        "</measure>",
    )
    .join("") +
  "</part></score-partwise>";

module.exports = async function verify(b, url, inspect) {
  const p = await b.newPage({
    hasTouch: true,
    viewport: { width: 1024, height: 768 },
    locale: "zh-CN",
  });
  p.setDefaultTimeout(9000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await p.goto(url);
    const file = (id, name, data) =>
      p.setInputFiles(id, {
        name,
        mimeType: "application/octet-stream",
        buffer: Buffer.from(data),
      });
    const midi = (n) =>
      file(
        "#file",
        "bars" + n + ".mid",
        writeMidi({
          header: { format: 0, ticksPerBeat: 480 },
          tracks: [
            [
              { type: "setTempo", deltaTime: 0, microsecondsPerBeat: 500000 },
              {
                type: "noteOn",
                deltaTime: 0,
                noteNumber: 60,
                velocity: 85,
                channel: 0,
              },
              {
                type: "noteOff",
                deltaTime: 480 * 4 * n,
                noteNumber: 60,
                velocity: 0,
                channel: 0,
              },
              { type: "endOfTrack", deltaTime: 0 },
            ],
          ],
        }),
      );
    await midi(6);
    await p.waitForSelector("#attach");
    const ref = score([
      [forward],
      [],
      [ending(1), backward],
      [ending(2), '<barline location="right">' + close(2) + "</barline>"],
    ]);
    await file("#referenceFile", "volta.musicxml", ref);
    await p.waitForSelector("#barGlow");
    assert(await p.isChecked("#followRepeats"));
    const go = async (n, expected) => {
      await p.locator("#seek").evaluate((el, n) => {
        el.value = Math.round(((n - 1 + 0.1) / 6) * 10000);
        el.dispatchEvent(new Event("input"));
      }, n);
      await p.waitForSelector('#barGlow[data-bar="' + expected + '"]');
    };
    for (const [i, bar] of [1, 2, 3, 1, 2, 4].entries()) await go(i + 1, bar);
    await go(4, 1);
    if (inspect) await inspect(p);
    const rect = await p.locator("#barGlow").boundingBox();
    await p.mouse.click(rect.x + rect.width * 0.75, rect.y + rect.height / 2);
    await p.waitForFunction(
      () => document.querySelector("#seek").value === "5000",
    );
    await p.uncheck("#followRepeats");
    await p.waitForSelector('#barGlow[data-bar="4"]');
    await p.reload();
    await midi(6);
    await p.waitForSelector("#repeatOption");
    assert(!(await p.isChecked("#followRepeats")));
    await p.check("#followRepeats");
    await p.waitForSelector("#barGlow");
    await go(6, 4);
    const triple = score([
      [],
      [
        undefined,
        '<barline location="right"><repeat direction="backward" times="3"/></barline>',
      ],
    ]);
    await file("#referenceFile", "triple.musicxml", triple);
    await p.waitForFunction(
      () =>
        document.querySelector("#referenceName").textContent ===
        "triple.musicxml",
    );
    await p.waitForSelector("#barGlow");
    for (const [i, bar] of [1, 2, 1, 2, 1, 2].entries()) await go(i + 1, bar);
    const dc = score([
      [],
      [undefined, '<sound fine="yes"/>'],
      [],
      [undefined, '<sound dacapo="yes"/>'],
    ]);
    await file("#referenceFile", "return.musicxml", dc);
    await p.waitForFunction(
      () =>
        document.querySelector("#referenceName").textContent ===
        "return.musicxml",
    );
    await p.waitForSelector("#barGlow");
    for (const [i, bar] of [1, 2, 3, 4, 1, 2].entries()) await go(i + 1, bar);
    await midi(4);
    await p.waitForSelector("#repeatOption", { state: "hidden" });
    await file("#referenceFile", "linear.xml", ref);
    await p.waitForSelector("#repeatOption");
    assert(!(await p.isChecked("#followRepeats")));
    console.log(
      "MIDI linking: repeat visits 1-2-3-1-2-4, second-pass seek, preference and linear MIDI passed",
    );
    const gen = await b.newPage();
    await gen.setContent('<h1 style="break-after:page">ONE</h1><h1>TWO</h1>');
    const pdf = await gen.pdf();
    await gen.close();
    if (url.startsWith("http")) {
      await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await p.context().setOffline(true);
      await p.reload();
      await midi(4);
      await p.waitForSelector("#attach");
    }
    await file("#referenceFile", "duet.pdf", pdf);
    const page = (n) => p.locator('#pdfSheets canvas[data-page="' + n + '"]');
    await page(2).waitFor();
    const a = await page(1).boundingBox(),
      d = await page(2).boundingBox();
    assert(
      a.x + a.width < d.x && Math.abs(a.y - d.y) < 1 && d.x + d.width <= 1024,
    );
    assert.equal(await p.innerText("#pdfPages"), "1–2 / 2");
    const pixels = (loc) => loc.evaluate((c) => c.toDataURL());
    const first = await pixels(page(1)),
      second = await pixels(page(2));
    assert.notEqual(first, second);
    await p.tap("#pdfSingle");
    await p.waitForSelector("#pdfSheets canvas:only-child");
    await p.tap("#pdfNext");
    await page(2).waitFor();
    assert.equal(await p.innerText("#pdfPages"), "2 / 2");
    assert(await p.isDisabled("#pdfNext"));
    await p.tap("#pdfPrev");
    await page(1).waitFor();
    await p.tap("#pdfSpread");
    await page(2).waitFor();
    await p.tap("#rollBtn");
    assert(await p.isHidden("#pdfTools"));
    await p.tap("#staffBtn");
    await page(2).waitFor();
    await p.tap("#detach");
    await p.setViewportSize({ width: 390, height: 844 });
    await file("#referenceFile", "mobile.pdf", pdf);
    await p.waitForSelector("#pdfSheets canvas:only-child");
    assert.equal(await p.innerText("#pdfPages"), "1 / 2");
    await p.tap("#pdfNext");
    await page(2).waitFor();
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log(
      "Two-page PDF: offline spread, single-page navigation, mode switching and mobile passed",
    );
  } finally {
    await p.close();
  }
};
