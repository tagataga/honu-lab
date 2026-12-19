import { tr } from "./i18n.js";
const limit = 25;
let connection;
function db() {
  return (connection ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("honu-lab", 1);
    req.onupgradeneeded = () => {
      for (const name of ["recent", "files", "settings"])
        req.result.createObjectStore(name);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
async function transaction(names, run, mode = "readwrite") {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(names, mode);
    tx.onabort = () => reject(tx.error);
    const result = run(...names.map((name) => tx.objectStore(name)));
    tx.oncomplete = () => resolve(result?.result);
  });
}
const sorted = (list) => list.sort((a, b) => b.opened - a.opened);
const all = ["recent", "files", "settings"];
export async function remember(file, score, source = {}) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await file.arrayBuffer(),
  );
  const id = JSON.stringify([
    source.fileId || "local",
    file.name,
    ...new Uint8Array(digest),
  ]);
  const entry = {
    id,
    name: file.name,
    title: score?.title || file.name,
    composer: score?.composer || "",
    format: file.name.split(".").pop().toUpperCase(),
    parts: score?.parts.length || 0,
    bars: score?.bars.length || 0,
    source: source.fileId ? "drive" : "local",
    fileId: source.fileId,
    opened: Date.now(),
  };
  const settings = await transaction(all, (recent, files, states) => {
    recent.put(entry, id);
    files.put(file.slice(), id);
    const list = recent.getAll();
    list.onsuccess = () => {
      for (const old of sorted(list.result).slice(limit))
        for (const store of [recent, files, states]) store.delete(old.id);
    };
    return states.get(id);
  });
  return { id, settings };
}
// Built-in examples have no file/history entry. Keep only their part edits.
const demoKey = (score) => "honu-lab.example." + score.id + ".parts";
export function restore(player, settings, tones) {
  const demo = player.score.id !== undefined;
  if (demo) {
    try {
      settings = {
        parts: JSON.parse(localStorage.getItem(demoKey(player.score))),
      };
    } catch {
      return;
    }
  }
  if (
    !Array.isArray(settings?.parts) ||
    settings.parts.length !== player.score.parts.length
  )
    return;
  player.score.parts.forEach((p, i) => {
    const { tone, customName, vol, mute, solo } = settings.parts[i] || {};
    p.customName = typeof customName === "string" ? customName : "";
    p.tone = Object.hasOwn(tones, tone) ? tone : p.original;
    if (!demo) Object.assign(p, { vol, mute, solo });
  });
  if (demo) return;
  player.rate =
    Number.isFinite(settings.rate) && settings.rate > 0 ? settings.rate : 1;
  player.loop = settings.loop;
  player.pos = player.loop?.a || 0;
}
export async function save(player, partEdit = false) {
  if (player.score.id !== undefined) {
    if (partEdit)
      localStorage.setItem(
        demoKey(player.score),
        JSON.stringify(
          player.score.parts.map(({ customName, tone }) => ({
            customName,
            tone,
          })),
        ),
      );
    return;
  }
  const id = player.score.historyId;
  if (!id) {
    if (partEdit) throw Error("No local history entry");
    return;
  }
  const state = {
    reference: player.score.reference && {
      file: player.score.reference.file,
      offset: player.score.reference.offset,
      repeats: player.score.reference.repeats,
    },
    rate: player.rate,
    loop: player.loop,
    parts: player.score.parts.map(({ customName, tone, vol, mute, solo }) => ({
      customName,
      tone,
      vol,
      mute,
      solo,
    })),
  };
  const found = await transaction(["recent", "settings"], (recent, states) => {
    const check = recent.getKey(id);
    check.onsuccess = () => {
      if (check.result) states.put(state, id);
      states.transaction.commit?.();
    };
    return check;
  });
  if (partEdit && !found) throw Error("History entry removed");
}
export async function historyList(root, open, tell) {
  const fail = () => tell("无法访问本机历史记录");
  const button = (parent, label, action) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => action().catch(fail);
    parent.append(b);
    return b;
  };
  const refresh = () => historyList(root, open, tell);
  try {
    const list = sorted(
      await transaction(["recent"], (s) => s.getAll(), "readonly"),
    );
    root.replaceChildren();
    const head = document.createElement("div");
    head.textContent = tr("最近打开") + " · " + list.length + "/" + limit;
    root.append(head);
    if (list.length)
      button(head, tr("清空历史"), async () => {
        if (confirm(tr("清空所有本机乐谱与排练记录？"))) {
          await transaction(all, (...stores) =>
            stores.forEach((s) => s.clear()),
          );
          await refresh();
        }
      });
    const hint = document.createElement("small");
    hint.textContent = tr("仅存本机，超过 25 份自动移除最早打开的文件。");
    root.append(hint);
    for (const item of list) {
      const line = document.createElement("div");
      root.append(line);
      const b = button(line, item.title, async () => {
        const blob = await transaction(
          ["files"],
          (s) => s.get(item.id),
          "readonly",
        );
        if (!blob) throw Error();
        await open(new File([blob], item.name, { type: blob.type }), item);
      });
      b.title = item.name;
      const detail = document.createElement("small");
      detail.textContent = [
        item.source === "drive" ? "Drive" : "",
        item.format,
        item.composer,
        item.parts ? tr("{n} 个声部", { n: item.parts }) : "",
        new Date(item.opened).toLocaleDateString(),
      ]
        .filter(Boolean)
        .join(" · ");
      b.append(detail);
      const del = button(line, "×", async () => {
        await transaction(all, (...stores) =>
          stores.forEach((s) => s.delete(item.id)),
        );
        await refresh();
      });
      del.setAttribute("aria-label", tr("删除") + " " + item.name);
    }
  } catch {
    root.textContent = tr("无法访问本机历史记录");
  }
}
