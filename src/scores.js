import { parseMidi } from "midi-file";
import { unzipSync } from "fflate";
import { tones, gm, tone, matchTone, gmNames } from "./instruments.js";
export { tones };
function meta(text) {
  const raw = text.replace(/\0/g, "").trim();
  // midi-file exposes text bytes as Latin-1.
  try {
    return new TextDecoder("utf-8", { fatal: true })
      .decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))
      .trim();
  } catch {
    return raw;
  }
}
const normalized = (s) =>
  s
    .toLowerCase()
    .replace(/\.midi?$/, "")
    .replace(/[\s_.-]/g, "");
function midiPart(part, trackName, multiple, blocked) {
  const { channel, program, instrument } = part;
  const valid = (s) =>
    s &&
    !blocked.has(normalized(s)) &&
    !/^(?:track|untitled|part|channel|midi(?:track)?|instrument|音轨|トラック)\d*$/i.test(
      normalized(s),
    );
  const named = valid(instrument) && matchTone(instrument);
  const track = valid(trackName) && matchTone(trackName);
  const base = channel === 9 ? "drum" : gm(program);
  const fits = (t) =>
    t &&
    (t === base ||
      (channel !== 9 &&
        (program == null ||
          program === 0 ||
          (base === "strings" &&
            ["violin", "viola", "cello", "contrabass"].includes(t)) ||
          (base === "brass" &&
            ["horn", "trumpet", "trombone", "tuba"].includes(t)))));
  const keep =
    !multiple &&
    fits(track) &&
    (!fits(named) || named === track || named === base);
  const useInstrument =
    valid(instrument) &&
    (!named || fits(named)) &&
    (!multiple || named === base || part.scoped);
  part.tone = keep ? track : (useInstrument && named) || base;
  part.name = keep
    ? trackName
    : useInstrument
      ? instrument
      : (gmNames[program] ?? tones[base]);
  part.autoName = !keep && !useInstrument;
}
const note = (q, d, p, v = 0.8) => ({ q, d, p, v });
export const demos = [
  ["D 大调卡农", "约翰·帕赫贝尔", "弦乐四重奏"],
  ["欢乐颂", "路德维希·范·贝多芬", "木管四重奏"],
];
export function example(id) {
  let parts = [],
    bpm = id ? 96 : 76,
    barCount = id ? 16 : 32;
  if (!id) {
    // Eight two-measure variations on the Canon ground, with staggered entries.
    const variations = [
      [78, 76, 74, 73, 71, 69, 71, 73],
      [74, 73, 71, 69, 67, 66, 67, 64],
      [62, 66, 69, 67, 66, 62, 66, 64, 62, 59, 62, 69, 67, 71, 69, 67],
      [66, 62, 64, 73, 74, 78, 81, 69, 71, 67, 69, 66, 62, 74, 74, 73],
      [
        74, 73, 74, 62, 61, 69, 64, 66, 62, 74, 73, 71, 73, 78, 81, 83, 79, 78,
        76, 79, 78, 76, 74, 73, 71, 69, 67, 66, 64, 67, 66, 64,
      ],
      [
        62, 64, 66, 67, 69, 64, 69, 66, 64, 69, 67, 66, 67, 71, 69, 67, 66, 62,
        64, 73, 74, 78, 76, 74, 67, 74, 73, 71, 69, 76, 69, 73,
      ],
      [74, 78, 81, 85, 86, 83, 81, 78, 79, 83, 81, 78, 79, 74, 76, 73],
      [78, 81, 76, 73, 74, 78, 73, 69, 71, 74, 69, 66, 67, 71, 69, 73],
    ];
    const line = [3, 4, 5, 6, 7, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 0];
    for (let j = 0; j < 4; j++) {
      const notes = [];
      for (let i = 0; i < 16; i++) {
        let seq =
          j === 3
            ? [50, 45, 47, 42, 43, 38, 43, 45]
            : variations[
                line[i - j] ?? (j === 2 && i === 0 ? 0 : i === 1 ? 1 : 2)
              ];
        let d = 8 / seq.length;
        seq.forEach((p, k) =>
          notes.push(
            note(
              i * 8 + k * d,
              d,
              p - (j === 2 ? 12 : 0),
              (0.83 +
                0.05 * Math.cos(k * d * Math.PI) +
                0.04 * Math.sin(k * 0.73)) *
                (j === 1 ? 0.9 : 1),
            ),
          ),
        );
      }
      notes.splice(notes.findIndex((n) => n.q >= 126));
      notes.push(note(126, 2, [78, 74, 57, 38][j]));
      parts.push({
        name: ["第一小提琴", "第二小提琴", "中提琴", "大提琴"][j],
        tone: ["violin", "violin", "viola", "cello"][j],
        notes,
      });
    }
  } else {
    const melody = [
      [76, 76, 77, 79],
      [79, 77, 76, 74],
      [72, 72, 74, 76],
      [76, 74, 74],
      [76, 76, 77, 79],
      [79, 77, 76, 74],
      [72, 72, 74, 76],
      [74, 72, 72],
      [74, 74, 76, 72],
      [74, 76, 77, 76, 72],
      [74, 76, 77, 76, 74],
      [72, 74, 67],
      [76, 76, 77, 79],
      [79, 77, 76, 74],
      [72, 72, 74, 76],
      [74, 72, 72],
    ];
    const chords = [
      [48, 55, 64],
      [43, 59, 62],
      [48, 55, 64],
      [43, 59, 62],
      [48, 55, 64],
      [43, 59, 62],
      [48, 55, 64],
      [48, 55, 64],
      [45, 57, 64],
      [41, 57, 65],
      [43, 59, 62],
      [43, 59, 62],
      [48, 55, 64],
      [43, 59, 62],
      [48, 55, 64],
      [48, 55, 64],
    ];
    ["flute", "oboe", "clarinet", "bassoon"].forEach((tone, j) => {
      let notes = [];
      melody.forEach((m, i) => {
        let q = i * 4,
          [b, t, a] = chords[i];
        if (j === 0)
          m.forEach((p, k) => {
            let d =
              m.length === 3
                ? [1.5, 0.5, 2][k]
                : m.length === 5
                  ? [1, 0.5, 0.5, 1, 1][k]
                  : 1;
            notes.push(note(q, d, p));
            q += d;
          });
        if (j === 1)
          [a, t + 12, a, t + 12].forEach((p, k) =>
            notes.push(note(q + k, 1, p, 0.64)),
          );
        if (j === 2)
          [t, a, t, a, t, a, t, a].forEach((p, k) =>
            notes.push(note(q + k * 0.5, 0.5, p, 0.62)),
          );
        if (j === 3)
          notes.push(note(q, 2, b), note(q + 2, 2, i === 15 ? b : b + 7));
      });
      parts.push({ tone, name: tones[tone], notes });
    });
  }
  const [title, composer, kind] = demos[id];
  return prepare({
    title,
    composer,
    kind,
    id,
    parts,
    tempos: [{ q: 0, bpm }],
    end: barCount * 4,
  });
}
export function locate(array, x, key) {
  let l = 0,
    r = array.length;
  while (l < r) {
    let m = (l + r) >> 1;
    if (array[m][key] <= x) l = m + 1;
    else r = m;
  }
  return Math.max(0, l - 1);
}
function prepare({
  title,
  composer,
  kind,
  id,
  parts,
  tempos,
  meters = [],
  end = 0,
  bars,
}) {
  parts = parts.filter((p) => p.notes.length);
  if (!parts.length)
    throw Error("没有找到可演奏的音符，请确认文件包含音高和时值。");
  if (parts.length > 128)
    throw Error("声部过多，请先拆分为 128 个声部以内的文件。");
  let count = 0;
  for (const part of parts) {
    part.notes.sort((a, b) => a.q - b.q);
    for (let n of part.notes) {
      end = Math.max(end, n.q + n.d);
      count++;
    }
  }
  if (!Number.isFinite(end) || end > 60000 || count > 240000)
    throw Error("乐谱过长或包含无效时值，请分段导入。");
  tempos = [
    { q: 0, bpm: 100 },
    ...tempos.filter((t) => t.q >= 0 && t.bpm > 0 && t.bpm <= 1000),
  ].sort((a, b) => a.q - b.q);
  let q = 0,
    bpm = 100,
    t = 0;
  for (let a of tempos) {
    t += ((a.q - q) * 60) / bpm;
    a.t = t;
    bpm = a.bpm;
    q = a.q;
  }
  const seconds = (x) => {
    let a = tempos[locate(tempos, x, "q")];
    return a.t + ((x - a.q) * 60) / a.bpm;
  };
  const beats = (x) => {
    let a = tempos[locate(tempos, x, "t")];
    return a.q + ((x - a.t) * a.bpm) / 60;
  };
  let clicks = [];
  if (!bars) {
    meters = [{ q: 0, num: 4, den: 4 }, ...meters].sort((a, b) => a.q - b.q);
    bars = [];
    for (let pos = 0; pos < end - 1e-6;) {
      let k = locate(meters, pos, "q"),
        { num, den } = meters[k];
      if (!(num > 0 && den > 0 && den <= 128) || bars.length > 20000)
        throw Error("拍号或小节数异常。");
      bars.push({ q: pos, num, den });
      pos = Math.min(pos + (4 * num) / den, meters[k + 1]?.q ?? Infinity);
    }
  }
  if (
    !bars.length ||
    !isFinite(seconds(end)) ||
    seconds(end) <= 0 ||
    bars.length > 20000
  )
    throw Error("无法读取乐谱时值。");
  bars.forEach((bar, i) => {
    bar.end = bars[i + 1]?.q ?? end;
    if (!(bar.end > bar.q)) throw Error("小节时值异常，请检查谱表。");
    bar.t = seconds(bar.q);
    let step =
      bar.den === 8 && bar.num % 3 === 0 && bar.num > 3 ? 1.5 : 4 / bar.den;
    if (!isFinite(step) || step < 0.03125) throw Error("无法读取拍号。");
    for (let x = bar.q; x < bar.end - 1e-5; x += step)
      clicks.push({ t: seconds(x), accent: x === bar.q });
  });
  for (let part of parts) {
    for (const e of part.controls || []) e.t = seconds(e.q);
    let max = 0,
      lo = 128,
      hi = 0;
    for (let n of part.notes) {
      n.t = seconds(n.q);
      n.end = seconds(n.q + n.d);
      n.until = max = Math.max(max, n.end);
      lo = Math.min(lo, n.p);
      hi = Math.max(hi, n.p);
    }
    Object.assign(part, { lo, hi, original: part.tone });
  }
  return {
    title,
    composer,
    kind,
    id,
    parts,
    tempos,
    initialBpm: tempos[locate(tempos, 0, "q")].bpm,
    clicks,
    seconds,
    beats,
    bars,
    end,
    duration: seconds(end),
  };
}
function midi(data, title) {
  const { header, tracks } = parseMidi(data);
  if (!header.ticksPerBeat || header.format === 2)
    throw Error("请使用按拍计时的 MIDI 0 或 1 型文件。");
  let parts = [],
    tempos = [],
    meters = [];
  const blocked = new Set([normalized(title)]);
  const conductor = tracks[0];
  if (!conductor.some((e) => e.type === "noteOn"))
    for (const e of conductor)
      if (e.type === "trackName") blocked.add(normalized(meta(e.text)));
  for (let track of tracks) {
    let q = 0,
      groups = new Map(),
      name = "",
      instrument = "",
      prefix,
      channelNames = {},
      controls = {},
      prog = {},
      held = {},
      pedal = {},
      sustained = {};
    const release = (ch) => {
      for (let n of sustained[ch] || []) n.d = Math.max(0.02, q - n.q);
      sustained[ch] = [];
    };
    for (let e of track) {
      q += e.deltaTime / header.ticksPerBeat;
      let ch = e.channel,
        key = ch + "-" + e.noteNumber;
      switch (e.type) {
        case "trackName":
          name = meta(e.text);
          break;
        case "channelPrefix":
          prefix = e.channel;
          break;
        case "instrumentName":
          if (prefix == null) instrument = meta(e.text);
          else channelNames[prefix] = meta(e.text);
          break;
        case "setTempo":
          tempos.push({ q, bpm: 60000000 / e.microsecondsPerBeat });
          break;
        case "timeSignature":
          meters.push({ q, num: e.numerator, den: e.denominator });
          break;
        case "programChange":
          prog[ch] = e.programNumber;
          break;
        case "controller":
          if ([7, 11].includes(e.controllerType)) {
            const events = (controls[ch] ??= []);
            const state = events.at(-1) ?? { volume: 1, expression: 1 };
            events.push({
              ...state,
              q,
              [e.controllerType === 7 ? "volume" : "expression"]: e.value / 127,
            });
          }
          if (e.controllerType === 64) {
            pedal[ch] = e.value >= 64;
            if (!pedal[ch]) release(ch);
          }
          break;
        case "noteOn": {
          const program = ch === 9 ? 128 : prog[ch],
            k = ch + ":" + (program ?? 0);
          if (!groups.has(k))
            groups.set(k, {
              channel: ch,
              program,
              instrument: channelNames[ch] ?? instrument,
              scoped: ch in channelNames,
              notes: [],
            });
          let n = note(q, 0.25, e.noteNumber, e.velocity / 127);
          groups.get(k).notes.push(n);
          (held[key] ??= []).push(n);
          break;
        }
        case "noteOff": {
          let n = held[key]?.shift();
          if (n) {
            if (pedal[ch]) (sustained[ch] ??= []).push(n);
            else n.d = Math.max(0.02, q - n.q);
          }
        }
      }
    }
    for (let ch in sustained) release(ch);
    for (const part of groups.values()) {
      midiPart(part, name, groups.size > 1, blocked);
      delete part.scoped;
      part.controls = controls[part.channel] || [];
      part.switched = [...groups.values()].some(
        (other) => other !== part && other.channel === part.channel,
      );
      parts.push(part);
    }
  }
  return prepare({ title, kind: "MIDI", parts, tempos, meters });
}
const val = (el, sel, fallback = "") =>
  el?.querySelector(sel)?.textContent.trim() || fallback;
