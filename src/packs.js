import { programs } from "./instruments.js";
import { tr } from "./i18n.js";
const paths = __PACKS__;
const local = __SITE__ ? null : require("./bank.json");
const pending = new Map(),
  loaded = new Map();
function program(p) {
  return programs[p.tone];
}
async function fetchPack(id) {
  const url = paths[id];
  // The initial navigation can start loading before the SW takes control.
  const cache = await globalThis.caches
    ?.open("honu-media-" + __MEDIA__)
    .catch(() => null);
  const controlled = !!navigator.serviceWorker?.controller;
  let response = await cache?.match(url).catch(() => null);
  const hit = !!response;
  response ??= await fetch(url, { signal: AbortSignal.timeout?.(30000) });
  if (!response.ok) throw Error("Sample unavailable");
  const buffer = await response.arrayBuffer();
  const length = new DataView(buffer).getUint32(0, true);
  const samples = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 4, length)),
  );
  for (const s of samples) {
    s.values = new Int16Array(
      buffer,
      4 + length + (length % 2) + s.offset,
      s.b,
    );
    s.norm = 1 / 32768;
  }
  if (!samples.length) throw Error("Empty sample pack");
  if (!hit && !controlled)
    await cache?.put(url, new Response(buffer)).catch(() => {});
  return samples;
}
let generation = 0;
export async function prepareSounds(parts) {
  if (local) return false;
  const version = ++generation;
  const wanted = new Set(parts.map(program));
  for (const key of loaded.keys()) if (!wanted.has(key)) loaded.delete(key);
  const queue = [...wanted].filter((id) => !loaded.has(id));
  const total = queue.length,
    el = document.getElementById("loading");
  let done = 0,
    added = 0,
    failed = false;
  function report() {
    if (version !== generation) return;
    el.hidden = done === total && !failed;
    el.textContent =
      failed && done === total
        ? tr("部分音色不可用，使用基础音色")
        : tr("加载音色") + " " + done + "/" + total;
  }
  report();
  await Promise.all(
    Array.from({ length: Math.min(4, total) }, async () => {
      while (queue.length && version === generation) {
        const id = queue.shift();
        if (!pending.has(id))
          pending.set(
            id,
            fetchPack(id).finally(() => pending.delete(id)),
          );
        try {
          const samples = await pending.get(id);
          if (version === generation && !loaded.has(id)) {
            loaded.set(id, samples);
            added++;
          }
        } catch {
          failed = true;
        }
        if (version === generation) {
          done++;
          report();
        }
      }
    }),
  );
  return version === generation && added > 0;
}
export function getSample(p, n) {
  const id = program(p);
  let list = loaded.get(id);
  if (list) {
    const rank = (s) =>
      Math.abs(s.root - n.p) * 128 + Math.abs(s.velocity - n.v * 127);
    return list.reduce((a, b) => (rank(a) <= rank(b) ? a : b));
  }
  if (!local || p.tone === "drum") return;
  const alias = {
    tuba: "bassoon",
    horn: "trumpet",
    trombone: "trumpet",
    brass: "trumpet",
    muted: "trumpet",
    harp: "guitar",
    piccolo: "flute",
    contrabass: "cello",
    strings: "violin",
    tremolo: "violin",
    englishHorn: "oboe",
    sax: "clarinet",
    tenorSax: "clarinet",
    sopranoSax: "clarinet",
    baritoneSax: "bassoon",
  };
  list = local[p.tone] || local[alias[p.tone]] || local.piano;
  return list.reduce((a, b) =>
    Math.abs(b.root - n.p) < Math.abs(a.root - n.p) ? b : a,
  );
}
