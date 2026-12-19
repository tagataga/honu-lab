const fs = require("node:fs"),
  esbuild = require("esbuild");
const { createCanvas, loadImage } = require("@napi-rs/canvas");
const hash = (...data) =>
  data
    .reduce((h, d) => h.update(d), require("node:crypto").createHash("sha256"))
    .digest("hex")
    .slice(0, 16);
const read = (f) => fs.readFileSync(f, "utf8");
const out = "../outputs",
  site = out + "/site";
const font =
  "../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2";
if (!fs.existsSync("scene.webp")) require("./scene.cjs");
if (!fs.existsSync("bank.json")) require("./samples.cjs");
const licenses = [
  "generaluser/LICENSE.txt",
  "spessasynth_core/LICENSE",
  "stb-vorbis/LICENSE",
  "soundfont2/LICENSE",
  "fflate/LICENSE",
  "lucide/LICENSE",
  "opensheetmusicdisplay/LICENSE",
  "opensheetmusicdisplay/build/opensheetmusicdisplay.min.js.LICENSE.txt",
  "midi-file/LICENSE.md",
  "pdfjs-dist/LICENSE",
  ...["JBIG2", "OPENJPEG", "PDFJS_JBIG2", "PDFJS_OPENJPEG"].map(
    (name) => "pdfjs-dist/wasm/LICENSE_" + name,
  ),
  "@fontsource-variable/inter/LICENSE",
]
  .map((s) => s + "\n" + read("../node_modules/" + s))
  .join("\n\n");
const turtle = read("honu.svg");
// Ship the same local renderer in the single-file build and offline PWA.
const pdfDir = "../node_modules/pdfjs-dist/";
const pdf = {
  api: read(pdfDir + "legacy/build/pdf.min.mjs"),
  worker: read(pdfDir + "legacy/build/pdf.worker.min.mjs"),
  decoders: Object.fromEntries(
    ["jbig2.wasm", "openjpeg.wasm"].map((name) => [
      name,
      fs.readFileSync(pdfDir + "wasm/" + name).toString("base64"),
    ]),
  ),
};
const pdfModule = "export default " + JSON.stringify(pdf) + ";";
const pdfPath = "pdf-engine.js?v=" + hash(pdfModule);
function page(web, packs = {}, media = "") {
  const clientId = process.env.GOOGLE_CLIENT_ID,
    key = process.env.GOOGLE_API_KEY,
    project = process.env.GOOGLE_PROJECT_NUMBER || clientId?.split("-")[0];
  const drive =
    web && clientId && key && /^\d+$/.test(project)
      ? { clientId, key, project }
      : null;
  const code = esbuild.buildSync({
    entryPoints: ["app.js"],
    bundle: true,
    write: false,
    minify: true,
    legalComments: "none",
    target: "es2022",
    charset: "utf8",
    define: {
      __PDF_EMBED__: web ? "null" : JSON.stringify(pdf),
      __PDF_PATH__: JSON.stringify("./" + pdfPath),
      __PROCESSOR__: JSON.stringify(read("ensemble-processor.js")),
      __DRIVE__: JSON.stringify(drive),
      __SITE__: String(web),
      __PACKS__: JSON.stringify(packs),
      __MEDIA__: JSON.stringify(media),
    },
  }).outputFiles[0].text;
  const css = (read("style.css") + read("sheet.css"))
    .replace(
      "data:image/webp;base64,SCENEDATA",
      web
        ? "./scene.webp"
        : "data:image/webp;base64," +
            fs.readFileSync("scene.webp").toString("base64"),
    )
    .replace(
      "data:font/woff2;base64,FONTDATA",
      web
        ? "./inter.woff2"
        : "data:font/woff2;base64," + fs.readFileSync(font).toString("base64"),
    );
  let html = read("page.html")
    .replace("<!--TURTLE-->", turtle)
    .replace("ICONDATA", encodeURIComponent(turtle))
    .replace("/*STYLE*/", () => css)
    .replace(
      "/*SCRIPT*/",
      () => code + "\n/*\n" + licenses.replaceAll("*/", "* /") + "\n*/",
    );
  if (!web) html = html.replace(/<!--PWA-->[\s\S]*?<!--END PWA-->/g, "");
  return html;
}
async function build() {
  fs.mkdirSync(out + "/local", { recursive: true });
  fs.writeFileSync(out + "/Honu-Lab.html", page(false));
  fs.copyFileSync("server.cjs", out + "/local/server.cjs");
  fs.copyFileSync("../Start-Honu-Lab.cmd", out + "/Start-Honu-Lab.cmd");
  fs.mkdirSync(site, { recursive: true });
  fs.writeFileSync(site + "/pdf-engine.js", pdfModule);
  fs.copyFileSync(font, site + "/inter.woff2");
  for (const f of ["manifest.webmanifest", "scene.webp"])
    fs.copyFileSync(f, site + "/" + f);
  const logo = await loadImage(
    Buffer.from(turtle.replace("<svg ", '<svg width="512" height="512" ')),
  );
  for (const size of [180, 192, 512]) {
    const canvas = createCanvas(size, size),
      c = canvas.getContext("2d");
    c.fillStyle = "#101115";
    c.fillRect(0, 0, size, size);
    c.drawImage(logo, size * 0.14, size * 0.14, size * 0.72, size * 0.72);
    fs.writeFileSync(
      site +
        "/" +
        (size === 180 ? "apple-touch-icon" : "icon-" + size) +
        ".png",
      canvas.toBuffer("image/png"),
    );
  }
  const key = hash(
    read("render-bank.cjs"),
    read("../package-lock.json"),
    fs.readFileSync("../node_modules/generaluser/GeneralUser.sf2"),
  );
  const index = out + "/bank-index.json";
  let cached = fs.existsSync(index) && JSON.parse(read(index));
  if (
    cached.key !== key ||
    !Object.values(cached.packs).every((f) => fs.existsSync(site + "/" + f))
  ) {
    cached = { key, packs: require("./render-bank.cjs")(site + "/samples") };
    fs.writeFileSync(index, JSON.stringify(cached));
  }
  const { packs } = cached;
  for (const f of fs.readdirSync(site + "/samples")) {
    if (
      /^\d+-[a-f0-9]{12}\.bin$/.test(f) &&
      !Object.values(packs).includes("samples/" + f)
    )
      fs.unlinkSync(site + "/samples/" + f);
  }
  const media = hash(
    JSON.stringify(packs),
    turtle,
    fs.readFileSync(font),
    fs.readFileSync("scene.webp"),
  );
  const html = page(true, packs, media);
  const renderPage = require("./legal.cjs");
  const legalPages = ["privacy", "terms"].map((name) => {
    const content = renderPage(name, turtle);
    const dir = site + "/" + name;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dir + "/index.html", content);
    return content;
  });
  const sw = read("sw.js").replace("__PDF_PATH__", pdfPath);
  fs.writeFileSync(site + "/index.html", html);
  fs.writeFileSync(
    site + "/sw.js",
    sw
      .replace(
        "__SHELL__",
        hash(html, ...legalPages, sw, read("manifest.webmanifest")),
      )
      .replace("__MEDIA__", media),
  );
  console.log(
    "Built standalone HTML and Pages site",
    Buffer.byteLength(html),
    "bytes,",
    Object.keys(packs).length,
    "packs",
  );
}
build().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
