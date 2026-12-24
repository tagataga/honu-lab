import { tr } from "./i18n.js";
const el = (id) => document.getElementById(id);
let library;
function script(source) {
  return URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
}
async function loadLibrary() {
  const assets =
    __PDF_EMBED__ ||
    (await import(new URL(__PDF_PATH__, document.baseURI).href)).default;
  const url = script(assets.api);
  try {
    const api = await import(url);
    api.GlobalWorkerOptions.workerSrc = script(assets.worker);
    class BinaryDataFactory {
      async fetch({ kind, filename }) {
        const encoded = assets.decoders[filename];
        if (kind !== "wasmUrl" || typeof encoded !== "string")
          throw Error("Unavailable PDF resource");
        return Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      }
    }
    return (data) =>
      api.getDocument({ data, BinaryDataFactory, useWorkerFetch: false });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Keep just the visible spread in memory. An old render must never replace
// a later page, or write into the next score after it has been unlinked.
export function showPdf(file) {
  const view = el("paperView"),
    tools = el("pdfTools");
  const sheets = document.createElement("div");
  sheets.id = "pdfSheets";
  sheets.textContent = tr("正在打开 PDF…");
  view.replaceChildren(sheets);
  let loading,
    pageCount = 0,
    first = 1,
    count = 1,
    revision = 0,
    parked = document.hidden,
    needsDraw = true;
  const active = new Set();
  function cancel() {
    revision++;
    for (const task of active) task.cancel();
    active.clear();
  }
  function release() {
    for (const c of sheets.querySelectorAll("canvas")) c.width = c.height = 0;
    sheets.replaceChildren();
  }
  function error() {
    release();
    sheets.textContent = tr("无法识别该 PDF 文件。");
  }
  async function draw() {
    cancel();
    needsDraw = true;
    if (parked) return;
    const turn = revision;
    try {
      if (!loading) {
        const [open, bytes] = await Promise.all([
          (library ??= loadLibrary().catch((e) => {
            library = null;
            throw e;
          })),
          file.arrayBuffer(),
        ]);
        if (turn !== revision) return;
        loading = open(new Uint8Array(bytes));
      }
      const doc = await loading.promise;
      if (turn !== revision) return;
      if (!pageCount) {
        pageCount = doc.numPages;
        count =
          pageCount > 1 && (view.clientWidth || innerWidth) >= 680 ? 2 : 1;
        tools.hidden = false;
      }
      const last = Math.min(first + count - 1, pageCount);
      el("pdfPages").textContent =
        (last === first ? first : first + "–" + last) + " / " + pageCount;
      el("pdfPrev").disabled = first === 1;
      el("pdfNext").disabled = last === pageCount;
      el("pdfSingle").setAttribute("aria-pressed", count === 1);
      el("pdfSpread").setAttribute("aria-pressed", count === 2);
      el("pdfSpread").disabled = pageCount === 1;
      const pages = [];
      for (let number = first; number <= last; number++) {
        const page = await doc.getPage(number);
        if (turn !== revision) return;
        const { width, height } = page.getViewport({ scale: 1 });
        // Bound canvas allocation on tablets, including unusually tall scans.
        const scale = Math.min(
          4096 / Math.max(width, height),
          Math.sqrt(4500000 / (width * height)),
          Math.max(1350, Math.min(2600, (view.clientWidth * 2) / count)) /
            width,
        );
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.width = count === 2 ? "calc(50% - 3px)" : "100%";
        canvas.dataset.page = number;
        canvas.setAttribute("aria-label", number + " / " + doc.numPages);
        const task = page.render({ canvas, viewport });
        active.add(task);
        try {
          await task.promise;
        } finally {
          active.delete(task);
          page.cleanup();
        }
        if (turn !== revision) return;
        pages.push(canvas);
      }
      release();
      sheets.append(...pages);
      view.scrollTop = view.scrollLeft = 0;
      needsDraw = false;
    } catch (e) {
      if (turn === revision) error();
    }
  }
  function layout(n) {
    count = n;
    first -= (first - 1) % n;
    sheets.classList.remove("zoom");
    draw();
  }
  sheets.onclick = () => sheets.classList.toggle("zoom");
  el("pdfPrev").onclick = () => {
    first = Math.max(1, first - count);
    draw();
  };
  el("pdfNext").onclick = () => {
    if (first + count <= pageCount) {
      first += count;
      draw();
    }
  };
  el("pdfSingle").onclick = () => layout(1);
  el("pdfSpread").onclick = () => layout(2);
  // Keep the visible canvases, page number and zoom. Reopen the decoder only
  // for a new page or an interrupted render, never just to show cached pixels.
  function park() {
    parked = true;
    cancel();
    loading?.destroy().catch(() => {});
    loading = null;
  }
  function restore() {
    if (document.hidden) return park();
    if (!parked) return;
    parked = false;
    if (needsDraw) draw();
  }
  document.addEventListener("visibilitychange", restore);
  window.addEventListener("pagehide", park);
  document.addEventListener("freeze", park);
  window.addEventListener("pageshow", restore);
  document.addEventListener("resume", restore);
  draw();
  return () => {
    document.removeEventListener("visibilitychange", restore);
    window.removeEventListener("pagehide", park);
    document.removeEventListener("freeze", park);
    window.removeEventListener("pageshow", restore);
    document.removeEventListener("resume", restore);
    park();
    release();
    tools.hidden = true;
    for (const id of ["pdfPrev", "pdfNext", "pdfSingle", "pdfSpread"])
      el(id).onclick = null;
  };
}
