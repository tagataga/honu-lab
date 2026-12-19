# 部署与识谱

## 构建、安装与离线使用

使用 Node.js 22.13 或更高版本及 npm，在仓库根目录执行 `npm ci`、`npm run build`。首次构建会用 SpessaSynth 离线渲染 GeneralUser GS。后续构建会按声库、生成脚本和锁文件的摘要复用采样。

- 本机版为 `outputs/Honu-Lab.html`，包含字体、排版器和 11 种基础采样。其他音色用相近音色及合成鼓声代替，可直接双击。单文件不注册 Service Worker，也不加载 Google 脚本。
- HTTPS 静态站点请将 `outputs/site/` 的**内容**作为一个整体发布。保留相对路径、字体、场景、图标、清单、`sw.js` 和 `samples/`。首页与脚本对同源 URL 工作，勿将所有资源请求重写为首页。Cloudflare Pages 另见下文。
- 在支持安装的浏览器中选择“安装应用”，iOS Safari 可用“分享 → 添加到主屏幕”。首次联网访问后等待音色进度消失再断网。首页优先联网，失败回退缓存。静态资源优先读缓存。音色按当前乐谱和手动选择加载，未缓存的音色离线时会用基础合成音。更新声库会切换资源缓存版本，请在演出前联网打开曲目预热。浏览器可能因存储压力清理数据。
- 数字总谱和纸谱均按来源、文件名和内容摘要去重，保存在当前浏览器的 IndexedDB，最多保留最近打开的 25 份。历史记录含原文件和排练设置，可在曲库或导入窗口删除。删除记录不会删除外部原文件。导入纸谱与导入识谱后的 MXL 各占一条。隐私模式、禁用存储或空间不足时仍可打开文件，历史可能不可用。共享设备请及时清空记录。
- AudioWorklet 直接执行整曲的事件和采样，模块打包在网页内，通过 Blob URL 加载。浏览器不支持或加载失败时回退到定时调度，回退模式隐藏页面时预调度约 1.9 秒。隐藏时停止画面更新。系统控制中心功能依浏览器支持而定。若系统冻结页面、回收进程或中断音频会话，可能需要回到前台重新播放。锁屏前请在目标设备实际试播。

### Cloudflare Pages

运行 `npm run stage:pages`。部署目录为 `src/cloud/site/dist/`，脚本校验图标尺寸、页面、清单、服务工作线程及 129 个带摘要的音色包，并保留 `_headers`、`_worker.js`、`_routes.json`。仅 `/api/*` 转发到 GATEWAY，Service Worker 不缓存识谱 API、Google 请求或用户文件。无需云端识谱时也可只发布静态站点。不要上传整个工作目录或整个 outputs。

构建后运行 `npm test` 验证单文件，`npm run test:pages` 重新暂存并在 Chrome 验证按需加载、离线刷新、媒体操作和模拟 Drive 选择。测试无需 Google 账号，真实 OAuth 和手机锁屏请在部署环境验收。

## 隐私政策、服务条款与 Google 品牌验证

正式站点的首页为 [Honu Lab](https://honu-lab.pages.dev/)，Google Auth Platform 的隐私政策网址填 [https://honu-lab.pages.dev/privacy/](https://honu-lab.pages.dev/privacy/)，服务条款网址填 [https://honu-lab.pages.dev/terms/](https://honu-lab.pages.dev/terms/)。两个网址都保留末尾的斜杠。首页链接到这两页，Drive 授权前另有隐私提示。使用自己的域名部署时，请更新应用信息、数据处理方和联系渠道，并按照 [Google 品牌验证说明](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification) 核实域名所有权。

三语正文分别在 `src/privacy.json` 和 `src/terms.json`，共用 `src/legal.html` 模板。更新时同步检查相应正文、应用内说明和 `src/legal.cjs` 中的生效日期。发布时包含构建生成的 `privacy/` 和 `terms/` 两个目录。两页都支持 `#zh`、`#ja` 和 `#en` 语言链接及离线阅读。

## 可选的 Google Drive 文件选择器

1. 在同一 Google Cloud 项目启用 Google Picker API 和 Google Drive API。按 [Google Picker 说明](https://developers.google.com/workspace/drive/picker/guides/overview) 设置 OAuth 同意屏幕和 Web 应用客户端。将站点来源（例如 `https://your-site.pages.dev`，不含路径）加入授权 JavaScript 来源。测试期间添加测试用户。
2. 创建浏览器 API Key，按 HTTP 引荐来源限制到自己的站点，并将 API 限制到 Google Picker API。站点使用 `strict-origin-when-cross-origin`。在**构建环境**设置 `GOOGLE_CLIENT_ID`、`GOOGLE_API_KEY`。可显式设置 `GOOGLE_PROJECT_NUMBER`（数字项目编号，默认取客户端 ID 的数字前缀）。这些值会出现在客户端 HTML 中。不要设置客户端密钥或服务账号私钥。配置后重新执行构建和暂存，未配置时入口隐藏。
3. 在“导入总谱”里点击 Google Drive 加载脚本，首次使用再点“授权并选择文件”触发 [GIS 令牌流程](https://developers.google.com/identity/oauth2/web/guides/use-token-model)。仅请求 `https://www.googleapis.com/auth/drive.file`。选目录会用 [setParent](https://developers.google.com/workspace/drive/picker/reference/picker.docsview.setparent) 进入该目录，选文件后读取文件信息，并用 [Files.get 的 alt=media](https://developers.google.com/workspace/drive/api/guides/manage-downloads) 下载。支持 MID/MIDI、XML/MusicXML/MXL、PDF、PNG、JPG/JPEG 和 WebP。Picker 先按 MIME 类型过滤，再检查扩展名。
4. 令牌仅在本次选择过程中使用。上次目录 ID 存在 localStorage，文件副本和 Drive fileId 存在 IndexedDB。历史重开读取本机副本，需重新选择才会下载 Drive 新版本。如果目录无法访问，可切换至另一个文件视图。断网时可使用历史或本机导入。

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
6. 在仓库根目录执行 `npm run stage:pages`。检查上文列出的发布文件。从 `src/cloud/site` 运行 `wrangler pages deploy dist`。发布后检查未授权请求被拒绝，再用自己的访问码确认服务就绪。

访问码、凭据、用户乐谱、运行时和 OCR 数据均不应提交。云端选页只限制处理范围，原文件仍会完整上传。服务在任务结束时尝试清理临时目录。请按部署环境核实使用条款与第三方许可。
