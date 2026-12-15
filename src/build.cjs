const fs = require("fs"),
  esbuild = require("esbuild");
const read = (f) => fs.readFileSync(f, "utf8"),
  b64 = (f) => fs.readFileSync(f).toString("base64");
if (!fs.existsSync("scene.webp")) require("./scene.cjs");
if (!fs.existsSync("bank.json")) require("./samples.cjs");
let code = esbuild.buildSync({
  entryPoints: ["app.js"],
  bundle: true,
  write: false,
  minify: true,
  legalComments: "none",
  target: "es2022",
  charset: "utf8",
}).outputFiles[0].text;
const licenses = [
  "generaluser/LICENSE.txt",
  "fflate/LICENSE",
  "lucide/LICENSE",
  "opensheetmusicdisplay/LICENSE",
  "opensheetmusicdisplay/build/opensheetmusicdisplay.min.js.LICENSE.txt",
  "midi-file/LICENSE.md",
  "@fontsource-variable/inter/LICENSE",
]
  .map((s) => s + "\n" + read("../node_modules/" + s))
  .join("\n\n");
const css = (read("style.css")+read("sheet.css"))
  .replace("SCENEDATA", b64("scene.webp"))
  .replace(
    "FONTDATA",
    b64(
      "../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
    ),
  );
const turtle=read("honu.svg")
const html = read("page.html")
  .replace("<!--TURTLE-->",turtle)
  .replace("ICONDATA",encodeURIComponent(turtle))
  .replace("/*STYLE*/", () => css)
  .replace(
    "/*SCRIPT*/",
    () => code + "\n/*\n" + licenses.replaceAll("*/", "* /") + "\n*/",
  );
fs.mkdirSync("../outputs", { recursive: true });

fs.writeFileSync("../outputs/Honu-Lab.html", html);
fs.mkdirSync("../outputs/local", { recursive: true });
fs.copyFileSync("server.cjs","../outputs/local/server.cjs");
fs.copyFileSync("../Start-Honu-Lab.cmd","../outputs/Start-Honu-Lab.cmd");
console.log("Built outputs/Honu-Lab.html", html.length);
