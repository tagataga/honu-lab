// Small embedded fallback for the standalone HTML. Pages uses render-bank.cjs.
const fs = require("fs");
const { SoundFont2 } = require("soundfont2");
const sf = new SoundFont2(
  fs.readFileSync("../node_modules/generaluser/GeneralUser.sf2"),
);
const groups = {
  violin: "Violin-",
  viola: "Viola-",
  cello: "Cello-",
  flute: "Flute-",
  piano: "Grand Piano-",
  clarinet: "Clarinet-",
  oboe: "Oboe-",
  guitar: "Nylon Guitar-",
  trumpet: "Trumpet-",
  bassoon: "Bassoon-",
  pizz: "Pizz. Strings-",
};
const bank = {};
for (const [key, prefix] of Object.entries(groups)) {
  const list = (bank[key] = []);
  for (let { header: h, data } of sf.samples.filter((s) =>
    s.header.name.startsWith(prefix),
  )) {
    const { sampleRate: sr, startLoop: a, endLoop: b } = h;
    let p = h.name.slice(prefix.length);
    let expected =
      12 * (1 + Number(p.at(-1))) +
      "C C# D D# E F F# G G# A A# B".split(" ").indexOf(p.slice(0, -1));
    if (key === "cello") expected += 12;
    if (key === "trumpet" && sr > 40000) continue;
    const freq = 440 * 2 ** ((expected - 69) / 12);
    const periods = Math.round(((b - a) * freq) / sr);
    let root = 69 + 12 * Math.log2((periods * sr) / (b - a) / 440);
    let max = 0,
      sum = 0;
    for (let i = 0; i < b; i++) {
      max = Math.max(max, Math.abs(data[i]));
      if (i >= a) sum += data[i] * data[i];
    }
    const rms = Math.sqrt(sum / (b - a));
    const norm = Math.min(0.99 / max, 0.18 / rms);
    if (!["guitar", "trumpet", "oboe", "flute", "pizz"].includes(key))
      root = h.originalPitch;
    else if (!isFinite(root) || Math.abs(root - expected) > 0.8)
      root = expected;
    if (key === "guitar" || key === "oboe") root = expected + 12;
    if (key === "trumpet" && expected === 90) root = 78;
    if (key === "piano" && root === 66) root = 67;
    // Estimate mean pitch over the sustained portion, including vibrato.
    const base = Math.round(root);
    let corr = [];
    const period = sr / (440 * 2 ** ((base - 69) / 12));
    for (
      let lag = Math.floor(period * 0.92) - 1;
      lag <= Math.ceil(period * 1.08) + 1;
      lag++
    ) {
      let r = 0,
        l = 0,
        v = 0;
      for (let i = Math.floor(0.36 * b); i < b; i++) {
        r += data[i] * data[i - lag];
        l += data[i] ** 2;
        v += data[i - lag] ** 2;
      }
      corr[lag] = r / Math.sqrt(l * v);
    }
    let m = corr.indexOf(Math.max(...corr.filter(Number.isFinite)));
    let peak =
      m +
      (0.5 * (corr[m - 1] - corr[m + 1])) /
        (corr[m - 1] - 2 * corr[m] + corr[m + 1]);
    if (Number.isFinite(peak)) root = 69 + 12 * Math.log2(sr / peak / 440);
    console.log(h.name, base, root.toFixed(2));
    list.push({
      root,
      sr,
      a,
      b,
      norm,
      pcm: Buffer.from(data.buffer, data.byteOffset, b * 2).toString("base64"),
    });
  }
}
fs.writeFileSync("bank.json", JSON.stringify(bank));
