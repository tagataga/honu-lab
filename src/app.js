import { driveButton } from "./drive.js";
import { setupMedia } from "./media.js";
import { remember, save, restore, historyList } from "./history.js";
import { mixer } from "./mixer.js";
import { editPart } from "./part-editor.js";
import { soundName } from "./sounds.js";
import { tr, bindTranslations, setupLanguage } from "./i18n.js";
import {
  Globe,
  CircleHelp,
  Library,
  ChevronDown,
  Upload,
  Music2,
  Metronome,
  Layers,
  AudioLines,
  BookOpen,
  X,
  SlidersHorizontal,
  RotateCcw,
  Gauge,
  Repeat2,
  SkipBack,
  Play,
  Pause,
  SkipForward,
  Volume2,
  VolumeX,
  Check,
  FileUp,
  Piano,
  Guitar,
  Drum,
  Music,
  Wind,
} from "lucide";
import { example, demos, tones, readScore, locate } from "./scores.js";
import { Player } from "./audio.js";
import { readReference, referenceView } from "./reference.js";
import { showPdf } from "./pdf-view.js";
import {
  setupSheet,
  invalidateSheet,
  displaySheet,
  follow,
} from "./notation.js";
import { setupConversion, cloud } from "./conversion.js";
const icons = {
  Globe,
  CircleHelp,
  Library,
  ChevronDown,
  Upload,
  Music2,
  Metronome,
  Layers,
  AudioLines,
  BookOpen,
  X,
  SlidersHorizontal,
  RotateCcw,
  Gauge,
  Repeat2,
  SkipBack,
  Play,
  Pause,
  SkipForward,
  Volume2,
  VolumeX,
  Check,
  FileUp,
  Piano,
  Guitar,
  Drum,
  Music,
  Wind,
};
const $ = (id) => document.getElementById(id);
function ico(name, size = 18) {
  return (
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    icons[name]
      .map(
        ([tag, props]) =>
          "<" +
          tag +
          " " +
          Object.entries(props)
            .map(([key, value]) => key + '="' + value + '"')
            .join(" ") +
          "/>",
      )
      .join("") +
    "</svg>"
  );
}
document
  .querySelectorAll("[data-i]")
  .forEach((i) => (i.outerHTML = ico(i.dataset.i, i.dataset.size || 18)));
const player = new Player(),
  colors = [
    "#b49aff",
    "#56d9c5",
    "#ffb572",
    "#f68daf",
    "#76baff",
    "#c2dd79",
    "#f69579",
  ];
let score,
  view,
  rows,
  wasPlaying = false,
  lastTime = -1,
  lastPage = -1,
  barIdx = 0,
  timer,
  paperURL,
  disposePdf,
  level = 0.76;
