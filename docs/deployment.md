# 部署与识谱

## 仅部署静态网页

在仓库根目录执行 `npm ci`、`npm run build`。将 `outputs/Honu-Lab.html` 作为站点的 `index.html` 发布即可。不要把整个工作目录或 outputs 目录上传。数字乐谱、示例和原谱预览均可直接使用。静态站可将纸谱交给同一台电脑上的本机识谱服务。

## 本机识谱

安装 [Audiveris](https://audiveris.github.io/audiveris/)，将 `AUDIVERIS_BIN` 指向其可执行文件。用 `npm start` 启动，浏览器打开 http://127.0.0.1:17643/ 。如需指定 OCR 数据目录，请设置 `TESSDATA_PREFIX`。本地端口只监听回环地址。

可选集成测试需要自行准备有权使用的清晰印刷谱样本。将至少两页的 PDF 和单页 PNG 分别放在 `src/setup/Dichterliebe01.pdf`、`src/setup/chula.png`。保持本机服务运行，在另一个终端执行 `npm run test:omr`。测试包含识别、五线谱排版、下载、取消和重试。

## 可选的云端识谱

这里提供的是部署模板。云端流程经过 Pages、受服务绑定限制的 Worker、VPC 服务和私有隧道，最终到达隔离的 Audiveris 容器。请使用自己账户中的资源。

1. 将 Audiveris 5.11.0 的应用 JAR 放入 `src/setup/runtime/Audiveris/app/`，准备 `src/setup/tessdata/eng.traineddata`。在 `src/cloud` 执行 `node prepare.cjs`，生成 Linux ARM64 的容器构建上下文。
2. 在 ARM64 主机配置 `compose.yaml`，为隧道提供独立的只读 `tunnel-token` 文件。执行 `docker compose up -d --build`。若改变子网，请同步更新 `src/server.cjs` 中允许访问的隧道容器地址并重新生成构建上下文。识谱容器无需映射公网端口。
3. 将 VPC 服务通过隧道路由到识谱容器的 TCP 17644 端口。把 `gateway` 和 `site` 中的 `wrangler.example.json` 分别复制为同目录的 `wrangler.json`，填写自己的 VPC 服务 ID、限流命名空间、Worker 名称和 Pages 项目名。Pages 的 GATEWAY 必须指向该 Worker。
4. 在 `src/conversion.js`、`src/cloud/gateway/worker.js` 和 `src/cloud/site/stage.cjs` 中将演示站点域名替换为自己的生产域名。根据实际服务商调整隐私提示。重新构建。
5. 在 `src/cloud/gateway` 用 Wrangler 部署私有 Worker。生成一个随机高熵访问码，使用 24 至 64 个 URL 安全的字母、数字、下划线或连字符。用 `wrangler secret put ACCESS_HASH` 交互录入该码的 SHA-256 小写十六进制摘要。访问码原文单独保存。
6. 在仓库根目录执行 `npm run stage:pages`。确认 `src/cloud/site/dist` 仅包含首页、响应头、Worker 和路由文件。从 `src/cloud/site` 运行 `wrangler pages deploy dist`。发布后检查未授权请求被拒绝，再用自己的访问码确认服务就绪。

访问码、凭据、用户乐谱、运行时和 OCR 数据均不应提交。云端选页只限制处理范围，原文件仍会完整上传。服务在任务结束时尝试清理临时目录。请按部署环境核实使用条款与第三方许可。
