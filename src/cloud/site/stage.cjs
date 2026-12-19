const fs = require("node:fs"),
  crypto = require("node:crypto");
const dir = "../../../outputs/site/";
const { packs } = JSON.parse(
  fs.readFileSync("../../../outputs/bank-index.json"),
);
const pages = ["privacy", "terms"];
const html = fs.readFileSync(dir + "index.html", "utf8");
if (
  !html.includes("Honu Lab") ||
  !html.includes("honu-lab.pages.dev") ||
  !html.includes("manifest.webmanifest") ||
  pages.some((name) => !html.includes('href="/' + name + '/"')) ||
  Buffer.byteLength(html) >= 25 * 1024 * 1024
)
  throw Error("Invalid build");
const files = {
  _headers:
    "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: SAMEORIGIN\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n/sw.js\n  Cache-Control: no-cache\n/samples/*\n  Cache-Control: public, max-age=31536000, immutable\n",
  "robots.txt":
    "User-agent: ClaudeBot\nDisallow: /\n\nUser-agent: Claude-Web\nDisallow: /\n\nUser-agent: Claude-User\nDisallow: /\n\nUser-agent: Claude-SearchBot\nDisallow: /\n\nUser-agent: anthropic-ai\nDisallow: /\n",
  "_worker.js": fs.readFileSync("worker.js"),
  "_routes.json": JSON.stringify({
    version: 1,
    include: ["/api/*"],
    exclude: [],
  }),
};
for (const f of [
  "index.html",
  "manifest.webmanifest",
  "sw.js",
  "pdf-engine.js",
  "icon-192.png",
  "icon-512.png",
  "apple-touch-icon.png",
  "inter.woff2",
  "scene.webp",
]) {
  const data = fs.readFileSync(dir + f);
  if (!data.length) throw Error("Empty " + f);
  if (f.endsWith(".png")) {
    const n = Number(f.match(/\d+/)?.[0] || 180);
    if (data.readUInt32BE(16) !== n || data.readUInt32BE(20) !== n)
      throw Error(f);
  }
  files[f] = data;
}
if (
  JSON.parse(files["manifest.webmanifest"]).display !== "standalone" ||
  !files["sw.js"].includes("honu-shell-")
)
  throw Error("Invalid PWA");
for (const name of pages) {
  const target = "dist/" + name;
  const body = fs.readFileSync(dir + name + "/index.html", "utf8");
  for (const lang of ["zh", "ja", "en"]) {
    if (!body.includes('id="' + lang + '"'))
      throw Error("Missing " + name + " translation " + lang);
  }
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(target + "/index.html", body);
  if (fs.readdirSync(target).some((f) => f !== "index.html"))
    throw Error("Unexpected file in " + target);
}
fs.mkdirSync("dist/samples", { recursive: true });
for (let n = 0; n <= 128; n++) {
  const file = packs[n];
  if (!/^samples\/\d+-[a-f0-9]{12}\.bin$/.test(file) || !html.includes(file))
    throw Error("Missing pack " + n);
  const bytes = fs.readFileSync(dir + file);
  const hash = crypto
    .createHash("sha256")
    .update(bytes)
    .digest("hex")
    .slice(0, 12);
  if (
    file !== "samples/" + n + "-" + hash + ".bin" ||
    bytes.length >= 25 * 1024 * 1024
  )
    throw Error(file);
  fs.writeFileSync("dist/" + file, bytes);
}
for (const [name, data] of Object.entries(files))
  fs.writeFileSync("dist/" + name, data);
for (const name of fs.readdirSync("dist"))
  if (
    name !== "samples" &&
    !pages.includes(name) &&
    !Object.hasOwn(files, name)
  )
    throw Error("Unexpected file " + name);
for (const name of fs.readdirSync("dist/samples")) {
  if (!/^\d+-[a-f0-9]{12}\.bin$/.test(name))
    throw Error("Unexpected sample " + name);
  if (!Object.values(packs).includes("samples/" + name))
    fs.unlinkSync("dist/samples/" + name);
}
console.log(
  "Honu Lab public files:",
  Object.keys(files),
  Object.keys(packs).length,
  "validated sample packs",
);