let updateMixer;
function persist(partEdit = false) {
  save(player, partEdit).catch(() =>
    tell(
      partEdit
        ? "更改仅在本次打开时有效，未能保存到本机。"
        : "无法访问本机历史记录",
    ),
  );
}
async function record(file, data, source) {
  try {
    return await remember(file, data, source);
  } catch {
    setTimeout(() => tell("无法访问本机历史记录"), 1200);
  }
}
setupMedia(player);
player.onAudioStall = () => tell("音频已中断，请轻点播放继续。");
player.onLoopChange = persist;
function show(id, txt) {
  if ($(id).textContent !== String(txt)) $(id).textContent = txt;
}
const pressed = (el, b) => el.setAttribute("aria-pressed", !!b);
function tell(txt) {
  clearTimeout(timer);
  show("toast", tr(txt));
  $("toast").hidden = false;
  timer = setTimeout(() => ($("toast").hidden = true), 2600);
}
function range(el, v) {
  if (v !== undefined) el.value = v;
  el.style.setProperty("--fill", (el.value / (+el.max || 100)) * 100 + "%");
}
function closeMenus() {
  for (let [menu, btn] of [
    ["examples", "library"],
    ["speeds", "speed"],
    ["speeds", "tempoButton"],
  ]) {
    $(menu).hidden = true;
    $(btn).setAttribute("aria-expanded", "false");
  }
}
function pop(btn, menu) {
  const open = $(menu).hidden;
  closeMenus();
  $(btn).setAttribute("aria-expanded", open);
  $(menu).hidden = !open;
}
document.addEventListener("click", (e) => {
  if (!e.target.closest(".anchor")) closeMenus();
});
function modal(title, html) {
  closeMenus();
  $("modal").querySelector("h2").textContent = tr(title);
  $("content").innerHTML = html;
  bindTranslations($("content"))();
  if (!$("modal").open) $("modal").showModal();
}
const close = () => $("modal").close();
$("close").onclick = close;
$("modal").onclick = (e) => {
  if (e.target === $("modal")) {
    let r = e.target.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      close();
  }
};
function instrument(key) {
  if (!["violin", "viola", "cello", "pizz"].includes(key))
    return ico(
      { piano: "Piano", drum: "Drum", guitar: "Guitar", trumpet: "Music" }[
        key
      ] || "Wind",
      25,
    );
  const cello = key === "cello",
    size = key === "viola" ? 1.14 : cello ? 1.28 : 1;
  return `<svg width="36" height="36" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(${cello ? 22 : 41} 24 24)"><g transform="translate(24 ${cello ? -2 : 0}) scale(${size} 1)">
 <path d="M-2 18C-8 18-9 22-8 25C-5 24-4 30-9 30C-14 37-9 44 0 44C9 44 14 37 9 30C4 30 5 24 8 25C9 22 8 18 2 18Z" fill="currentColor" fill-opacity=".12"/>
 <path d="M-1.6 8L-2 28H2L1.6 8L2.2 5A2.2 2.2 0 1 0-2.2 5Z" fill="currentColor" stroke-width="1.2"/>
 <path d="M-4 7H4M-4 11H4M-3 33H3M-1 43L-2 37H2L1 43" />
 <path d="M-4.5 28l-1.3 5M5.8 28l-1.3 5" stroke-width="1.35"/>
 ${cello ? '<path d="M0 44v5"/>' : ""}</g></g></svg>`;
}
function load(data, record) {
  closeMenus();
  if (score?.reference && !score.reference.sheet) removePaper();
  referenceVersion++;
  invalidateSheet();
  player.load(data);
  score = data;

  score.historyId = record?.id;
  restore(player, record?.settings, tones);
  $("density").value = score.parts.length >= 8 ? "compact" : "normal";
  $("grouped").checked = score.parts.length >= 8;
  $("filter").value = "all";
  $("search").value = "";
  player.prepareSounds();
  renderScore();
  if (score.reference && !score.reference.sheet)
    showPaper(score.reference.file, true);
}
function renderScore() {
  refreshReference();
  const demo = score.id !== undefined;
  const title = demo ? tr(score.title) : score.title;
  player.metadata?.(title, demo ? tr(score.composer) : score.composer);
  show("title", title);
  $("title").title = title;
  show("source", demo ? tr("示例曲目") : score.kind);
  show(
    "author",
    demo
      ? [tr(score.composer), tr(score.kind)].join("  ·  ")
      : score.composer || tr("本地总谱"),
  );
  show("parts", tr("{n} 个声部", { n: score.parts.length }));
  show("bars", tr("{n} 小节", { n: score.bars.length }));
  show("initialBpm", Math.round(score.initialBpm));
  show("tempoRef", tr("初始 BPM") + " " + Math.round(score.initialBpm));
  syncRate();
  show("total", clock(score.duration, true));

  $("tracks").replaceChildren();
  let used = new Map();
  $("quick").replaceChildren();
  rows = score.parts.map((p, i) => {
    let row = document.createElement("div"),
      color = colors[i % colors.length];

    const base = demo
      ? tr(p.name)
      : p.autoName
        ? tr("声部 {n}", { n: i + 1 })
        : p.name;
    const count = (used.get(base) || 0) + 1;
    used.set(base, count);
    p.defaultName =
      base +
      (p.switched ? " · Ch " + (p.channel + 1) : "") +
      (count > 1 ? " " + count : "");
    p.displayName = p.customName || p.defaultName;
    row.className = "track";
    row.style.setProperty("--accent", color);
    row.innerHTML = `<div class="channel"><button class="instrument"></button><div class="strip"><button class="name"><span></span>${ico("ChevronDown", 13)}<small></small></button><div class="fader">${ico("Volume2", 15)}<input type="range"></div></div><div class="sm"><button class="solo" aria-pressed="false">S</button><button class="mute" aria-pressed="false">M</button></div></div><div class="lane seekable"><canvas></canvas></div>`;
    const [badge, label, solo, mute] = row.querySelectorAll("button"),
      input = row.querySelector("input"),
      canvas = row.querySelector("canvas");
    canvas.onpointermove = (e) => {
      if (e.pointerType === "touch") return;
      const q = view.start + (e.offsetX / view.w) * (view.end - view.start);
      const pitches = rows[i].notes
        .filter((n) => n.q <= q && n.q + n.d > q)
        .map((n) => {
          const pitch = Math.round(n.p);
          return (
            ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][
              pitch % 12
            ] +
            (Math.floor(pitch / 12) - 1)
          );
        });
      canvas.title =
        tr("第 {n} 小节", { n: locate(score.bars, q, "q") + 1 }) +
        " · " +
        (pitches.join(" / ") || tr("休止"));
    };
    badge.onclick = () => {
      let only =
        player.playing &&
        p.solo &&
        score.parts.filter((x) => x.solo).length === 1;
      score.parts.forEach((x) => (x.solo = false));
      p.solo = !only;
      p.mute = false;
      if (!p.vol) p.vol = 0.8;
      sync();
      if (!player.playing) player.play();
    };
    label.onclick = () => openPart(p);
    solo.onclick = () => {
      p.solo = !p.solo;
      if (p.solo) {
        p.mute = false;
        if (!p.vol) p.vol = 0.8;
      }
      sync();
    };
    mute.onclick = () => {
      p.mute = !p.mute;
      if (p.mute) p.solo = false;
      sync();
    };
    input.oninput = () => {
      p.vol = input.value / 100;
      sync();
    };
    const quick = document.createElement("div");
    quick.style.setProperty("--accent", color);
    quick.innerHTML =
      '<button class="quickName"><span></span><small></small></button><div class="sm"><button class="solo">S</button><button class="mute">M</button></div>';
    quick.querySelector(".quickName").onclick = label.onclick;
    quick.querySelector(".solo").onclick = () => solo.click();
    quick.querySelector(".mute").onclick = () => mute.click();
    $("quick").append(quick);
    $("tracks").append(row);
    return {
      row,
      canvas,
      ctx: canvas.getContext("2d"),
      p,
      color,
      badge,
      label,
      solo,
      mute,
      input,
      quick,
    };
  });
  $("tracks").scrollTop = 0;
  $("quick").scrollTop = 0;
  updateMixer = mixer(rows, sync, size);
  sync(false);
  size();
  if (!$("sheet").hidden) switchMode("staff");
}
function openPart(p) {
  editPart(p, modal, close, (customName, tone) => {
    const renamed = customName !== (p.customName || "");
    if (!renamed && tone === p.tone) return;
    p.customName = customName;
    p.displayName = customName || p.defaultName;
    if (tone !== p.tone) {
      player.restart(() => (p.tone = tone));
      player.prepareSounds();
    }
    sync(false);
    persist(true);
    if (renamed && (!notationScore().doc || p.xmlPartId)) {
      invalidateSheet();
      if (!$("sheet").hidden) switchMode("staff");
    }
  });
}
function labelPart({ p, badge, label, solo, mute, input, quick }) {
  const name = p.displayName;
  const sound = soundName(p.tone);
  const describe = (el, tip) => {
    el.title = name + " · " + tip;
    el.setAttribute("aria-label", el.title);
  };
  for (const button of [label, quick.querySelector(".quickName")]) {
    button.querySelector("span").textContent = sound;
    button.querySelector("small").textContent = name;
    describe(button, sound + " · " + tr("编辑声部"));
  }
  describe(badge, tr("单独试听"));
  describe(input, tr("音量"));
  for (const button of [solo, quick.querySelector(".solo")])
    describe(button, tr("独奏"));
  for (const button of [mute, quick.querySelector(".mute")])
    describe(button, tr("静音"));
}
function sync(store = true) {
  player.mix();
  rows.forEach((item) => {
    const { row, p, badge, solo, mute, input, quick } = item;
    pressed(solo, p.solo);
    pressed(mute, p.mute);
    pressed(quick.querySelector(".solo"), p.solo);
    pressed(quick.querySelector(".mute"), p.mute);
    quick.classList.toggle("off", !p.on || !p.vol);
    if (badge.dataset.tone !== p.tone || item.name !== p.displayName) {
      item.name = p.displayName;
      labelPart(item);
    }
    if (badge.dataset.tone !== p.tone) {
      badge.innerHTML = instrument(p.tone) + ico("Play", 12);
      badge.dataset.tone = p.tone;
    }
    row.classList.toggle("off", !p.on);
    row.classList.toggle("silent", !p.vol);
    range(input, Math.round(p.vol * 100));
    input.title = p.displayName + " · " + tr("音量") + " " + input.value + "%";
  });
  updateMixer();
  if (store) persist();
  render();
}
$("reset").onclick = () => {
  if (!player.playing) player.setRate(1);
  player.restart(() => {
    player.rate = 1;
    player.loop = null;
    player.reset();
  });
  player.prepareSounds();
  syncRate();
  sync(false);
  persist(true);
  tell("已重置混音、速度和循环");
};
function clock(t, total = false) {
  let sec = total ? Math.round(t) : Math.floor(t + 0.0001);
  return (
    String(Math.floor(sec / 60)).padStart(2, "0") +
    ":" +
    String(sec % 60).padStart(2, "0")
  );
}
function size() {
  const w = Math.max(
    1,
    $("tracks").clientWidth - document.querySelector(".mixHead").offsetWidth,
  );
  $("ruler").style.width = w + "px";
  document.querySelector(".headArea").style.width = w + "px";
  view = { w, count: w < 310 ? 2 : w < 580 ? 4 : w < 770 ? 6 : 8 };
  lastPage = -1;
  render();
}
function newPage(page) {
  let bars = score.bars.slice(page, page + view.count);
  view.start = bars[0].q;
  view.end = bars.at(-1).end;
  const x = (q) => (view.w * (q - view.start)) / (view.end - view.start);
  view.x = x;
  view.bars = bars;
  $("ruler").innerHTML = bars
    .map(
      (b, i) =>
        '<span style="left:' + x(b.q) + 'px">' + (page + i + 1) + "</span>",
    )
    .join("");
  const start = score.seconds(view.start);
  for (let r of rows) {
    let { p, canvas } = r,
      a = locate(p.notes, start, "until");
    let notes = [];
    for (; a < p.notes.length; a++) {
      let n = p.notes[a];
      if (n.q >= view.end - 1e-6) break;
      if (n.q + n.d > view.start) notes.push(n);
    }
    r.notes = notes;
    r.lit = "";
    r.dirty = true;
    if ($("mix").hidden) continue;
    let scale = Math.min(2, devicePixelRatio || 1);
    r.h = canvas.clientHeight;
    canvas.width = Math.round(view.w * scale);
    canvas.height = r.h * scale;
    r.ctx.scale(scale, scale);
  }
}
function paint(r, t) {
  let { ctx: c, p, notes, h, color } = r,
    { x, w, bars } = view;
  let lit = "";
  if (player.playing && p.on && p.vol && player.master) {
    for (let i = 0; i < notes.length && notes[i].t <= t; i++)
      if (t < notes[i].end) lit += i + ",";
  }
  if (!r.dirty && r.lit === lit) return;
  r.dirty = false;
  r.lit = lit;
  r.badge.classList.toggle("active", !!lit);
  r.quick.classList.toggle("active", !!lit);
  if (!h || $("mix").hidden) return;
  c.clearRect(0, 0, w, h);
  for (let bar of bars) {
    const left = x(bar.q),
      right = x(bar.end);
    c.fillStyle = "#363741";
    c.fillRect(Math.round(left), 0, 1, h);
    let beats = Math.min(
      16,
      Math.max(1, Math.round(((bar.end - bar.q) * bar.den) / 4)),
    );
    c.fillStyle = "#ffffff0d";
    for (let b = 1; b < beats; b++)
      c.fillRect(Math.round(left + ((right - left) * b) / beats), 0, 1, h);
  }
  const span = Math.max(10, p.hi - p.lo),
    mid = (p.hi + p.lo) / 2;
  let height = Math.max(5, Math.min(9, h * 0.092));
  for (let n of notes) {
    let active = !!lit && n.t <= t && n.end > t;
    let left = x(n.q),
      len = x(n.q + n.d) - left;
    let gap = Math.min(len * 0.18, 3.4);
    let y = (h - height) * 0.5 - ((n.p - mid) / span) * h * 0.67;
    if (active) {
      c.shadowBlur = 13;
      c.shadowColor = color;
    }
    c.fillStyle = active ? "#ffffff" : color;
    c.beginPath();
    c.roundRect(
      left + gap / 2,
      Math.round(y),
      Math.max(1.4, len - gap),
      height,
      Math.max(0, Math.min(3, len * 0.14)),
    );
    c.fill();
    c.shadowBlur = 0;
  }
}
function draw() {
  const t = Math.min(player.time, score.duration);
  if (wasPlaying === player.playing && t === lastTime) return;
  if (wasPlaying !== player.playing) {
    wasPlaying = player.playing;
    let tip = wasPlaying ? "暂停" : "播放";
    $("play").innerHTML = ico(wasPlaying ? "Pause" : "Play", 26);
    $("play").classList.toggle("paused", !wasPlaying);
    $("play").setAttribute("aria-label", tr(tip));
    $("play").title = tr(tip + "（空格）");
  }
  lastTime = t;
  barIdx = locate(score.bars, t + 0.000001, "t");
  const bar = score.bars[barIdx];
  show("current", clock(t, t === score.duration));
  show(
    "barNum",
    tr("第 {n} / {total} 小节", { n: barIdx + 1, total: score.bars.length }),
  );
  syncTempo(t);
  show("meter", tr("{meter} 拍", { meter: bar.num + "/" + bar.den }));
  const loop = player.loop;
  pressed($("loop"), !!loop);
  $("loopZone").hidden = !loop;
  if (loop) {
    $("loopZone").style.left = (100 * loop.a) / score.duration + "%";
    $("loopZone").style.width =
      (100 * (loop.b - loop.a)) / score.duration + "%";
  }
  range($("seek"), Math.round((10000 * t) / score.duration));
}
function paintFrame() {
  const t = Math.min(player.time, score.duration);
  const page = Math.floor(barIdx / view.count) * view.count;
  if (lastPage !== page) {
    lastPage = page;
    newPage(page);
  }
  $("needle").style.transform =
    "translateX(" + Math.min(view.w - 2, view.x(score.beats(t))) + "px)";
  rows.forEach((r) => paint(r, t));
  if (followCorrect) {
    followCorrect = follow(t, true) === false ? followCorrect - 1 : 0;
  } else follow(t);
}
let animation = null,
  frozen = false,
  followCorrect = 0;
