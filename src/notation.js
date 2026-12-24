import { tr } from "./i18n.js";
import { OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { locate } from "./scores.js";

const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const values = [
  [16, "whole"],
  [12, "half", 1],
  [8, "half"],
  [6, "quarter", 1],
  [4, "quarter"],
  [3, "eighth", 1],
  [2, "eighth"],
  [1, "16th"],
];
function drawPitch(p) {
  const pc = p % 12,
    letter = "CCDDEFFGGAAB"[pc];
  return (
    "<pitch><step>" +
    letter +
    "</step>" +
    ([1, 3, 6, 8, 10].includes(pc) ? "<alter>1</alter>" : "") +
    "<octave>" +
    (Math.floor(p / 12) - 1) +
    "</octave></pitch>"
  );
}
// Approximate unnotated MIDI as chords on a sixteenth-note grid.
// Split at attacks, releases and barlines, retaining sustained notes as ties.
function generated(score) {
  const list = score.parts
    .map(
      (p, i) =>
        '<score-part id="P' +
        i +
        '"><part-name>' +
        escape(p.displayName || p.name) +
        "</part-name><part-abbreviation>" +
        escape(p.displayName || p.name) +
        "</part-abbreviation></score-part>",
    )
    .join("");
  const parts = score.parts
    .map((p, i) => {
      const [sign, line] =
        p.original === "viola"
          ? ["C", 3]
          : p.original === "cello" ||
              p.original === "bassoon" ||
              p.hi + p.lo < 117
            ? ["F", 4]
            : ["G", 2];
      let startIdx = 0,
        prev = "";
      const body = score.bars
        .map(({ q, end, num, den }, index) => {
          const length = Math.max(1, Math.round((end - q) * 4));
          let measure = '<measure number="' + (index + 1) + '">';
          if (prev !== num + "/" + den) {
            measure +=
              "<attributes><divisions>4</divisions><key><fifths>" +
              (score.id === 0 ? 2 : 0) +
              "</fifths></key><time><beats>" +
              num +
              "</beats><beat-type>" +
              den +
              "</beat-type></time><clef><sign>" +
              sign +
              "</sign><line>" +
              line +
              "</line></clef></attributes>";
            prev = num + "/" + den;
          }
          while (
            startIdx < p.notes.length &&
            p.notes[startIdx].q + p.notes[startIdx].d <= q + 0.00001
          )
            startIdx++;
          const notes = [],
            cuts = new Set([0, length]);
          for (
            let k = startIdx;
            k < p.notes.length && p.notes[k].q < end - 0.00001;
            k++
          ) {
            const n = p.notes[k],
              a = Math.round((n.q - q) * 4),
              b = Math.max(a + 1, Math.round((n.q + n.d - q) * 4));
            if (b <= 0 || a >= length) continue;
            notes.push({ pitch: Math.round(n.p), a, b });
            cuts.add(Math.max(0, a));
            cuts.add(Math.min(b, length));
          }
          const bounds = [...cuts].sort((a, b) => a - b);
          for (let j = 1; j < bounds.length; j++) {
            let t = bounds[j - 1];
            const active = notes.filter((n) => n.a <= t && n.b > t);
            if (!active.length) active.push(null);
            while (t < bounds[j]) {
              const [duration, type, dot] = values.find(
                ([len]) => len <= bounds[j] - t,
              );
              active.forEach((n, k) => {
                const ties = n
                  ? [
                      ...(n.a < t ? ["stop"] : []),
                      ...(n.b > t + duration ? ["start"] : []),
                    ]
                  : [];
                measure +=
                  "<note>" +
                  (k ? "<chord/>" : "") +
                  (n ? drawPitch(n.pitch) : "<rest/>") +
                  "<duration>" +
                  duration +
                  "</duration>" +
                  ties.map((x) => '<tie type="' + x + '"/>').join("") +
                  "<voice>1</voice><type>" +
                  type +
                  "</type>" +
                  (dot ? "<dot/>" : "") +
                  (ties.length
                    ? "<notations>" +
                      ties.map((x) => '<tied type="' + x + '"/>').join("") +
                      "</notations>"
                    : "") +
                  "</note>";
              });
              t += duration;
            }
          }
          return measure + "</measure>";
        })
        .join("");
      return '<part id="P' + i + '">' + body + "</part>";
    })
    .join("");
  return (
    '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list>' +
    list +
    "</part-list>" +
    parts +
    "</score-partwise>"
  );
}
const el = (id) => document.getElementById(id);
let token = 0,
  loaded,
  om,
  measures = [],
  zoom = innerWidth < 650 ? 0.66 : 0.78,
  prev = -1,
  layoutWidth = 0,
  playbackTime;
export function invalidateSheet() {
  token++;
  loaded = null;
  om = null;
  measures = [];
  prev = -1;
  el("notation").replaceChildren();
}
function notationSource(score) {
  if (!score.doc) return generated(score);
  const copy = score.doc.cloneNode(true);
  // Only a one-to-one part can safely rename a printed heading. Linked
  // reference scores and shared labels on multi-staff parts stay intact.
  const aliases = new Map();
  for (const p of score.parts || [])
    if (p.xmlPartId && p.customName) aliases.set(p.xmlPartId, p.customName);
  if (aliases.size)
    for (const part of copy.querySelectorAll("score-part")) {
      const name = aliases.get(part.id);
      if (!name) continue;
      for (const label of part.querySelectorAll("part-name, part-abbreviation"))
        label.textContent = name;
    }
  return copy;
}
export async function displaySheet(score, t, force = false) {
  if (loaded === score && !force) {
    follow(t, true);
    return;
  }
  const id = ++token;
  const target = el("notation");
  const holder = document.createElement("div");
  const message = el("sheetMessage");
  target.replaceChildren(holder);
  message.hidden = false;
  message.textContent = tr("正在排版五线谱…");
  el("barGlow").hidden = el("beatLine").hidden = true;
  loaded = null;
  measures = [];
  prev = -1;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  if (token !== id || el("sheet").hidden) return;
  try {
    om = new OpenSheetMusicDisplay(holder, {
      autoResize: false,
      backend: "svg",
      drawingParameters: "compacttight",
      drawCredits: false,
      drawTitle: false,
      drawComposer: false,
      drawPartNames: true,
      drawPartAbbreviations: true,
      drawMeasureNumbers: true,
      measureNumberInterval: 1,
      autoBeam: !score.doc,
      disableCursor: true,
      newSystemFromXML: false,
      newPageFromXML: false,
    });
    om.EngravingRules.RepetitionAllowFirstMeasureBeginningRepeatBarline = true;
    await om.load(notationSource(score));
    if (token !== id || el("sheet").hidden) return;
    om.Zoom = zoom;
    om.render();
    // Compare against the final viewport, including any vertical scrollbar.
    layoutWidth = el("sheetScroll").clientWidth;
    const unit = 10 * zoom;
    measures = om.GraphicSheet.MeasureList.map((staffs, i) => {
      let ms = staffs.filter(Boolean);
      if (!ms.length || !score.bars[i]) return;
      const first = ms[0].PositionAndShape,
        last = ms.at(-1).PositionAndShape;
      const x = first.AbsolutePosition.x * unit,
        y = first.AbsolutePosition.y * unit;
      let entries = ms.flatMap((s) =>
        s.staffEntries.map((e) => ({
          q: score.bars[i].q + e.relInMeasureTimestamp.RealValue * 4,
          x: e.PositionAndShape.AbsolutePosition.x * unit,
        })),
      );
      entries.sort((a, b) => a.q - b.q);
      return {
        i,
        x,
        y: y - 13,
        w: first.Size.width * unit,
        h: (last.AbsolutePosition.y - first.AbsolutePosition.y + 4) * unit + 26,
        entries,
      };
    });
    if (!measures.some(Boolean)) throw Error("Empty staff");
    message.hidden = true;
    loaded = score;
    follow(playbackTime(), true);
  } catch (error) {
    if (token !== id) return;
    console.warn("五线谱排版失败", error.message);
    message.hidden = false;
    message.textContent = tr(
      "这份谱面无法排版。请切换到音符图，或重新导出 MusicXML。",
    );
    measures = [];
    target.replaceChildren();
    return false;
  }
}
export function follow(t, force = false) {
  if (!loaded || el("sheet").hidden) return;
  const q = loaded.beats(t),
    i = locate(loaded.bars, q + 0.00001, "q"),
    m = measures[i];
  if (!m || !Number.isFinite(q)) {
    el("barGlow").hidden = el("beatLine").hidden = true;
    prev = -1;
    return;
  }
  const mark = el("barGlow"),
    beat = el("beatLine"),
    entry = m.entries[locate(m.entries, q + 0.0001, "q")],
    bx = entry?.x ?? m.x + 6;
  if (force || i !== prev) {
    const scroller = el("sheetScroll"),
      vw = scroller.clientWidth,
      vh = scroller.clientHeight,
      top = scroller.scrollTop,
      left = scroller.scrollLeft;
    if (!vw || !vh) return false;
    prev = i;
    mark.hidden = false;
    beat.hidden = false;
    Object.assign(mark.style, {
      left: m.x + "px",
      width: m.w + "px",
      top: m.y + "px",
      height: m.h + "px",
    });
    Object.assign(beat.style, { top: m.y + "px", height: m.h + "px" });
    mark.dataset.bar = i + 1;
    if (m.y < top || m.y + m.h > top + vh - 4)
      scroller.scrollTop = Math.max(0, m.y - 28);
    if (m.w > vw && (bx < left || bx + 2 > left + vw))
      scroller.scrollLeft = Math.max(0, bx - 35);
    else if (m.w <= vw && (m.x < left || m.x + m.w > left + vw))
      scroller.scrollLeft =
        m.x + m.w <= vw ? 0 : Math.max(m.x + m.w - vw, m.x - 35);
  }
  beat.style.left = bx + "px";
}
export function setupSheet(getScore, getTime, seek) {
  playbackTime = getTime;
  el("notation").onclick = (e) => {
    if (!loaded) return;
    const b = el("notation").getBoundingClientRect(),
      x = e.clientX - b.left,
      y = e.clientY - b.top;
    const m = measures.find(
      (m) => m && x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h,
    );
    if (!m) return;
    const n = m.entries.reduce(
      (a, b) => (!a || Math.abs(x - b.x) < Math.abs(x - a.x) ? b : a),
      null,
    );
    const seconds = loaded.seconds(n?.q ?? loaded.bars[m.i].q, getTime());
    if (Number.isFinite(seconds)) seek(seconds);
  };
  for (const [id, change] of [
    ["zoomIn", 0.1],
    ["zoomOut", -0.1],
  ]) {
    el(id).onclick = () => {
      zoom = Math.min(1.41, Math.max(0.51, zoom + change));
      displaySheet(getScore(), getTime(), true);
    };
  }
  let timer;
  new ResizeObserver(() => {
    clearTimeout(timer);
    if (!loaded || el("sheet").hidden) return;
    if (el("sheetScroll").clientWidth !== layoutWidth)
      timer = setTimeout(() => {
        if (
          loaded &&
          !el("sheet").hidden &&
          el("sheetScroll").clientWidth !== layoutWidth
        )
          displaySheet(getScore(), getTime(), true);
      }, 180);
  }).observe(el("sheetScroll"));
}
