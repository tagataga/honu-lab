import messages from "./messages.json" with { type: "json" };

const key = "honu-lab.language";
const labels = { zh: "中文", ja: "日本語", en: "EN" };
const supported = (id) => Object.hasOwn(labels, id);

function preferred() {
  try {
    const saved = localStorage.getItem(key);
    if (supported(saved)) return saved;
  } catch {
    // Some browsers block storage on file URLs or in private browsing.
  }
  return "auto";
}

function browserLanguage() {
  for (const locale of [...(navigator.languages || []), navigator.language]) {
    const code = locale?.toLowerCase().split(/[-_]/)[0];
    if (supported(code)) return code;
  }
  return "en";
}

export let language;
export function tr(text, values = {}) {
  let result = messages[text]?.[language] ?? text;
  if (language === "en") {
    if (values.n === 1)
      result = result
        .replace("{n} parts", "{n} part")
        .replace("{n} bars", "{n} bar");
    if (values.bars === 1) result = result.replace("{bars} bars", "{bars} bar");
  }
  return result.replace(/\{(\w+)\}/g, (match, field) => values[field] ?? match);
}

export function stageText(stage) {
  const page = /^第 (\d+) 页 · (.+)$/.exec(stage);
  return page
    ? tr("第 {n} 页 · {stage}", { n: page[1], stage: tr(page[2]) })
    : tr(stage);
}

// Bind only trusted UI templates, before inserting any user-provided content.
export function bindTranslations(root) {
  const bindings = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    if (node.parentElement.matches("script,style,[lang]")) continue;
    const raw = node.data,
      id = raw.trim();
    if (Object.hasOwn(messages, id))
      bindings.push(() => {
        node.data = raw.replace(id, () => tr(id));
      });
  }
  for (const el of root.querySelectorAll(
    "[title],[aria-label],[placeholder]",
  )) {
    for (const attr of ["title", "aria-label", "placeholder"]) {
      const id = el.getAttribute(attr);
      if (Object.hasOwn(messages, id))
        bindings.push(() => el.setAttribute(attr, tr(id)));
    }
  }
  return () => bindings.forEach((update) => update());
}

export function setupLanguage(onChange) {
  const select = document.getElementById("language");
  const refresh = bindTranslations(document.body);
  function update() {
    language = supported(select.value) ? select.value : browserLanguage();
    document.documentElement.lang = language === "zh" ? "zh-CN" : language;
    document.title = ["Honu Lab", tr("海龟实验室"), tr("分声部排练室")].join(
      " · ",
    );
    document.getElementById("langValue").textContent = labels[language];
    refresh();
  }
  select.value = preferred();
  update();
  document.body.style.visibility = "";
  select.onchange = () => {
    try {
      if (supported(select.value)) localStorage.setItem(key, select.value);
      else localStorage.removeItem(key);
    } catch {
      /* Keep the selection in this tab. */
    }
    update();
    onChange();
  };
  window.addEventListener("languagechange", () => {
    if (select.value === "auto") {
      update();
      onChange();
    }
  });
}
