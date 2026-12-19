import { sounds, soundName } from "./sounds.js";

const $ = (id) => document.getElementById(id);

export function editPart(part, modal, close, apply) {
  modal(
    "编辑声部",
    `
    <form id="partEditor">
      <div class="fieldHead">
        <label for="partName">声部名称</label>
        <button type="button" id="resetName">恢复原名</button>
      </div>
      <input id="partName" type="text" autocomplete="off" spellcheck="false">
      <div class="fieldHead">
        <label for="toneSearch">播放音色</label>
        <button type="button" id="resetTone">恢复原音色</button>
      </div>
      <output id="selectedTone"></output>
      <input id="toneSearch" type="search" aria-label="搜索音色" placeholder="搜索音色或 GM 编号">
      <div class="choices"><div id="noTone" hidden>没有匹配的音色</div></div>
      <div class="partActions">
        <button id="cancelPart" type="button" class="quiet">取消</button>
        <button id="savePart" type="submit" class="primary">保存</button>
      </div>
    </form>`,
  );
  const field = $("partName"),
    search = $("toneSearch");
  const list = $("partEditor").querySelector(".choices");
  field.value = part.displayName;
  field.placeholder = part.defaultName;
  $("resetName").onclick = () => {
    field.value = part.defaultName;
  };
  let tone = part.tone;
  const choices = sounds.map(({ key, number }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.key = key;
    button.textContent = soundName(key);
    if (number) button.title = "GM " + number;
    button.onclick = () => select(key);
    list.append(button);
    return button;
  });
  function select(key) {
    tone = key;
    const { number } = sounds.find((s) => s.key === key);
    $("selectedTone").textContent =
      soundName(key) + (number ? " · GM " + number : "");
    choices.forEach((button) => {
      const active = button.dataset.key === key;
      button.classList.toggle("selected", active);
      button.setAttribute("aria-pressed", active);
    });
  }
  function filter() {
    const query = search.value.trim().toLowerCase();
    const gm = /^(?:gm\s*)?(\d+)$/.exec(query);
    choices.forEach((button, i) => {
      button.hidden = gm
        ? sounds[i].number !== Number(gm[1])
        : !sounds[i].search.includes(query);
    });
    $("noTone").hidden = choices.some((button) => !button.hidden);
    list.scrollTop = 0;
  }
  search.oninput = filter;
  search.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      list.querySelector("button:not([hidden])")?.click();
    }
  };
  $("resetTone").onclick = () => {
    search.value = "";
    filter();
    select(part.original);
  };
  $("cancelPart").onclick = close;
  $("partEditor").onsubmit = (e) => {
    e.preventDefault();
    const name = field.value.trim();
    const customName = name === part.defaultName ? "" : name;
    close();
    apply(customName, tone);
  };
  select(tone);
}
