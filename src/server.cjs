// The desktop build only accepts requests from the loopback origin.
// The Docker build is reachable only from the isolated tunnel network.
const privateService = process.env.PARTLAB_PRIVATE === "1";
const fs = require("node:fs"),
  { join, resolve } = require("node:path"),
  os = require("node:os");
const http = require("node:http"),
  { spawn } = require("node:child_process");
const local = join(__dirname, "setup");
const port = Number(process.env.PARTLAB_PORT || 17643);
const host = "127.0.0.1:" + port;
const origin = "http://" + host;
const html = [
  join(__dirname, "../Honu-Lab.html"),
  join(__dirname, "../outputs/Honu-Lab.html"),
].find((f) => fs.existsSync(f));
const engine = [
  process.env.AUDIVERIS_BIN,
  join(local, "runtime/Audiveris/Audiveris.exe"),
  join(
    process.env.ProgramFiles || "C:/Program Files",
    "Audiveris/Audiveris.exe",
  ),
  "/opt/audiveris/bin/Audiveris",
  "/opt/audiveris/bin/audiveris",
  "/usr/bin/audiveris",
].find((f) => f && fs.existsSync(f));
const tess = [
  process.env.TESSDATA_PREFIX,
  join(local, "tessdata"),
].find((f) => f && fs.existsSync(join(f, "eng.traineddata")));
let busy = false;
const queue = [];
function schedule(req, res, url) {
  if (!busy) return convert(req, res, url);
  if (!privateService || queue.length >= 2)
    return error(res, 429, "识谱队列已满，请稍后再试。");
  const item = { req, res, url };
  const discard = () => {
    const idx = queue.indexOf(item);
    if (idx >= 0) queue.splice(idx, 1);
    clearTimeout(item.timer);
  };
  item.timer = setTimeout(() => {
    discard();
    error(res, 429, "等待超时，请稍后重试。");
  }, 45000);
  queue.push(item);
  res.once("close", discard);
}
function advance() {
  busy = false;
  const item = queue.shift();
  if (!item) return;
  clearTimeout(item.timer);
  if (item.res.destroyed) return advance();
  convert(item.req, item.res, item.url).finally(() => {
    if (!busy && queue.length) advance();
  });
}
const limit = 32 * 1024 * 1024;
const stages = {
  LOAD: "读取页面",
  BINARY: "处理扫描图",
  SCALE: "分析谱线间距",
  GRID: "定位五线谱与声部",
  HEADERS: "识别谱号和调号",
  BEAMS: "识别符杠",
  HEADS: "识别音符",
  TEXTS: "识别文字",
  MEASURES: "分析小节",
  CHORDS: "组合和弦",
  CURVES: "识别连线",
  SYMBOLS: "识别音乐符号",
  RHYTHMS: "推算节奏",
  PAGE: "整理谱面",
};
function error(res, code, message) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ error: message }));
}
function type(data) {
  if (data.subarray(0, 5).toString() === "%PDF-") return "pdf";
  if (data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "png";
  if (data.subarray(0, 3).toString("hex") === "ffd8ff") return "jpg";
}
async function convert(req, res, url) {
  if (!engine)
    return error(
      res,
      503,
      "未找到本机的 Audiveris，请先安装或配置 AUDIVERIS_BIN。",
    );
  if (busy) return error(res, 409, "本机正在处理另一份乐谱，请稍后再试。");
  const pages = url.searchParams.get("pages") || "";
  if (
    pages &&
    (!/^[1-9]\d{0,3}(-[1-9]\d{0,3})?$/.test(pages) ||
      Number(pages.split("-")[1]) < Number(pages.split("-")[0]))
  )
    return error(res, 400, "请输入有效的页码或连续页码范围。");
  if (
    (!privateService && !Number(req.headers["content-length"])) ||
    +req.headers["content-length"] > limit
  )
    return error(res, 413, "请选择不超过 32 MB 的乐谱。");
  busy = true;
  let dir,
    child,
    timer,
    expired = false;
  const stop = () => {
    if (child && child.exitCode === null) child.kill("SIGKILL");
  };
  const send = (data) => {
    if (!res.destroyed) res.write(JSON.stringify(data) + "\n");
  };
  res.on("close", stop);
  let heartbeat;
  try {
    const chunks = [];
    let received = 0;
    for await (const buf of req) {
      received += buf.length;
      if (received > limit)
        return error(res, 413, "请选择不超过 32 MB 的乐谱。");
      chunks.push(buf);
    }
    if (res.destroyed) return;
    const data = Buffer.concat(chunks),
      ext = type(data);
    if (!ext) return error(res, 400, "文件格式异常，仅接受 PDF、PNG 或 JPEG。");
    dir = fs.mkdtempSync(join(os.tmpdir(), "partlab-"));
    const file = join(dir, "score." + ext),
      out = join(dir, "result");
    fs.writeFileSync(file, data);
    res.writeHead(200, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "X-Accel-Buffering": "no",
    });
    send({ stage: "启动 Audiveris" });
    heartbeat = setInterval(() => send({ alive: true }), 12000);
    const args = [
      "-batch",
      "-export",
      "-swap",
      "-output",
      out,
      ...(pages ? ["-sheets", pages] : []),
      "--",
      file,
    ];
    const env = { ...process.env };
    if (tess) env.TESSDATA_PREFIX = resolve(tess);
    child = spawn(resolve(engine), args, {
      cwd: dir,
      windowsHide: true,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    timer = setTimeout(
      () => {
        expired = true;
        stop();
      },
      15 * 60 * 1000,
    );
    let page = "",
      last = "";
    function progress(stream) {
      require("node:readline")
        .createInterface({ input: stream })
        .on("line", (line) => {
          const id = line.match(/(?:Stub#|Sheet#|score#)(\d+)/i);
          if (id) page = "第 " + id[1] + " 页 · ";
          if (!line.includes("StepMonitoring")) return;
          const s = stages[line.trim().split(/\s+/).pop()];
          if (s && page + s !== last) send({ stage: (last = page + s) });
        });
    }
    progress(child.stdout);
    progress(child.stderr);
    const code = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    if (res.destroyed) return;
    if (expired) {
      send({ error: "已超过 15 分钟，请缩小页码范围后重试。" });
      return;
    }
    const names = fs.existsSync(out)
      ? fs
          .readdirSync(out, { recursive: true })
          .filter((f) => /\.(mxl|musicxml)$/i.test(f))
          .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
      : [];
    if (!names.length) {
      send({
        error:
          "未识别出可演奏的五线谱。请检查页码，换用清晰、端正的印刷谱，或尝试单页识别。",
      });
      return;
    }
    let count = 0;
    for (let name of names) {
      const path = join(out, name);
      if (fs.statSync(path).size > 24 * 1024 * 1024) continue;
      send({
        index: ++count,
        ext: name.toLowerCase().endsWith(".mxl") ? "mxl" : "musicxml",
        data: fs.readFileSync(path, "base64"),
      });
    }
    send(
      count
        ? { done: true, partial: code !== 0 }
        : { error: "结果过大，请分段转换。" },
    );
  } catch (e) {
    if (!res.headersSent) error(res, 500, "无法读取乐谱文件。");
    else send({ error: "识谱程序中断，请检查 Audiveris 是否可运行。" });
  } finally {
    clearTimeout(timer);
    clearInterval(heartbeat);
    if (dir) {
      try {
        fs.rmSync(dir, {
          recursive: true,
          force: true,
          maxRetries: 4,
          retryDelay: 150,
        });
      } catch {
        console.warn("Temporary file cleanup failed:", dir);
      }
    }
    if (!res.writableEnded) res.end();
    advance();
  }
}
const app = http.createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!privateService && req.headers.host !== host)
    return error(res, 403, "仅允许本机访问");
  let url;
  try {
    url = new URL(req.url, origin);
  } catch {
    return error(res, 400, "请求地址有误");
  }
  if (req.method === "GET" && url.pathname === "/api/ready") {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ app: "PartLab", ready: !!engine }));
  }
  if (
    !privateService &&
    req.method === "GET" &&
    ["/", "/index.html"].includes(url.pathname)
  ) {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return fs.createReadStream(html).pipe(res);
  }
  if (req.method === "POST" && url.pathname === "/api/convert") {
    if (
      (privateService
        ? req.socket.remoteAddress !== "172.28.60.2" &&
          req.socket.remoteAddress !== "127.0.0.1"
        : req.headers.origin !== origin) ||
      req.headers["x-partlab"] !== "omr"
    )
      return error(res, 403, "请从本机 Honu Lab 页面发起转换。");
    return schedule(req, res, url);
  }
  return error(res, 404, "未找到页面");
});
function launch() {
  if (process.argv.includes("--open") && process.platform === "win32")
    spawn("explorer.exe", [origin], {
      windowsHide: true,
      stdio: "ignore",
    }).unref();
}
app.on("error", async (err) => {
  if (err.code === "EADDRINUSE") {
    try {
      const res = await fetch(origin + "/api/ready", {
        signal: AbortSignal.timeout(2000),
        redirect: "error",
      });
      if ((await res.json()).app === "PartLab") {
        console.log("Honu Lab 已运行", origin);
        launch();
        return;
      }
    } catch {}
  }
  console.error(
    err.code === "EADDRINUSE"
      ? "Honu Lab 端口已占用，请检查是否已经启动。"
      : err.message,
  );
  process.exitCode = 1;
});
if (!html && !privateService) throw Error("缺少 Honu-Lab.html");
app.listen(port, privateService ? "0.0.0.0" : "127.0.0.1", () => {
  console.log("Honu Lab  " + origin);
  console.log(
    engine ? "Audiveris 已就绪" : "缺少 Audiveris，请安装或配置 AUDIVERIS_BIN",
  );
  console.log("请保持此窗口开启。按 Ctrl+C 停止服务。");
  launch();
});