function xml(data) {
  const encoding =
    /encoding\s*=\s*["']([^"']+)/i.exec(
      new TextDecoder().decode(data.slice(0, 130)),
    )?.[1] || "utf-8";
  const doc = new DOMParser().parseFromString(
    new TextDecoder(encoding).decode(data),
    "application/xml",
  );
  if (doc.querySelector("parsererror"))
    throw Error("XML 内容不完整或格式有误，请重新导出。");
  return doc;
}
function musicxml(data, filename) {
  const doc = xml(data);
  if (doc.documentElement.localName !== "score-partwise")
    throw Error("请导出按声部组织的 MusicXML（score-partwise）。");
  let title = val(doc, "work-title", val(doc, "movement-title", filename)),
    composer = val(doc, 'creator[type="composer"]'),
    parts = [],
    tempos = [],
    bars = [],
    end = 0;
  for (let part of doc.querySelectorAll("score-partwise > part")) {
    const info = Array.from(doc.querySelectorAll("score-part")).find(
      (x) => x.id === part.id,
    );
    const name = val(info, "part-name", "声部 " + (parts.length + 1)),
      instrument = tone(
        name + " " + val(info, "instrument-name"),
        +val(info, "midi-program") - 1,
      );
    const percussionKeys = new Map(
      Array.from(info?.querySelectorAll("midi-instrument") || [], (item) => [
        item.id,
        +val(item, "midi-unpitched", "39") - 1,
      ]),
    );
    let groups = new Map(),
      ties = new Map(),
      div = 1,
      num = 4,
      den = 4,
      transpose = 0,
      bar = 0,
      pos = 0,
      velocity = 0.8;
    for (let measure of part.querySelectorAll("measure")) {
      let start = bars[bar]?.q ?? pos,
        cur = 0,
        max = 0,
        prev = 0;
      for (let el of measure.children) {
        if (el.localName === "attributes") {
          div = +val(el, "divisions", div);
          num = val(el, "time beats", String(num))
            .split("+")
            .reduce((a, b) => a + Number(b), 0);
          den = +val(el, "time beat-type", den);
          if (!(div > 0 && num > 0 && den > 0))
            throw Error("无效的时值或拍号。");
          if (el.querySelector("transpose"))
            transpose =
              +val(el, "transpose chromatic") +
              12 * Number(val(el, "transpose octave-change"));
        }
        const sound = el.localName === "sound" ? el : el.querySelector("sound");
        const bpm = Number(
          sound?.getAttribute("tempo") || val(el, "metronome per-minute"),
        );
        if (bpm)
          tempos.push({
            q: start + cur + Number(val(el, "offset")) / div,
            bpm,
          });
        if (+sound?.getAttribute("dynamics"))
          velocity = Math.min(1, +sound.getAttribute("dynamics") / 110);
        let d = Number(val(el, "duration")) / div;
        if (el.localName === "backup") cur = Math.max(0, cur - d);
        if (el.localName === "forward") cur += d;
        if (el.localName === "note" && d > 0) {
          const chord = el.querySelector("chord");
          if (!chord) {
            prev = cur;
            cur += d;
          }
          const staff = val(el, "staff", "1"),
            voice = val(el, "voice", "1"),
            pitch = el.querySelector("pitch");
          if (pitch || el.querySelector("unpitched")) {
            const p = pitch
              ? 12 * (1 + Number(val(pitch, "octave"))) +
                { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[
                  val(pitch, "step")
                ] +
                Number(val(pitch, "alter")) +
                transpose
              : (percussionKeys.get(el.querySelector("instrument")?.id) ??
                percussionKeys.values().next().value ??
                38);
            if (p >= 0 && p < 128) {
              const key = staff + "-" + voice + "-" + p;
              if (!groups.has(staff))
                groups.set(staff, {
                  autoName: !val(info, "part-name"),
                  name,
                  tone: pitch ? instrument : "drum",
                  notes: [],
                });
              let n = note(start + prev, d, p, velocity);
              if (
                el.querySelector('tie[type="stop"],tied[type="stop"]') &&
                ties.has(key)
              ) {
                n = ties.get(key);
                n.d = start + prev + d - n.q;
              } else groups.get(staff).notes.push(n);
              if (el.querySelector('tie[type="start"],tied[type="start"]'))
                ties.set(key, n);
              else ties.delete(key);
            }
          }
        }
        max = Math.max(cur, max);
      }
      if (!bars[bar]) bars.push({ q: start, num, den });
      pos = start + (max > 0 ? max : (4 * num) / den);
      bar++;
    }
    end = Math.max(end, pos);
    for (let [staff, group] of groups) {
      if (groups.size > 1) group.name += " · " + staff;
      parts.push(group);
    }
  }
  const parsed = prepare({
    title,
    composer,
    kind: "MusicXML",
    parts,
    tempos,
    bars,
    end,
  });
  parsed.doc = doc;
  return parsed;
}
export async function readScore(file) {
  if (file.size > 24 * 1024 * 1024) throw Error("文件超过 24 MB，请分段导入。");
  let data = new Uint8Array(await file.arrayBuffer()),
    title = file.name.replace(/\.[^.]*$/, "");
  if (data[0] === 77 && data[1] === 84) return midi(data, title);
  if (data[0] === 80 && data[1] === 75) {
    let size = 0;
    const entries = unzipSync(data, {
      filter: (f) => {
        if (!/\.(musicxml|xml)$/i.test(f.name)) return false;
        size += f.originalSize;
        if (size > 48 * 1024 * 1024) throw Error("解压后的乐谱过大。");
        return true;
      },
    });
    const meta = entries["META-INF/container.xml"];
    const root =
      meta && xml(meta).querySelector("rootfile")?.getAttribute("full-path");
    data =
      entries[root] ||
      entries[Object.keys(entries).find((s) => !s.startsWith("META-INF/"))];
    if (!data) throw Error("MXL 中没有找到 MusicXML 主文件。");
  }
  return musicxml(data, title);
}