function stopFrame() {
  if (animation !== null) cancelAnimationFrame(animation);
  animation = null;
}
function frame() {
  animation = null;
  if (document.hidden || frozen) return;
  draw();
  paintFrame();
  if (player.playing || followCorrect) animation = requestAnimationFrame(frame);
}
function render() {
  lastTime = -1;
  draw();
  if (document.hidden || frozen) stopFrame();
  else if (animation === null) animation = requestAnimationFrame(frame);
}
player.onStateChange = render;
function freeze() {
  frozen = true;
  stopFrame();
}
function thaw() {
  frozen = false;
  followCorrect = 3;
  render();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopFrame();
  else thaw();
});
window.addEventListener("pagehide", freeze);
document.addEventListener("freeze", freeze);
window.addEventListener("pageshow", thaw);
document.addEventListener("resume", thaw);
window.addEventListener("online", () => player.prepareSounds());
$("mix").addEventListener("click", (e) => {
  let el = e.target.closest(".seekable");
  if (el) {
    let frac = (e.clientX - el.getBoundingClientRect().left) / view.w;
    let q = view.start + (view.end - view.start) * frac;
    if (el.id === "ruler") q = score.bars[locate(score.bars, q, "q")].q;
    player.seek(score.seconds(q));
  }
});
function toggle() {
  if (player.playing) player.pause();
  else player.play();
}
function step(i) {
  const k = Math.min(
    score.bars.length - 1,
    Math.max(0, locate(score.bars, player.time + 1e-6, "t") + i),
  );
  player.seek(score.bars[k].t);
}
$("play").onclick = toggle;
$("back").onclick = () => step(-1);
$("next").onclick = () => step(1);
$("seek").oninput = (e) =>
  player.seek((score.duration * e.target.value) / 10000);
