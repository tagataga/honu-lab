import { locate, readScore } from "./scores.js";

// A positive offset skips lead-in measures in the MIDI. Map the fraction
// within each bar, never the printed tempo or instrument assignments.
export function referenceView(midi, ref) {
  const sheet = ref.sheet;
  function map(q, source, target, offset) {
    const i = locate(source, q + 1e-7, "q");
    const a = source[i],
      b = target[i + offset];
    if (!b || q >= a.end + 1e-6) return NaN;
    return b.q + (b.end - b.q) * Math.max(0, (q - a.q) / (a.end - a.q));
  }
  return {
    doc: sheet.doc,
    bars: sheet.bars,
    beats: (t) => map(midi.beats(t), midi.bars, sheet.bars, -ref.offset),
    seconds: (q) => {
      const beat = map(q, sheet.bars, midi.bars, ref.offset);
      return Number.isFinite(beat) ? midi.seconds(beat) : NaN;
    },
  };
}
export async function readReference(file, offset = 0) {
  if (/\.(pdf|jpg|jpeg|webp|png)$/i.test(file.name)) {
    if (/\.pdf$/i.test(file.name)) {
      if ((await file.slice(0, 5).text()) !== "%PDF-") throw Error();
    } else {
      const img = new Image();
      const url = URL.createObjectURL(file);
      try {
        img.src = url;
        await img.decode();
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    return { file, offset: 0 };
  }
  const sheet = await readScore(file);
  if (!sheet.doc) throw Error();
  return { file, sheet, offset };
}
