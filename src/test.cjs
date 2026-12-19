const { chromium } = require("playwright-core"),
  { zipSync, strToU8 } = require("fflate"),
  { writeMidi } = require("midi-file");
const assert = require("assert/strict");
const path = require("path"),
  fs = require("fs");
const note = (key, d, staff = 1, extra = "") =>
  "<note><pitch><step>" +
  key +
  "</step><octave>4</octave></pitch><duration>" +
  d +
  "</duration><staff>" +
  staff +
  "</staff>" +
  extra +
  "</note>";
const xml =
  '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>春天 &amp; Melody</work-title></work><part-list><score-part id="P1"><part-name>钢琴</part-name></score-part><score-part id="P2"><part-name>大提琴</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>4</divisions><time><beats>3</beats><beat-type>4</beat-type></time></attributes><direction><sound tempo="120"/></direction>' +
  note("C", 12, 1, '<tie type="start"/>') +
  "<backup><duration>12</duration></backup>" +
  note("E", 12, 2) +
  '</measure><measure number="2"><direction><sound tempo="60"/></direction>' +
  note("C", 4, 1, '<tie type="stop"/>') +
  note("F", 8) +
  '</measure></part><part id="P2"><measure number="1">' +
  note("G", 3) +
  '</measure><measure number="2">' +
  note("D", 3) +
  "</measure></part></score-partwise>";
