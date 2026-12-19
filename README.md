# Honu Lab 🐢

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)

[在线排练室](https://honu-lab.pages.dev/) · [日本語](docs/ja.md) · [English](docs/en.md) · [部署指南](docs/deployment.md)

把总谱拆成可以单独练习的声部。打开《D 大调卡农》，点击第二小提琴左侧的乐器图标听它进入，再按大提琴的 **S**，就能听到两条旋律怎样重叠。

![Honu Lab 的音符图和弦乐四重奏混音台](docs/rehearsal.png)

## 开始排练

- 直接试听《D 大调卡农》或《欢乐颂》。也可以拖入 MusicXML、MXL 或 MIDI。
- **S** 可叠加多个独奏声部，**M** 单独静音。点击声部名更换音色，拖动滑块调节音量。
- 切换音符图和五线谱，点击音符定位。空格播放或暂停，左右键切换小节，Home 返回开头。用循环按钮指定练习范围。
- 导入 MIDI 后，点「关联乐谱」选择自己的 MusicXML、XML 或 MXL。声音、速度和混音沿用 MIDI。谱面按小节内的相对位置跟随，点击音符可反向定位。若 MIDI 多一小节前奏，将「小节偏移」设为 1，若谱面多一小节则设为 -1。
- 识别到反复时，应用按 MIDI 小节数选择是否展开反复。用「按反复记号跟谱」切换，选择随本机记录保存。支持正反复线、指定次数、编号结尾和用 sound 属性标明的常见跳转。文字提示、不同版本的中途增删或只演奏部分反复仍可能需要手工对齐。关联谱面不会改变 MIDI 的演奏顺序。
- 也可关联 PDF 或图片作对照。多页 PDF 在宽屏默认双页并排，可切换单页、点按放大和手动翻页。关联文件随 MIDI 记录保存在本机，点「解除关联」后可继续使用自动近似记谱。重新选择「导入总谱」打开数字乐谱会切换播放曲目。
- 8 个声部起自动分组并启用紧凑视图。可按组折叠、独奏、静音或统一调整音量。切换混音总览可并排查看多列声部，也可按名称或独奏状态筛选。
- 曲库和导入窗口列出最近 25 份文件，原文件与混音、倍速、循环设置保存在当前浏览器，可单独删除或清空。重置会恢复该曲的默认排练设置。
- 站点可安装到主屏幕，音色按需下载。请在联网时打开曲目并等待音色加载完成，再离线排练。锁屏播放依赖系统和浏览器支持。
- 顶部地球图标可切换简体中文、日本語和 English。首次访问按浏览器偏好顺序匹配，未匹配时使用英语。手动选择保存在当前站点的浏览器本地存储中，选「跟随浏览器」可恢复自动选择。切换语言会保留曲目、进度与混音。

## PDF、图片与隐私

数字乐谱和原谱预览在浏览器内处理。导入 PDF、PNG、JPEG 或 WebP 后，可以直接对照，也可以用 [Audiveris](https://audiveris.github.io/audiveris/) 识别印刷五线谱并下载 MXL。在线版的云端识谱需要单独的访问码，确认上传后会把整份文件通过 Cloudflare 发往 Oracle 处理。选择页码只限制识别范围。本机识谱无需访问码。

MusicXML 支持按声部组织的 score-partwise，按谱面顺序演奏。反复记号、装饰音等可能省略。MIDI 支持格式 0 和 1，五线谱按十六分音符近似显示。识别纸谱后，请对照原谱核实节奏、声部和连线。刷新前记得保存转换结果。

## 本地运行

使用 Node.js 22 和 npm。在仓库根目录运行以下命令。

```sh
npm ci
npm run build
npm start
```

打开 [本机排练室](http://127.0.0.1:17643/)。也可以直接打开 `outputs/Honu-Lab.html` 离线练习。单文件内置基础采样。完整音色和 PWA 位于 `outputs/site/`。可选的 Google Drive 文件选择器配置见部署指南。

本机识谱需另行安装 Audiveris。如未自动找到，请将 `AUDIVERIS_BIN` 指向可执行文件，必要时将 `TESSDATA_PREFIX` 指向包含 `eng.traineddata` 的目录，再重启服务。Windows 用户构建后也可双击 `Start-Honu-Lab.cmd` 启动。

## 开发

- `npm test` 在构建后运行，使用本机 Google Chrome 测试播放、混音、文件解析、三语切换与移动布局。
- `src/scores.js` 解析乐谱，`src/audio.js` 管理播放。`src/ensemble.js` 将乐谱事件和采样传给 `src/ensemble-processor.js`，在 AudioWorklet 中处理音符、节拍与循环，最多同时渲染 128 个音。无法加载工作线程时使用原有的 Web Audio 调度。`src/notation.js` 渲染五线谱，`src/reference.js` 映射 MIDI 与关联谱面。界面文案以中文为键，日语和英语在 `src/messages.json`。
- [部署指南](docs/deployment.md) 介绍静态托管、可选识谱服务与本机识谱测试。仓库仅包含示例配置。
- `npm run test:pages` 校验 Pages 发布文件并测试离线播放、媒体控制与模拟 Drive 选择。

## 许可与第三方组件

- **项目代码**：采用 [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)（`LicenseRef-MITNC-1.0`）。
- **第三方组件**：[音色与许可](licenses/README.md)列出了构建时使用的 SpessaSynth Core 和音色来源。声音采样取自 S. Christian Collins 的 GeneralUser GS。五线谱使用 OpenSheetMusicDisplay，图标来自 Lucide，字体为 Inter。构建时会将第三方许可声明写入 HTML。Audiveris 由用户另行安装，遵循其自身许可。