$("met").onclick = () => {
  player.met = !player.met;
  pressed($("met"), player.met);
  player.mix();
  render();
  tell("节拍器已" + (player.met ? "开启" : "关闭"));
};
function volume(v) {
  player.master = v;
  player.mix();
  range($("volume"), Math.round(v * 100));
  show("percent", Math.round(v * 100) + "%");
  $("speaker").innerHTML = ico(v ? "Volume2" : "VolumeX", 20);
  render();
}
$("volume").oninput = (e) => volume(e.target.value / 100);
$("speaker").onclick = () => {
  if (player.master) level = player.master;
  volume(player.master ? 0 : level);
};
const bpm = $("bpm");
let editingBpm = false;
function baseBpm(t) {
  return score.tempos[locate(score.tempos, t, "t")].bpm;
}
function syncTempo(t) {
  const base = baseBpm(t);
  const current = Math.round(base * player.rate);
  show("tempo", current + " BPM");
  $("tempoRef").toggleAttribute(
    "hidden",
    player.rate === 1 && base === score.initialBpm,
  );
  if (!editingBpm && bpm.valueAsNumber !== current) bpm.value = current;
  $("bpmDown").toggleAttribute("disabled", current <= +bpm.min);
  $("bpmUp").toggleAttribute("disabled", current >= +bpm.max);
}
function rateLabel(rate) {
  return (rate === 1 ? "1.0" : +rate.toFixed(3)) + "×";
}
function syncRate() {
  editingBpm = false;
  show("rate", rateLabel(player.rate));
  for (const btn of $("presets").children) {
    const selected = +btn.dataset.rate === player.rate;
    btn.classList.toggle("selected", selected);
    pressed(btn, selected);
  }
  syncTempo(player.time);
}
function setRate(rate) {
  player.setRate(rate);
  persist();
  syncRate();
  render();
}
for (const rate of [0.5, 0.65, 0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.5, 2]) {
  const btn = document.createElement("button");
  btn.dataset.rate = rate;
  btn.textContent = rateLabel(rate);
  btn.onclick = () => {
    setRate(rate);
    closeMenus();
  };
  $("presets").append(btn);
}
for (const id of ["speed", "tempoButton"]) {
  $(id).onclick = () => {
    const panel = $("speeds");
    if (panel.parentElement !== $(id).parentElement) {
      closeMenus();
      $(id).after(panel);
    }
    pop(id, "speeds");
    if (!panel.hidden) panel.scrollIntoView({ block: "nearest" });
  };
}
$("originalSpeed").onclick = () => setRate(1);
function stepBpm(delta) {
  const base = baseBpm(player.time);
  const target = Math.round(base * player.rate) + delta;
  setRate(Math.min(+bpm.max, Math.max(+bpm.min, target)) / base);
}
$("bpmDown").onclick = () => stepBpm(-1);
$("bpmUp").onclick = () => stepBpm(1);
bpm.oninput = () => (editingBpm = true);
bpm.onblur = () => {
  if (!editingBpm) return;
  if (bpm.validity.valid) setRate(bpm.valueAsNumber / baseBpm(player.time));
  else {
    tell("请输入 20 至 300 之间的整数。");
    syncRate();
  }
};
bpm.onkeydown = (e) => {
  if (e.key === "Enter") bpm.blur();
  if (e.key === "Escape") {
    syncRate();
    bpm.blur();
  }
};
$("loop").onclick = () => {
  let l = player.loop,
    n = score.bars.length;
  modal(
    "小节循环",
    "<p>" +
      tr("选择需要反复练习的范围，共 {n} 小节。", { n }) +
      '</p><div class="fields"><label>起始小节<input type="number" min="1" max="' +
      n +
      '" id="from" value="' +
      (l?.from ?? barIdx + 1) +
      '"></label><label>结束小节<input type="number" min="1" max="' +
      n +
      '" id="to" value="' +
      (l?.to ?? Math.min(barIdx + 4, n)) +
      '"></label></div><small id="warning">跳转到所选范围外会自动退出循环。</small><button class="primary" id="apply">开始循环</button>' +
      (l ? '<button class="cancel" id="cancel">关闭循环</button>' : ""),
  );
  $("apply").onclick = () => {
    let from = +$("from").value,
      to = +$("to").value;
    if (!(
      Number.isInteger(from) &&
      Number.isInteger(to) &&
      from >= 1 &&
      to >= from &&
      to <= n
    )) {
      show("warning", tr("请按先后顺序填写 1 至 {n} 之间的整数。", { n }));
      return;
    }
    const a = score.bars[from - 1].t,
      b = score.bars[to]?.t ?? score.duration;
    if (b - a < 0.05) {
      show("warning", tr("所选范围太短，请增加小节。"));
      return;
    }
    player.loop = { from, to, a, b };
    player.seek(a);
    persist();
    if (!player.playing) player.play();
    close();
  };
  if (l)
    $("cancel").onclick = () => {
      const t = player.time;
      player.loop = null;
      player.seek(t);
      persist();
      render();
      close();
    };
};
$("library").onclick = () => {
  $("examples").innerHTML = demos
    .map((fields) => fields.map((text) => tr(text)))
    .map(
      ([title, author, kind], i) =>
        '<button class="' +
        (score.id === i ? "selected" : "") +
        '"><div>' +
        title +
        "<small>" +
        author +
        " · " +
        kind +
        "</small></div>" +
        (score.id === i ? ico("Check", 17) : "") +
        "</button>",
    )
    .join("");
  Array.from($("examples").children).forEach(
    (btn, i) => (btn.onclick = () => load(example(i))),
  );
  const recent = document.createElement("section");
  recent.className = "recent";
  $("examples").append(recent);
  historyList(recent, openFile, tell);
  pop("library", "examples");
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMenus();
  if (e.target.matches("select,input[type=search],#bpm")) return;
  if (e.code === "Space" && e.target.closest("#speeds")) return;
  if ($("modal").open || e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) toggle();
  }
  if (e.target.matches("input")) return;
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    step(e.key === "ArrowLeft" ? -1 : 1);
  }
  if (e.key === "Home") {
    e.preventDefault();
    player.seek(0);
  }
});
let referenceVersion = 0;
const notationScore = () => score.reference?.view || score;
const referenceError = () =>
  tell("无法关联乐谱，请选择 MusicXML、MXL、PDF 或图片。");