const mxl = zipSync({
  "META-INF/container.xml": strToU8(
    '<container><rootfiles><rootfile full-path="main.musicxml"/></rootfiles></container>',
  ),
  "main.musicxml": strToU8(xml),
});
const midi = writeMidi({
  header: { format: 0, ticksPerBeat: 480 },
  tracks: [
    [
      { deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 },
      ...[0, 2].map((channel) => ({
        type: "noteOn",
        deltaTime: 0,
        channel,
        noteNumber: 60 + channel,
        velocity: 90,
      })),
      ...[0, 2].map((channel) => ({
        type: "noteOff",
        deltaTime: channel ? 0 : 3840,
        channel,
        noteNumber: 60 + channel,
        velocity: 0,
      })),
      { deltaTime: 0, type: "endOfTrack" },
    ],
  ],
});
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--mute-audio"],
  });
  try {
    const p = await b.newPage({ locale: "zh-CN", viewport: { width: 1280, height: 800 } }),
      errors = [];
    p.setDefaultTimeout(4000);
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.stack);
    });
    await p.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start;
      window.starts = 0;
      const post = MessagePort.prototype.postMessage;
      MessagePort.prototype.postMessage = function (message, ...args) {
        if (message?.type === "play" && "anchor" in message) window.starts++;
        return post.call(this, message, ...args);
      };
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.starts++;
        return start.apply(this, args);
      };
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (dest, ...args) {
        if (dest instanceof AudioDestinationNode) {
          const a = this.context.createAnalyser();
          a.fftSize = 4096;
          connect.call(this, a);
          window.rms = () => {
            const f = new Float32Array(4096);
            a.getFloatTimeDomainData(f);
            return Math.sqrt(f.reduce((n, v) => n + v * v, 0) / f.length);
          };
        }
        return connect.call(this, dest, ...args);
      };
    });
    await p.goto(
      require("url").pathToFileURL(path.resolve("../outputs/Honu-Lab.html"))
        .href,
    );
    const txt = (sel) => p.textContent(sel),
      click = (sel) => p.locator(sel).first().click(),
      wait = (t) => p.waitForTimeout(t),
      audio = () => p.evaluate(() => window.rms());
    const upload = async (name, data) => {
      await p.setInputFiles("#file", {
        name,
        mimeType: "application/octet-stream",
        buffer: Buffer.from(data),
      });
      await wait(175);
    };
    assert.equal(await txt("#parts"), "4 个声部");
    await click("#tempo");
    assert.equal(await txt("#initialBpm"), "76");
    const enterBpm = async (value) => {
      await p.fill("#bpm", value);
      await p.press("#bpm", "Enter");
    };
    for (const value of ["", "19", "301", "60.5"]) {
      await enterBpm(value);
      assert.equal(await p.inputValue("#bpm"), "76");
      assert.equal(await txt("#rate"), "1.0×");
    }
    await enterBpm("20");
    assert(await p.isDisabled("#bpmDown"));
    await enterBpm("300");
    assert(await p.isDisabled("#bpmUp"));
    await enterBpm("64");
    assert.equal(await txt("#tempo"), "64 BPM");
    assert.equal(await txt("#rate"), "0.842×");
    await click("#bpmDown");
    assert.equal(await p.inputValue("#bpm"), "63");
    await click("#bpmUp");
    assert.equal(await p.inputValue("#bpm"), "64");
    await click("#originalSpeed");
    assert.equal(await txt("#tempo"), "76 BPM");
    await click("#tempo");
    await click("#play");
    await p.waitForFunction(
      () => Number(document.querySelector("#seek").value) > 3,
      null,
      { timeout: 9000 },
    );
    await wait(450);
    let rms = await audio();
    console.log("Full mix RMS", rms);
    assert(rms > 0.01);
    await click(".track .solo");
    assert.equal(await p.locator(".track.off").count(), 3);
    await wait(300);
    rms = await audio();
    console.log("Solo RMS", rms);
    assert(rms > 0.005);
    await click(".track:nth-child(3) .solo");
    assert.equal(await p.locator(".track.off").count(), 2);
    await click(".track .mute");
    assert.equal(await p.locator(".track.off").count(), 3);
    await wait(350);
    await p.screenshot({ path: "playing.png" });
    await click("#speaker");
    await wait(280);
    assert((await audio()) < 0.0001);
    await click("#speaker");
    await p.keyboard.press("Space");
    await wait(100);
    let a = await p.inputValue("#seek");
    await wait(150);
    assert.equal(await p.inputValue("#seek"), a);
    await click("#reset");
    assert.equal(await p.locator(".track.off").count(), 0);
    await click("#speed");
    await click('[data-rate="2"]');
    await wait(100);
    assert.equal(await txt("#tempo"), "152 BPM");
    assert.equal(await p.inputValue("#bpm"), "152");
    await click("#met");
    await click("#next");
    await wait(100);
    assert.match(await txt("#barNum"), /第 2 /);
    await click("#loop");
    await p.fill("#to", "2");
    await click("#apply");
    await wait(1980);
    assert.match(await txt("#barNum"), /第 2 /);
    await click("#loop");
    await click("#cancel");
    await click(".name");
    await click("[data-key=piano]");
    await click("#savePart");
    await click("#play");
    await click("#library");
    await click("#examples button:nth-child(2)");
    assert.equal(await txt("#title"), "欢乐颂");
    await click(".instrument");
    await wait(500);
    assert((await audio()) > 0.005);
    assert.equal(await p.locator(".off.track").count(), 3);
    console.log(
      "play, pause, mixing, solo, volume, speed, loop, instrument, example passed",
    );
    for (let [name, data] of [
      ["test.musicxml", xml],
      ["test.mxl", mxl],
    ]) {
      await upload(name, data);
      assert.equal(await txt("#title"), "春天 & Melody");
      assert.equal(await txt("#parts"), "3 个声部");
      assert.equal(await txt("#meter"), "3/4 拍");
      assert.equal(await txt("#tempo"), "120 BPM");
      await click("#next");
      await wait(70);
      assert.equal(await txt("#tempo"), "60 BPM");
      await click("#speed");
      assert.equal(await txt("#initialBpm"), "120");
      assert.equal(await p.inputValue("#bpm"), "60");
      await enterBpm("45");
      assert.equal(await txt("#rate"), "0.75×");
      await click("#back");
      await p.waitForFunction(
        () => document.querySelector("#bpm").value === "90",
      );
      assert.equal(await txt("#tempo"), "90 BPM");
      assert.equal(await txt("#initialBpm"), "120");
      await click("#play");
      await wait(450);
      assert((await audio()) > 0.001);
      await p.waitForFunction(
        () => document.querySelector("#tempo").textContent === "45 BPM",
      );
      assert.equal(await p.inputValue("#bpm"), "45");
      assert.equal(await txt("#initialBpm"), "120");
      console.log(name, "passed");
    }
    await upload("demo.mid", midi);
    assert.equal(await txt("#parts"), "2 个声部");
    assert.equal(await txt("#total"), "00:04");
    const attach = (name,data)=>p.setInputFiles("#referenceFile",{
      name,mimeType:"application/octet-stream",buffer:Buffer.from(data)
    });
    await click("#play");
    // A printable part with a different meter and tempo from the MIDI.
    const printed = '<score-partwise version="4.0"><part-list><score-part id="P"><part-name>Flute</part-name></score-part></part-list><part id="P"><measure number="1"><attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><sound tempo="80"/>' +
      note("C",1)+note("E",1)+note("G",1)+'</measure><measure number="2">'+note("F",3)+'</measure></part></score-partwise>';
    await attach("original.mxl",zipSync({"score.musicxml":strToU8(printed)}));
    await p.waitForSelector("#barGlow");
    assert.equal(await txt("#referenceName"),"original.mxl");
    assert.equal(await txt("#parts"),"2 个声部");
    assert.equal(await txt("#title"),"demo");
    assert.equal(await txt("#tempo"),"120 BPM");
    assert.equal(await p.getAttribute("#play","aria-label"),"暂停");
    await click("#play");
    await p.fill("#offset","1");
    await p.press("#offset","Tab");
    assert(await p.isHidden("#barGlow"));
    await click("#next");
    await p.waitForSelector("#barGlow");
    assert.equal(await p.getAttribute("#barGlow","data-bar"),"1");
    await attach("unprintable.mxl",mxl);
    await p.waitForFunction(()=>document.querySelector("#toast").textContent.includes("无法排版"));
    await p.waitForSelector("#barGlow");
    assert.equal(await txt("#referenceName"),"original.mxl");
    await attach("invalid.xml","broken");
    await p.waitForFunction(()=>document.querySelector("#toast").textContent.includes("无法关联"));
    assert.equal(await txt("#referenceName"),"original.mxl");
    await p.reload();
    await upload("demo.mid",midi);
    assert.equal(await txt("#referenceName"),"original.mxl");
    assert.equal(await p.inputValue("#offset"),"1");
    await click("#staffBtn");
    await p.waitForSelector("#notation svg");
    await click("#next");
    await p.waitForSelector("#barGlow");
    const box=await p.locator("#barGlow").boundingBox();
    await p.mouse.click(box.x+box.width*0.85,box.y+box.height/2);
    // Last beat of the printed 3/4 bar maps 2/3 into the second MIDI bar.
    await p.waitForFunction(()=>Math.abs(document.querySelector("#seek").valueAsNumber-8333)<2);
    await attach("copy.png",fs.readFileSync("view390.png"));
    await p.waitForSelector("#paperView img");
    assert.equal(await txt("#title"),"demo");
    assert(await p.isHidden("#convert"));
    await click("#detach");
    await upload("demo.mid",midi);
    assert(await p.isHidden("#detach"));
    console.log("Linked MXL, MIDI offset, persistence, image and detach passed");
    await click("#staffBtn");
    await p.waitForSelector("#notation svg");
    await p.waitForSelector("#barGlow");
    await click("#rollBtn");
    await click("#play");
    await wait(350);
    assert((await audio()) > 0.001);
    // Both MIDI notes span the entire piece. A rate change must not attack them again.
    const starts = await p.evaluate(() => window.starts);
    assert(starts > 0);
    const position = Number(await p.inputValue("#seek"));
    await click("#tempo");
    await enterBpm("80");
    assert.equal(await txt("#tempo"), "80 BPM");
    await wait(150);
    assert(Number(await p.inputValue("#seek")) > position);
    assert.equal(await p.getAttribute("#play", "aria-label"), "暂停");
    assert.equal(await p.evaluate(() => window.starts), starts);
    assert((await audio()) > 0.001);
    await upload("bad.xml", "broken");
    assert(await p.isVisible("#modal"));
    await click("#close");
    assert.equal(await txt("#title"), "demo");
    await upload("photo.png", fs.readFileSync("view390.png"));
    assert(await p.isVisible("#quick"));
    await click("#quick .solo");
    assert(await p.isVisible("#paperView img"));
    await click("#fold");
    assert(await p.isVisible("#mix"));
    await click("#closePaper");
    const doc = await b.newPage();
    await doc.setContent("<h1>PDF TEST</h1>");
    const pdf = await doc.pdf();
    await doc.close();
    await attach("linked.pdf",pdf);
    await p.waitForSelector("#pdfSheets canvas");
    assert.equal(await txt("#title"),"demo");
    assert(await p.isHidden("#convert"));
    await click("#detach");
    await upload("score.pdf", pdf);
    await wait(350);
    await p.waitForSelector("#pdfSheets canvas");
    await p.screenshot({ path: "paper.png" });
    await click("#closePaper");
    console.log("MIDI, invalid file recovery, image, PDF passed");
    await click("#library");
    await click("#examples button");
    for (let w of [1440, 320, 375, 390, 480, 540, 760, 768, 880, 1024, 1440]) {
      await p.setViewportSize({ width: w, height: 800 });
      await wait(90);
      const over = await p.evaluate(() => [
        document.body.scrollWidth > innerWidth,
        document.querySelector("#tracks").scrollWidth >
          document.querySelector("#tracks").clientWidth,
        document.querySelector("#player").scrollWidth >
          document.querySelector("#player").clientWidth,
      ]);
      assert(!over.some(Boolean), "Overflow at width " + w);
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await click(".instrument");
    await wait(450);
    assert((await audio()) > 0.005);
    assert.equal(await p.locator(".off.track").count(), 3);
    await click("#play");
    await click("#seek");
    await wait(90);
    assert(Math.abs(Number(await p.inputValue("#seek")) - 5000) < 70);
    await click("#ruler span:nth-child(2)");
    await wait(90);
    assert.match(await txt("#barNum"), /第 (16|18) /);
    console.log("Mobile solo and progress controls passed");
    assert.deepEqual(errors, []);
    console.log("PASS");
  } finally {
    await b.close();
  }
})();
