const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const source = path.resolve("../setup/runtime/Audiveris/app");
const lib = path.resolve("build/lib");
fs.mkdirSync(lib, { recursive: true });
for (const name of fs.readdirSync(source)) {
  if (!name.endsWith(".jar") || name.includes("windows-")) continue;
  fs.copyFileSync(path.join(source, name), path.join(lib, name));
}
fs.copyFileSync("../setup/tessdata/eng.traineddata", "build/eng.traineddata");
async function fetchBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw Error(url + " " + r.status);
  return Buffer.from(await r.arrayBuffer());
}
(async () => {
  for (const [pkg, version] of [
    ["leptonica", "1.87.0-1.5.13"],
    ["tesseract", "5.5.2-1.5.13"],
    ["javacpp", "1.5.13"],
  ]) {
    const name = pkg + "-" + version + "-linux-arm64.jar",
      url =
        "https://repo.maven.apache.org/maven2/org/bytedeco/" +
        pkg +
        "/" +
        version +
        "/" +
        name;
    const data = await fetchBytes(url);
    if (
      crypto.createHash("sha1").update(data).digest("hex") !==
      (await fetchBytes(url + ".sha1")).toString().trim()
    )
      throw Error(name);
    console.log(name, data.length);
    fs.writeFileSync(path.join(lib, name), data);
  }
})();
fs.copyFileSync("../server.cjs","build/server.cjs");