function refreshReference() {
  $("midiScore").hidden = score.kind !== "MIDI";
  if (score.kind !== "MIDI") return;
  const ref = score.reference;
  $("detach").hidden = !ref;
  $("alignment").hidden = !ref?.sheet;
  $("repeatOption").hidden = true;
  const hint = tr(
    "关联的乐谱仅保存在本机。正偏移跳过 MIDI 开头的小节，负偏移跳过谱面开头的小节。",
  );
  $("attach").title = $("alignment").title = hint;
  const name = ref?.file.name || "MusicXML · MXL · PDF · PNG · JPG · WebP";
  show("referenceName", name);
  $("referenceName").title = name;
  if (ref?.sheet) {
    ref.view ??= referenceView(score, ref);
    $("repeatOption").hidden = !ref.view.order;
    $("followRepeats").checked = ref.repeats;
    $("offset").min =
      1 - (ref.repeats ? ref.view.order : ref.sheet.bars).length;
    ref.offset = Math.max(ref.offset, Number($("offset").min));
    $("offset").max = score.bars.length - 1;
    $("offset").value = ref.offset;
  }
}
function alignLabel() {
  const ref = score.reference,
    offset = ref.offset;
  show(
    "sheetType",
    tr(
      offset < 0
        ? "MIDI 第 1 小节对应谱面第 {n} 小节"
        : "谱面第 1 小节对应 MIDI 第 {n} 小节",
      {
        n:
          1 +
          (offset < 0 && ref.repeats
            ? ref.view.order[-offset]
            : Math.abs(offset)),
      },
    ),
  );
}
$("followRepeats").onchange = () => {
  score.reference.repeats = $("followRepeats").checked;
  refreshReference();
  syncAlignment();
};
$("offset").onchange = () => {
  const input = $("offset");
  if (!input.validity.valid || !Number.isInteger(input.valueAsNumber)) {
    input.value = score.reference.offset;
    return;
  }
  score.reference.offset = input.valueAsNumber;
  syncAlignment();
};
function syncAlignment() {
  if ($("sheet").hidden) switchMode("staff");
  else {
    alignLabel();
    follow(player.time, true);
  }
  persist();
}
$("offset").onkeydown = (e) => {
  if (e.key === "Enter") e.target.blur();
};
$("attach").onclick = () => $("referenceFile").click();
$("referenceFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || score.kind !== "MIDI") return;
  const version = ++referenceVersion;
  try {
    const ref = await readReference(file);
    if (version !== referenceVersion) return;
    const previous = score.reference;
    removePaper();
    invalidateSheet();
    score.reference = ref;
    refreshReference();
    if (ref.sheet) {
      const rendered = await switchMode("staff");
      if (version !== referenceVersion) return;
      if (rendered === false) {
        score.reference = previous;
        refreshReference();
        invalidateSheet();
        if (previous?.sheet) switchMode("staff");
        else if (previous) showPaper(previous.file, true);
        else switchMode("roll");
        tell("这份谱面无法排版。请切换到音符图，或重新导出 MusicXML。");
      }
    } else showPaper(file, true);
    persist();
  } catch {
    if (version === referenceVersion) referenceError();
  }
};
$("detach").onclick = () => {
  referenceVersion++;
  if (!score.reference.sheet) removePaper();
  delete score.reference;
  invalidateSheet();
  refreshReference();
  switchMode("roll");
  persist();
};
function switchMode(mode) {
  if (mode === "staff" && score.reference && !score.reference.sheet)
    mode = "paper";
  const staff = mode === "staff",
    paper = mode === "paper";
  document.body.classList.toggle("reading", paper);
  document.body.classList.toggle("scoring", staff);
  $("sheet").hidden = !staff;
  $("mix").hidden = staff || paper;
  $("paperView").hidden = !paper;
  pressed(
    $("staffBtn"),
    staff || (paper && !!score.reference && !score.reference.sheet),
  );
  pressed($("rollBtn"), !staff && !paper);
  show("fold", tr(paper ? "混音台" : "查看原谱"));
  $(staff ? "sheet" : "paper").append($("quick"));
  let layout;
  if (staff) {
    show(
      "sheetType",
      tr(score.kind === "MIDI" ? "MIDI 近似记谱" : "点击音符跳转"),
    );
    if (score.reference?.sheet) alignLabel();
    layout = displaySheet(notationScore(), player.time);
  }
  size();
  return layout;
}
$("staffBtn").onclick = () => switchMode("staff");
$("rollBtn").onclick = () => switchMode("roll");
setupSheet(
  notationScore,
  () => player.time,
  (t) => player.seek(t),
);
const converter = setupConversion({
  modal,
  close,
  tell,
  receive: openFile,
  importResult: async (file) => {
    const parsed = await readScore(file);
    load(parsed, await record(file, parsed));
    switchMode("staff");
    return parsed;
  },
});
const guide =
  "<p><strong>纸谱与五线谱</strong></p><p><span>导入 PDF 或图片后，点「识谱转换」调用 Audiveris。</span> " +
  (cloud
    ? "<span>云端识谱需要访问码。也可改用本机识谱，文件留在电脑上。</span> "
    : "") +
  '转换后可以下载 MXL、核对原谱，或切换音符图与五线谱。手写谱、简谱及复杂排版需人工校对。</p><small>可用 <a href="https://audiveris.github.io/audiveris/" target="_blank" rel="noopener noreferrer">Audiveris ↗</a> 桌面版校正后再导入。MIDI 五线谱按十六分音符近似记谱。</small>';
