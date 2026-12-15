const { spawn } = require("child_process"),
  fs = require("fs"),
  assert = require("assert/strict");
const origin = "http://127.0.0.1:17649";
const proc = spawn(process.execPath, ["server.cjs"], {
  env: { ...process.env, PARTLAB_PORT: "17649" },
  windowsHide: true,
});
proc.stderr.pipe(process.stderr);
proc.stdout.once("data", async () => {
  try {
    const run = (buf, pages = "", from = origin) =>
      fetch(origin + "/api/convert?pages=" + pages, {
        method: "POST",
        headers: { Origin: from, "X-PartLab": "omr" },
        body: buf,
      });
    assert.equal((await run("bad", "", "https://example.com")).status, 403);
    assert.equal((await run("bad")).status, 400);
    assert.equal((await run("bad", "5-1")).status, 400);
    for (const [file, pages] of [
      ["Dichterliebe01.pdf", "1-2"],
      ["chula.png", ""],
    ]) {
      const r = await run(fs.readFileSync("setup/" + file), pages);
      assert.equal(r.status, 200);
      const events = (await r.text())
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l));
      console.log(
        file,
        events.map((x) => x.stage || x.error || x.done || x.ext).join(","),
      );
      assert(events.at(-1).done);
      const result = events.find((x) => x.data);
      const bytes = Buffer.from(result.data, "base64");
      assert.equal(bytes.subarray(0, 2).toString(), "PK");
      fs.writeFileSync("setup/" + file + ".mxl", bytes);
    }
  } finally {
    proc.kill();
  }
});
