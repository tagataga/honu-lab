import { tr, stageText } from "./i18n.js";
const $ = (id) => document.getElementById(id);
const home = "http://127.0.0.1:17643";
export const cloud = location.origin === "https://honu-lab.pages.dev";
let sessionKey = "";
const modeLabel = cloud
  ? "Audiveris · Oracle 云端处理"
  : "Audiveris · 本机处理";
const local =
  location.hostname === "127.0.0.1" && location.protocol === "http:";
async function asInput(file) {
  if (!/\.webp$/i.test(file.name)) return file;
  const bitmap = await createImageBitmap(file);
  if (bitmap.width * bitmap.height > 40000000)
    throw Error("图片像素过多，请先缩小。");
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const c = canvas.getContext("2d");
  c.fillStyle = "white";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
export function setupConversion({ modal, close, tell, importResult, receive }) {
  let file = null,
    controller,
    results = [],
    urls = [],
    pendingWin,
    waiting;
  function stop() {
    controller?.abort();
    controller = null;
  }
  function reset() {
    stop();
    for (let u of urls) URL.revokeObjectURL(u);
    urls = [];
    results = [];
    pendingWin = null;
    clearTimeout(waiting);
    $("convert").textContent = tr("识谱转换");
  }
  function setFile(next) {
    reset();
    file = next;
  }
  $("modal").addEventListener("close", () => {
    if (!$("modal").open) stop();
  });
  window.addEventListener("message", (event) => {
    if (
      event.source === pendingWin &&
      pendingWin &&
      event.origin === home &&
      event.data === "partlab-ready" &&
      file
    ) {
      pendingWin.postMessage({ type: "partlab-score", file }, home);
      pendingWin = null;
      clearTimeout(waiting);
      close();
    }
  });
  if (local && location.hash === "#import" && window.opener) {
    const source = window.opener;
    const got = (event) => {
      if (
        event.source !== source ||
        event.data?.type !== "partlab-score" ||
        !(event.data.file instanceof File)
      )
        return;
      if (!/\.(pdf|png|jpe?g|webp)$/i.test(event.data.file.name)) return;
      window.removeEventListener("message", got);
      window.opener = null;
      receive(event.data.file).then(() => {
        if (file) open();
      });
    };
    window.addEventListener("message", got);
    source.postMessage("partlab-ready", "*");
    history.replaceState(null, "", "/");
  }
  function open(useDesktop = false) {
    if (!file) return;
    if (results.length) {
      summary();
      return;
    }
    if (!local && (!cloud || useDesktop === true)) {
      modal(
        "本机识谱 · Audiveris",
        '<p>请先在这台电脑上运行 <strong>Start-Honu-Lab.cmd</strong>，保持启动窗口开启。然后将当前乐谱交给本机版，继续识别和演奏。</p><p><small>原谱只传到本机 127.0.0.1。若浏览器阻止打开，请在本机版重新选择文件。也可用 <a href="https://audiveris.github.io/audiveris/" target="_blank" rel="noopener noreferrer">Audiveris 桌面版 ↗</a> 导出 MXL 后直接导入。</small></p><button id="handoff" class="primary">在本机版继续</button><small id="handoffStatus"></small>',
      );
      $("handoff").onclick = () => {
        clearTimeout(waiting);
        pendingWin = window.open(home + "/#import", "_blank");
        $("handoffStatus").textContent = tr("等待本机版响应…");
        waiting = setTimeout(() => {
          pendingWin = null;
          if ($("handoffStatus"))
            $("handoffStatus").textContent = tr(
              "未连接。请确认启动窗口已运行，并允许浏览器打开本机页面。",
            );
        }, 8000);
      };
      return;
    }
    const pdf = /\.pdf$/i.test(file.name);
    modal(
      "识谱转换",
      '<div class="omrFile"><strong id="omrName"></strong><small>' +
        modeLabel +
        "</small></div>" +
        (pdf
          ? '<label class="omrPages">PDF 页码<input id="pages" placeholder="全部页面，如 2 或 2-5" maxlength="9" autocomplete="off"></label>'
          : "") +
        (cloud
          ? '<label class="omrPages keyRow">访问码<input id="omrKey" type="password" autocomplete="off" maxlength="64" placeholder="请输入云端识谱访问码"></label><p>点击上传后，整份文件将经 Cloudflare 发送到 Oracle 识别。选页只限定处理范围。任务结束后服务会清理临时文件。</p>'
          : "<p>适用于印刷五线谱。请尽量使用清晰、端正的页面，长谱建议分段识别。</p>") +
        '<small>每份文件最多 32 MB。转换完成后会自动载入声部，并提供 MusicXML 下载。</small><p id="omrError" role="alert"></p><button id="startOmr" class="primary">' +
        (cloud ? "上传并识谱" : "开始识谱") +
        "</button>" +
        (cloud
          ? '<button class="cancel" id="useDesktop">改用本机识谱</button>'
          : ""),
    );
    $("omrName").textContent = file.name;
    if (cloud) {
      $("omrKey").value = sessionKey;
      $("useDesktop").onclick = () => open(true);
    }
    $("startOmr").onclick = () => {
      if (cloud) {
        sessionKey = $("omrKey").value.trim();
        if (!/^[A-Za-z0-9_-]{24,64}$/.test(sessionKey)) {
          $("omrError").textContent =
            tr("请输入有效的访问码，或改用本机识谱。");
          return;
        }
      }
      const pages = ($("pages")?.value || "")
        .replace(/\s/g, "")
        .replace(/[—–]/g, "-");
      if (
        pages &&
        (!/^[1-9]\d{0,3}(-[1-9]\d{0,3})?$/.test(pages) ||
          Number(pages.split("-")[1]) < Number(pages.split("-")[0]))
      ) {
        $("omrError").textContent = tr(
          "请填写正整数页码，或连续范围，例如 1-3。",
        );
        return;
      }
      run(pages);
    };
  }
  async function run(pages) {
    stop();
    const task = (controller = new AbortController());
    modal(
      "正在识别五线谱",
      '<div class="omrFile"><strong id="omrName"></strong><small>' +
        modeLabel +
        '</small></div><div class="working"><div></div></div><p id="stage" role="status">正在准备乐谱…</p><small>复杂谱面可能需要几分钟。关闭窗口会停止接收结果。</small><button class="cancel" id="cancelOmr">取消转换</button>',
    );
    $("omrName").textContent = file.name;
    $("cancelOmr").onclick = () => {
      stop();
      close();
      tell("已取消识谱");
    };
    try {
      const headers = { "X-PartLab": "omr" };
      if (cloud) {
        headers.Authorization = "Bearer " + sessionKey;
        $("stage").textContent = tr("正在验证访问码…");
        const checked = await fetch("/api/check", {
          method: "POST",
          headers,
          signal: task.signal,
          redirect: "error",
        });
        const state = await checked.json();
        if (!checked.ok || !state.ready) {
          if (checked.status === 401) sessionKey = "";
          throw Error(state.error || "云端服务暂时不可用。");
        }
        $("stage").textContent = tr("正在上传乐谱，等待识别…");
      }
      const body = await asInput(file);
      if (!body || body.size > 32 * 1024 * 1024)
        throw Error("请使用不超过 32 MB 的乐谱，或将 PDF 拆分后重试。");
      const r = await fetch("/api/convert?pages=" + encodeURIComponent(pages), {
        method: "POST",
        headers,
        redirect: "error",
        body,
        signal: task.signal,
      });
      if (!r.ok) throw Error((await r.json()).error);
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "",
        done = false,
        parts = [],
        partial = false;
      while (true) {
        let item = await reader.read();
        if (item.done) break;
        if (controller !== task) return;
        let lines = (buffer + item.value).split("\n");
        buffer = lines.pop();
        for (let line of lines) {
          let x = JSON.parse(line);
          if (x.error) throw Error(x.error);
          if (x.stage) $("stage").textContent = stageText(x.stage);
          if (x.data) {
            const bin = atob(x.data),
              u8 = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            const name =
              file.name.replace(/\.[^.]+$/, "") +
              (pages ? "-p" + pages : "") +
              (x.index > 1 ? "-" + x.index : "") +
              "." +
              x.ext;
            parts.push(
              new File([u8], name, { type: "application/octet-stream" }),
            );
          }
          if (x.done) {
            done = true;
            partial = x.partial;
          }
        }
      }
      if (controller !== task) return;
      if (!done || !parts.length) throw Error("未收到完整的识谱结果，请重试。");
      controller = null;
      results = parts;
      urls = parts.map((f) => URL.createObjectURL(f));
      $("convert").textContent = tr("识谱结果");
      await use(0, partial);
    } catch (e) {
      if (controller !== task) return;
      controller = null;
      modal(
        "转换未完成",
        '<p id="failure"></p><small>已保留当前曲目和原谱。可以尝试单页转换或手动导入 MXL。</small><button class="primary" id="retryOmr">重新设置</button>',
      );
      $("failure").textContent = /[\u4e00-\u9fa5]/.test(e.message)
        ? tr(e.message)
        : cloud
          ? tr("云端识谱暂时无法连接，请稍后再试。")
          : tr("请确认本地识谱服务仍在运行。");
      $("retryOmr").onclick = open;
    }
  }
  async function use(i, partial = false) {
    try {
      const data = await importResult(results[i]);
      summary(
        (partial ? tr("识谱可能不完整。") + " " : "") +
          tr("已载入 {n} 个声部、{bars} 个小节。", {
            n: data.parts.length,
            bars: data.bars.length,
          }),
      );
    } catch {
      summary("已生成乐谱，但无法直接播放，请下载后检查音符和节奏。");
    }
  }
  function summary(msg = "可重新载入或保存识谱文件。") {
    modal(
      "识谱结果",
      '<p id="omrInfo"></p><div id="movements"></div><small>请对照原谱检查节奏、连线和声部。重新识别或移除原谱前，请先保存需要的文件。</small><button class="primary" id="finishOmr">返回排练室</button><button class="cancel" id="redo">重新识别</button>',
    );
    $("omrInfo").textContent = tr(msg);
    results.forEach((f, i) => {
      const row = document.createElement("div");
      row.innerHTML =
        '<span></span><button class="quiet">' +
        tr("载入") +
        "</button><a>" +
        tr("下载") +
        "</a>";
      row.querySelector("span").textContent = f.name;
      row.querySelector("button").onclick = () => use(i);
      const a = row.querySelector("a");
      a.href = urls[i];
      a.download = f.name;
      $("movements").append(row);
    });
    $("finishOmr").onclick = close;
    $("redo").onclick = () => {
      reset();
      open();
    };
  }
  $("convert").onclick = open;
  function refreshLabels() {
    if (!file) return;
    $("convert").textContent = tr(results.length ? "识谱结果" : "识谱转换");
    $("paperName").textContent = tr("对照谱") + " · " + file.name;
    $("paperView").firstElementChild.title = tr("对照谱");
    $("fold").textContent = tr($("paperView").hidden ? "查看原谱" : "混音台");
  }
  return { setFile, refreshLabels };
}