const choose = () => $("file").click();
$("import").onclick = () => {
  modal(
    "导入总谱",
    '<button class="dropzone" id="pick">' +
      ico("FileUp", 31) +
      "<strong>选择文件，或拖放到这里</strong><span>MusicXML · XML · MXL · MID · MIDI</span><small>PDF · PNG · JPG · WebP</small></button><p><strong>从纸谱开始</strong></p><p>选择 PDF 或图片，预览后点击「识谱转换」。Audiveris 会将印刷五线谱转为可播放、可下载的乐谱。</p><small>" +
      (cloud
        ? "预览和数字乐谱播放均在本机完成。仅在确认云端识谱后上传，需访问码。"
        : "文件保留在这台电脑上。也可仅将图片或 PDF 用作对照谱。") +
      "</small>",
  );
  $("pick").onclick = choose;
  driveButton($("content"), openFile, close, tell);
  const recent = document.createElement("section");
  recent.className = "recent";
  $("content").append(recent);
  historyList(recent, openFile, tell);
};
$("help").onclick = () => {
  modal(
    "使用帮助",
    "<p><strong>试听和混音</strong></p><p>点乐器图标可单独试听。点声部名可分别修改名称和播放音色，保存到本机。S 可独奏一个或多个声部，M 可静音。重置混音会恢复原音色，保留自定义名称。</p><p><strong>定位与排练</strong></p><p>点击音符区跳转，点击标尺回到该小节开头。用空格播放或暂停，方向键切换小节，Home 回到开头。循环按钮可设置起止小节。</p><p><strong>导入范围</strong></p><p>按谱面顺序演奏 MusicXML（partwise），按乐器和谱表拆分，反复记号、装饰音等可能省略。MIDI 0/1 按音轨和通道等拆分。音色采用近似匹配，可手动调整。</p>" +
      guide +
      "<p>若 MIDI 已演奏反复段，可以打开「按反复记号跟谱」。这只影响谱面定位。</p>" +
      "<p><strong>关联乐谱</strong></p><p>打开 MIDI 后，可关联 MusicXML 或 MXL 并按小节跟随播放。PDF 和图片需手动翻页。</p><small>关联的乐谱仅保存在本机。正偏移跳过 MIDI 开头的小节，负偏移跳过谱面开头的小节。</small>" +
      (__SITE__
        ? "<p>在浏览器菜单中选择安装应用，或在 Safari 的分享菜单中选择添加到主屏幕。联网打开过的乐谱音色可离线使用。</p>"
        : "") +
      "<p><small>采样来自 GeneralUser GS · S. Christian Collins</small></p>",
  );
};
function removePaper() {
  disposePdf?.();
  disposePdf = null;
  converter.setFile(null);
  if (document.body.classList.contains("reading")) switchMode("roll");
  $("paperView").replaceChildren();
  $("paper").hidden = true;
  if (paperURL) URL.revokeObjectURL(paperURL);
  paperURL = null;
}
$("closePaper").onclick = () => {
  if (score.reference && !score.reference.sheet) $("detach").click();
  else removePaper();
};
$("fold").onclick = () => switchMode($("paperView").hidden ? "paper" : "roll");
function showPaper(file, linked = false) {
  const pdf = /\.pdf$/i.test(file.name);
  removePaper();
  if (pdf) disposePdf = showPdf(file);
  else {
    const node = document.createElement("img");
    node.onclick = () => node.classList.toggle("zoom");
    node.title = tr("对照谱");
    node.onerror = () => {
      if (!node.isConnected) return;
      $("closePaper").click();
      tell("无法显示这张图片。");
    };
    paperURL = URL.createObjectURL(file);
    node.src = paperURL;
    $("paperView").append(node);
  }
  $("paper").hidden = false;
  converter.setFile(linked ? null : file);
  $("convert").hidden = linked;
  switchMode("paper");
  show(
    "paperName",
    tr(linked ? "仅对照，需手动翻页" : "对照谱") + " · " + file.name,
  );
}
async function openFile(file, source) {
  if (!file) return;
  closeMenus();
  close();
  try {
    if (/\.(pdf|png|jpg|jpeg|webp)$/i.test(file.name)) {
      const pdf = /\.pdf$/i.test(file.name);
      if (pdf && (await file.slice(0, 5).text()) !== "%PDF-")
        throw Error("无法识别该 PDF 文件。");
      if (score.reference && !score.reference.sheet) {
        removePaper();
        delete score.reference;
        refreshReference();
      }
      showPaper(file);
      void record(file, null, source);
      tell("已显示原谱。点击「识谱转换」生成可播放的声部。");
      return;
    }
    const result = await readScore(file);
    const entry = await record(file, result, source);
    const saved = entry?.settings?.reference;
    if (result.kind === "MIDI" && saved) {
      try {
        result.reference = await readReference(
          saved.file,
          saved.offset,
          saved.repeats,
        );
      } catch {
        load(result, entry);
        referenceError();
        return;
      }
    }
    load(result, entry);
    tell(tr("已导入 {n} 个声部", { n: score.parts.length }));
  } catch (err) {
    modal(
      "未能导入",
      '<p id="error"></p><button id="retry" class="primary">重新选择文件</button>',
    );
    show(
      "error",
      /[\u4e00-\u9fa5]/.test(err.message)
        ? tr(err.message)
        : tr("请检查文件是否完整，并使用支持的乐谱格式。"),
    );
    $("retry").onclick = choose;
  }
}
$("file").onchange = (e) => {
  openFile(e.target.files[0]);
  e.target.value = "";
};
window.ondragover = (e) => {
  e.preventDefault();
  if (!$("modal").open) $("drop").hidden = false;
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) $("drop").hidden = true;
};
window.ondrop = (e) => {
  e.preventDefault();
  $("drop").hidden = true;
  openFile(e.dataTransfer.files[0]);
};
setupLanguage(() => {
  closeMenus();
  $("toast").hidden = true;
  const scroll = $("tracks").scrollTop;
  wasPlaying = null;
  invalidateSheet();
  renderScore();
  $("tracks").scrollTop = scroll;
  converter.refreshLabels();
});
load(example(0));
// The footer stays in normal flow even when the player sticks to the viewport.
// Measure only the space outside the active scroller, including wrapped tools.
const footer = document.querySelector("main > footer");
function fitPlayer() {
  const view = !$("mix").hidden
    ? $("tracks")
    : !$("sheet").hidden
      ? $("sheetScroll")
      : $("paperView");
  const reserved = footer.offsetTop - view.offsetHeight;
  footer.parentElement.style.setProperty("--reserved", reserved + "px");
}
const controlsObserver = new ResizeObserver(fitPlayer);
for (const item of document.querySelectorAll(
  "header, .hero, .paperbar, #pdfTools, #quick, #midiScore, .scoreTools, .mixTools, .heading, #player",
))
  controlsObserver.observe(item, { box: "border-box" });
window.addEventListener("resize", fitPlayer);
new ResizeObserver(size).observe($("mix"));

if (__SITE__ && "serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./sw.js")
    .catch(() => tell("离线缓存不可用"));
