import { tr } from "./i18n.js";
import { family, families } from "./instruments.js";
import { soundSearch } from "./sounds.js";
const $ = (id) => document.getElementById(id);
export function mixer(rows, sync, resize) {
  const tracks = $("tracks"),
    groups = [],
    grouped = $("grouped"),
    density = $("density"),
    filter = $("filter"),
    search = $("search");
  for (const name of Object.keys(families)) {
    const members = rows.filter((r) => family(r.p) === name);
    if (!members.length) continue;
    const head = document.createElement("div");
    const box = document.createElement("div");
    box.className = "ensemble";
    head.className = "sectionBar";
    head.innerHTML =
      '<button class="foldGroup" aria-expanded="true"></button><input type="range"><div class="sm"><button>S</button><button class="mute">M</button></div>';
    const [fold, solo, mute] = head.querySelectorAll("button"),
      volume = head.querySelector("input");
    fold.textContent = tr(name) + " · " + members.length;
    fold.onclick = () => {
      fold.setAttribute(
        "aria-expanded",
        fold.getAttribute("aria-expanded") !== "true",
      );
      update();
    };
    for (const [button, key, label] of [
      [solo, "solo", "独奏"],
      [mute, "mute", "静音"],
    ]) {
      button.setAttribute("aria-label", tr(name) + " · " + tr(label));
      button.onclick = () => {
        const enable = !members.every((r) => r.p[key]);
        for (const { p } of members) {
          p[key] = enable;
          if (enable) {
            p[key === "solo" ? "mute" : "solo"] = false;
            if (key === "solo" && !p.vol) p.vol = 0.8;
          }
        }
        sync();
      };
    }
    volume.setAttribute("aria-label", tr(name) + " · " + tr("音量"));
    volume.oninput = () => {
      members.forEach((r) => (r.p.vol = volume.value / 100));
      sync();
    };
    groups.push({ box, members, head, volume, fold, solo, mute });
  }
  function arrange() {
    tracks.replaceChildren();
    if (grouped.checked)
      for (const { box, head, members } of groups) {
        box.replaceChildren(head, ...members.map((r) => r.row));
        tracks.append(box);
      }
    else tracks.append(...rows.map((r) => r.row));
    update(true);
  }
  function update(force = false) {
    $("mix").dataset.density = density.value;
    let changed = false,
      count = 0;
    const query = search.value.trim().toLowerCase();
    for (const { box, members, head, fold, solo, mute, volume } of groups) {
      let matches = 0;
      for (const { row, p } of members) {
        const match =
          (filter.value === "all" ||
            (filter.value === "on" ? p.on && p.vol : p.solo)) &&
          [p.displayName, p.defaultName, soundSearch(p.tone), tr(family(p))]
            .join(" ")
            .toLowerCase()
            .includes(query);
        if (match) matches++;
        const hidden =
          !match ||
          (grouped.checked &&
            !query &&
            fold.getAttribute("aria-expanded") === "false");
        changed ||= row.hidden !== hidden;
        row.hidden = hidden;
      }
      count += matches;
      box.hidden = !matches;
      box.classList.toggle("large", matches > 4);
      for (const [button, key] of [
        [solo, "solo"],
        [mute, "mute"],
      ])
        button.setAttribute(
          "aria-pressed",
          members.every((r) => r.p[key])
            ? "true"
            : members.some((r) => r.p[key])
              ? "mixed"
              : "false",
        );
      volume.value = Math.round(
        (members.reduce((sum, r) => sum + r.p.vol, 0) * 100) / members.length,
      );
      volume.style.setProperty("--fill", volume.value + "%");
    }
    $("empty").hidden = count > 0;
    if (force || changed) resize();
  }
  grouped.onchange = arrange;
  density.onchange = filter.onchange = search.oninput = () => update(true);
  arrange();
  return update;
}
