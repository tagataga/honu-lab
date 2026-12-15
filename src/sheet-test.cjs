const { chromium } = require("playwright-core"),
  path = require("path"),
  { pathToFileURL } = require("url"),
  assert = require("assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--mute-audio"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1330, height: 855 } });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) =>
      console.log("ERROR", e.message, e.stack.slice(0, 300)),
    );
    p.on("console", (e) => {
      if (e.text().includes("排版失败")) console.log(e.text());
    });
    await p.goto(pathToFileURL(path.resolve("../outputs/Honu-Lab.html")).href);
    for (const file of [null, "Dichterliebe01.pdf.mxl", "chula.png.mxl"]) {
      if (file) await p.setInputFiles("#file", "setup/" + file);
      else await p.click("#staffBtn");
      await p.waitForTimeout(1200);
      console.log(
        file,
        await p.evaluate(() => [
          document.querySelector("#title").textContent,
          document.querySelector("#parts").textContent,
          document.querySelector("#sheetMessage").textContent,
          document.querySelector("#barGlow").outerHTML,
          document.querySelector("#beatLine").outerHTML,
          document.querySelectorAll("#notation svg").length,
        ]),
      );
      await p.screenshot({ path: "staff" + (file || "demo") + ".png" });
      assert(await p.isVisible("#barGlow"));
      await p.click("#next");
      await p.waitForTimeout(250);
      assert.equal(await p.locator("#barGlow").getAttribute("data-bar"), "2");
      console.log(await p.locator("#barGlow").getAttribute("data-bar"));
      await p.click("#rollBtn");
      await p.click("#staffBtn");
    }
  } finally {
    await b.close();
  }
})();
