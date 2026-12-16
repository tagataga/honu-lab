// Render the complete preset (including its SF2 zones and modulators) offline.
// Packs contain a padded JSON directory followed by little-endian PCM16.
const fs = require("node:fs");
const {
  SpessaLog,
  SpessaSynthProcessor,
  SoundBankLoader,
} = require("spessasynth_core");
const sr = 32000,
  frames = 49152;
function render(synth, drum, root, velocity) {
  synth.stopAll(true);
  synth.noteOn(drum ? 9 : 0, root, velocity);
  const left = new Float32Array(frames),
    right = new Float32Array(frames);
  for (let i = 0; i < frames; i += 128) synth.process(left, right, i, 128);
  let peak = 0,
    sum = 0,
    last = 0;
  for (let i = 0; i < frames; i++) {
    const v = (left[i] = (left[i] + right[i]) * 0.5);
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
    if (Math.abs(v) > 0.00005) last = i;
  }
  if (peak < 0.0001) return;
  const length = drum ? Math.min(frames, last + 256) : frames;
  // Match loop length to whole pitch periods and crossfade across the seam.
  const period = sr / (440 * 2 ** ((root - 69) / 12));
  const a = drum ? 0 : frames - Math.round(24000 / period) * period;
  const start = Math.round(a),
    fade = 6400;
  const gain = Math.min(0.94 / peak, 0.16 / Math.sqrt(sum / length));
  const pcm = Buffer.alloc(length * 2);
  for (let i = 0; i < length; i++) {
    let x = left[i];
    if (!drum && i >= length - fade) {
      const k = length - i;
      x += (left[start - k] - x) * (1 - k / fade);
    } else if (drum && i > length - 256) x *= (length - i) / 256;
    pcm.writeInt16LE(Math.round(x * gain * 32767), 2 * i);
  }
  return { root, velocity, a: start, b: length, pcm };
}
module.exports = function packs(dir) {
  fs.mkdirSync(dir, { recursive: true });
  SpessaLog.setLogLevel(false, false, false);
  const synth = new SpessaSynthProcessor(sr, {
    effectsEnabled: false,
    eventsEnabled: false,
  });
  const sf = fs.readFileSync("../node_modules/generaluser/GeneralUser.sf2");
  synth.soundBankManager.addSoundBank(
    SoundBankLoader.fromArrayBuffer(
      sf.buffer.slice(sf.byteOffset, sf.byteOffset + sf.length),
    ),
    "GeneralUser",
  );
  const manifest = {};
  for (let program = 0; program <= 128; program++) {
    const drum = program === 128,
      info = [],
      audio = [];
    synth.programChange(0, program % 128);
    let offset = 0;
    const orchestral =
      program === 0 || (program >= 40 && program <= 75) || drum;
    const [low, high] = {
      40: [54, 102],
      41: [48, 90],
      42: [36, 84],
      43: [24, 72],
      47: [36, 60],
      56: [54, 84],
      57: [36, 72],
      58: [24, 60],
      60: [36, 78],
      68: [60, 90],
      69: [54, 84],
      70: [36, 78],
      71: [48, 90],
      72: [72, 108],
      73: [60, 96],
      128: [27, 87],
    }[program] || [30, 96];
    for (let root = low; root <= high; root += drum ? 1 : orchestral ? 6 : 9) {
      for (const velocity of orchestral ? [58, 108] : [92]) {
        const result = render(synth, drum, root, velocity);
        if (!result) continue;
        const { pcm, ...sample } = result;
        info.push({ ...sample, sr, offset });
        audio.push(pcm);
        offset += pcm.length;
      }
    }
    if (!info.length) throw Error("Silent preset " + program);
    const header = Buffer.from(JSON.stringify(info));
    const length = Buffer.alloc(4);
    length.writeUInt32LE(header.length);
    const data = Buffer.concat([
      length,
      header,
      Buffer.alloc(header.length % 2),
      ...audio,
    ]);
    const hash = require("node:crypto")
      .createHash("sha256")
      .update(data)
      .digest("hex")
      .slice(0, 12);
    const file = program + "-" + hash + ".bin";
    fs.writeFileSync(dir + "/" + file, data);
    manifest[program] = "samples/" + file;
  }
  return manifest;
};
