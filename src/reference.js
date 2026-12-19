import { locate, readScore } from "./scores.js";
import { repeatOrder } from "./repeats.js";

// A positive offset skips lead-in measures in the MIDI. Map the fraction
// within each bar, never the printed tempo or instrument assignments.
export function referenceView(midi, ref) {
  const sheet = ref.sheet;
  const order = repeatOrder(sheet);
  // Some MIDI exporters omit repeats. Prefer the closer length and allow
  // an explicit choice when a pickup or an extra section is ambiguous.
  const length = midi.bars.length - ref.offset;
  ref.repeats =
    !!order &&
    (ref.repeats ??
      Math.abs(order.length - length) <= Math.abs(sheet.bars.length - length));
  const runs = [];
  if (order)
    for (let i = 0; i < order.length; i++)
      runs.push(i && order[i] !== order[i - 1] + 1 ? i : (runs[i - 1] ?? 0));
  function map(q, a, b) {
    if (!a) return NaN;
    if (!b || q >= a.end + 1e-6) return NaN;
    return b.q + (b.end - b.q) * Math.max(0, (q - a.q) / (a.end - a.q));
  }
  return {
    doc: sheet.doc,
    bars: sheet.bars,
    order,
    beats(t) {
      const q = midi.beats(t);
      const i = locate(midi.bars, q + 1e-7, "q");
      const visit = i - ref.offset;
      const printed = ref.repeats ? order[visit] : visit;
      return map(q, midi.bars[i], sheet.bars[printed]);
    },
    seconds: (q, now = 0) => {
      const printed = locate(sheet.bars, q + 1e-7, "q");
      let visit = printed;
      if (ref.repeats) {
        const current =
          locate(midi.bars, midi.beats(now) + 1e-7, "q") - ref.offset;
        let best = Infinity;
        visit = -1;
        for (let i = 0; i < order.length; i++) {
          if (order[i] !== printed || !midi.bars[i + ref.offset]) continue;
          // Prefer the current pass, even near the start of the second pass.
          const distance =
            Math.abs(current - i) +
            (runs[i] === runs[current] ? 0 : order.length);
          if (distance < best) {
            best = distance;
            visit = i;
          }
        }
        if (visit < 0) return NaN;
      }
      const beat = map(q, sheet.bars[printed], midi.bars[visit + ref.offset]);
      return Number.isFinite(beat) ? midi.seconds(beat) : NaN;
    },
  };
}
export async function readReference(file, offset = 0, repeats) {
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
  return { file, sheet, offset, repeats };
}
