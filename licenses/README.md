# 音色与第三方许可

- PDF 预览由 Mozilla PDF.js 在本机渲染，随应用提供 JBIG2 和 OpenJPEG 解码器，许可文本嵌入首页及单文件。

- GeneralUser GS v1.471，S. Christian Collins。来源为 npm `generaluser` 中的 GeneralUser.sf2。[许可原文](GeneralUser-GS.txt)允许项目内使用、修改及重新打包。作者同时说明无法完全追溯每个历史采样的来源，商业发布前请审阅原文并自行评估。
- 站点在构建时使用 [SpessaSynth Core](https://github.com/spessasus/spessasynth_core)（Apache-2.0）离线渲染 128 个 GM 预置与标准打击乐组，转换成按音色分包的 PCM16。未修改引擎。本地版使用 soundfont2 提取基础采样。
- 构建脚本将音源、引擎、stb-vorbis、soundfont2、fflate、midi-file、Lucide、OpenSheetMusicDisplay 和 Inter 的许可文本嵌入单文件与站点首页。依赖版本见 package-lock.json。
