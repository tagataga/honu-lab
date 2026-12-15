const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--mute-audio"],
  });
  try {
    const p = await b.newPage();
    p.on("pageerror", (e) => console.log("ERROR", e.message));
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
  } finally {
    await b.close();
  }
})();
