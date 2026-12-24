import { getSample } from "./packs.js";

// Build compact transferable events once per score/voice selection. Never
// transfer the pack itself: several instruments can share its backing buffer.
function compile(score, panFor) {
  const samples = [],
    index = new Map(),
    buffers = [];
  const collect = (array) => {
    buffers.push(array.buffer);
    return array;
  };
  function sampleId(part, n) {
    const s = getSample(part, n);
    if (!s) return -1;
    if (!index.has(s)) {
      const pcm = s.values
        ? s.values.slice()
        : new Int16Array(
            Uint8Array.from(atob(s.pcm), (x) => x.charCodeAt(0)).buffer,
          );
      index.set(s, samples.length);
      const { sr, norm, root, a, b } = s;
      samples.push({ sr, norm, root, a, b, pcm: collect(pcm) });
    }
    return index.get(s);
  }
  const tracks = score.parts.map((p) => {
    const notes = collect(new Float64Array(p.notes.length * 6));
    p.notes.forEach((n, i) => {
      notes.set([n.t, n.end, n.until, n.p, n.v, sampleId(p, n)], i * 6);
    });
    const controls = collect(new Float64Array((p.controls?.length || 0) * 2));
    p.controls?.forEach((e, i) =>
      controls.set([e.t, e.volume * e.expression], i * 2),
    );
    return {
      notes,
      controls,
      tone: p.tone,
      pan: score.parts.length === 1 ? 0 : panFor(p),
    };
  });
  const clicks = collect(new Float64Array(score.clicks.length * 2));
  score.clicks.forEach((e, i) => clicks.set([e.t, +e.accent], i * 2));
  return { data: { type: "score", samples, tracks, clicks }, buffers };
}

export async function createEnsemble(ctx, panFor, fail, notify) {
  const url = URL.createObjectURL(
    new Blob([__PROCESSOR__], { type: "text/javascript" }),
  );
  let timer;
  try {
    await Promise.race([
      ctx.audioWorklet.addModule(url),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error("Audio module timed out")), 4000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    URL.revokeObjectURL(url);
  }
  const node = new AudioWorkletNode(ctx, "honu-ensemble", {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
  });
  node.onprocessorerror = fail;
  let current, tones;
  // A previous run's end can be in flight while the user seeks or restarts.
  let run = 0;
  node.port.onmessage = ({ data }) => {
    if (data.run === run) notify(data.type, data.anchor);
  };
  const send = (msg) => node.port.postMessage(msg);
  return {
    node,
    prepare(score) {
      const key = score.parts.map((p) => p.tone).join(",");
      if (current === score && key === tones) return;
      const { data, buffers } = compile(score, panFor);
      node.port.postMessage(data, buffers);
      current = score;
      tones = key;
    },
    // Swap in freshly loaded samples without disturbing playback: only the
    // sample table and per-track note events change.
    refresh(score) {
      const key = score.parts.map((p) => p.tone).join(",");
      if (current !== score || key !== tones) return;
      const { data, buffers } = compile(score, panFor);
      node.port.postMessage({ ...data, type: "samples" }, buffers);
    },
    play({ anchor, pos, rate, loop, endTime: stop }, type = "start") {
      send({ type, run: ++run, anchor, pos, rate, loop, stop });
    },
    stop() {
      run++;
      send({ type: "stop" });
    },
    rate({ anchor, pos, rate }) {
      send({ type: "rate", anchor, pos, rate });
    },
    mix({ score, met }) {
      send({
        type: "mix",
        gains: score.parts.map((p) => (p.on ? p.vol : 0)),
        met,
      });
    },
    pause() {
      run++;
      send({ type: "pause" });
    },
    dispose() {
      node.onprocessorerror = null;
      node.port.onmessage = null;
      node.disconnect();
      send({ type: "dispose" });
      node.port.close();
    },
  };
}
