const fs = require("node:fs"),
  crypto = require("node:crypto");
const dir = "../../../outputs/site/";
const { packs } = JSON.parse(
  fs.readFileSync("../../../outputs/bank-index.json"),
);
const html = fs.readFileSync(dir + "index.html", "utf8");
if (
  !html.includes("Honu Lab") ||
  !html.includes("honu-lab.pages.dev") ||
  !html.includes("manifest.webmanifest") ||
  !html.includes('href="/privacy/"') ||
  Buffer.byteLength(html) >= 25 * 1024 * 1024
)
  throw Error("Invalid build");
const files = {
  _headers:
    "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: SAMEORIGIN\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n/sw.js\n  Cache-Control: no-cache\n/samples/*\n  Cache-Control: public, max-age=31536000, immutable\n",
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
const policy = fs.readFileSync(dir + "privacy/index.html", "utf8");
for (const locale of ["en", "zh", "ja"])
  if (!policy.includes('id="' + locale + '"'))
    throw Error("Missing privacy policy: " + locale);
fs.mkdirSync("dist/privacy", { recursive: true });
fs.writeFileSync("dist/privacy/index.html", policy);
if (fs.readdirSync("dist/privacy").some((f) => f !== "index.html"))
  throw Error("Unexpected privacy file");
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
  if (name !== "samples" && name !== "privacy" && !Object.hasOwn(files, name))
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
