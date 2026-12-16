const fs = require("node:fs");
const copy = require("./privacy.json");
const links = {
  google: "https://developers.google.com/terms/api-services-user-data-policy",
  workspace:
    "https://developers.google.com/workspace/workspace-api-user-data-developer-policy",
  revoke: "https://myaccount.google.com/connections",
  issues: "https://github.com/tagataga/honu-lab/issues",
};

function article(lang) {
  const { title, updated, intro, contents, sections, back, top } = copy[lang];
  const id = (index) => lang + "-" + (index + 1);
  return `<article lang="${lang === "zh" ? "zh-CN" : lang}" id="${lang}">
    <header>
      <time datetime="2026-12-16">${updated}</time>
      <h1>${title}</h1>
    </header>
    <div class="layout">
      <nav aria-label="${contents}">
        <strong>${contents}</strong>
        <ol>${sections.map(([title], i) => `<li><a href="#${id(i)}">${title}</a></li>`).join("\n")}</ol>
      </nav>
      <div class="text">
        <p class="intro">${intro}</p>
        ${sections
          .map(
            ([title, ...body], i) => `<section id="${id(i)}">
          <h2><span aria-hidden="true">0${i + 1}</span>${title}</h2>
          ${body.map((p) => `<p>${p}</p>`).join("\n")}
        </section>`,
          )
          .join("\n")}
        <footer><a href="/">← ${back}</a><a href="#${lang}">${top} ↑</a></footer>
      </div>
    </div>
  </article>`.replace(/data-link="(\w+)"/g, (_, key) => {
    if (!links[key]) throw Error("Unknown privacy link " + key);
    return 'rel="noreferrer" href="' + links[key] + '"';
  });
}

module.exports = function privacy(logo) {
  return fs
    .readFileSync("privacy.html", "utf8")
    .replace("<!--TURTLE-->", logo)
    .replace("<!--ARTICLES-->", () =>
      Object.keys(copy).map(article).join("\n"),
    );
};
