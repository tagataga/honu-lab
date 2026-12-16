import { tr } from "./i18n.js";
const config = __DRIVE__;
const scope = "https://www.googleapis.com/auth/drive.file";
const folderType = "application/vnd.google-apps.folder";
const types = [
  "audio/mid",
  "audio/midi",
  "audio/x-midi",
  "application/x-midi",
  "text/xml",
  "application/xml",
  "application/x-zip-compressed",
  "application/vnd.recordare.musicxml.xml",
  "audio/sp-midi",
  "text/plain",
  "application/vnd.recordare.musicxml",
  "application/vnd.recordare.musicxml+xml",
  "application/octet-stream",
  "application/zip",
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  folderType,
];
const key = "honu-lab.drive.folder";
function folder(id) {
  try {
    if (id) localStorage.setItem(key, id);
    return localStorage.getItem(key);
  } catch {
    return id;
  }
}
let ready;
function script(url) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = url;
    el.async = true;
    el.onload = resolve;
    el.onerror = reject;
    document.head.append(el);
  });
}
function init() {
  return (ready ??= Promise.all([
    script("https://accounts.google.com/gsi/client"),
    script("https://apis.google.com/js/api.js").then(
      () =>
        new Promise((resolve, reject) =>
          gapi.load("picker", {
            callback: resolve,
            onerror: reject,
            timeout: 12000,
            ontimeout: reject,
          }),
        ),
    ),
  ]).catch((err) => {
    ready = null;
    throw err;
  }));
}
function authorize() {
  return new Promise((resolve, reject) => {
    google.accounts.oauth2
      .initTokenClient({
        client_id: config.clientId,
        scope,
        include_granted_scopes: false,
        callback: (response) =>
          response.access_token
            ? resolve(response.access_token)
            : reject(Error()),
        error_callback: reject,
      })
      .requestAccessToken();
  });
}
function pick(token, parent) {
  const api = google.picker;
  const view = () =>
    new api.DocsView(api.ViewId.DOCS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(true)
      .setMimeTypes(types.join(","));
  return new Promise((resolve, reject) => {
    const builder = new api.PickerBuilder()
      .setOAuthToken(token)
      .setDeveloperKey(config.key)
      .setAppId(config.project)
      .setOrigin(location.origin);
    if (parent) builder.addView(view().setParent(parent));
    builder.addView(view());
    const picker = builder
      .setCallback((result) => {
        if (
          result.action === api.Action.PICKED ||
          result.action === api.Action.CANCEL ||
          result.action === "error"
        ) {
          picker.dispose();
          if (result.action === "error") reject(Error());
          else resolve(result.docs?.[0]);
        }
      })
      .build();
    picker.setVisible(true);
  });
}
async function download(token, doc) {
  const url =
    "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(doc.id);
  const headers = { Authorization: "Bearer " + token };
  if (doc.resourceKey)
    headers["X-Goog-Drive-Resource-Keys"] = doc.id + "/" + doc.resourceKey;
  async function get(params) {
    const response = await fetch(url + "?supportsAllDrives=true&" + params, {
      headers,
    });
    if (!response.ok) throw Error();
    return response;
  }
  const info = await (await get("fields=name,parents,size,mimeType")).json();
  if (!/\.(mid|midi|xml|musicxml|mxl|pdf|png|jpe?g|webp)$/i.test(info.name))
    throw Error("format");
  if (Number(info.size) > 32 * 1024 * 1024) throw Error("size");
  const blob = await (await get("alt=media")).blob();
  folder(info.parents?.[0] || doc.parentId);
  return new File([blob], info.name, { type: info.mimeType });
}
export function driveButton(container, open, close, tell) {
  if (!config || !navigator.onLine) return;
  const button = document.createElement("button");
  button.id = "drive";
  button.className = "cancel";
  button.textContent = tr("从 Google Drive 选择");
  const disclosure = document.createElement("div");
  disclosure.className = "driveNotice";
  const policy = document.createElement("a");
  policy.href = "/privacy/";
  policy.target = "_blank";
  policy.rel = "noopener";
  policy.textContent = tr("隐私政策");
  disclosure.append(
    tr(
      "Honu Lab 读取你选中的乐谱用于预览和排练，在此浏览器保存副本和文件 ID，并记住上次的文件夹。仅在另行确认云端识谱时才会上传整份乐谱。",
    ),
    " ",
    policy,
    button,
  );
  container.prepend(disclosure);
  button.onclick = async () => {
    const fail = "无法连接 Google Drive，请重试或选择本地文件";
    if (!ready) {
      button.disabled = true;
      button.textContent = tr("正在连接…");
      try {
        await init();
        button.textContent = tr("授权并选择文件");
      } catch {
        button.textContent = tr(fail);
      } finally {
        button.disabled = false;
      }
      return;
    }
    button.disabled = true;
    try {
      const token = await authorize();
      if (!button.isConnected || !button.closest("dialog[open]")) return;
      close();
      let parent = folder();
      while (true) {
        const doc = await pick(token, parent);
        if (!doc) return;
        if (doc.mimeType === folderType) {
          parent = doc.id;
          folder(parent);
          continue;
        }
        const file = await download(token, doc);
        await open(file, { fileId: doc.id });
        return;
      }
    } catch (error) {
      const msg =
        error.message === "format"
          ? "请选择支持的乐谱文件"
          : error.message === "size"
            ? "文件超过 32 MB"
            : fail;
      if (button.closest("dialog[open]")) button.textContent = tr(msg);
      else tell(msg);
    } finally {
      button.disabled = false;
    }
  };
}
