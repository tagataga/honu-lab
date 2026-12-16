const fs = require("node:fs");
const pages = {
  privacy: {
    copy: require("./privacy.json"),
    date: "2026-12-16",
    description:
      "How Honu Lab handles Google Drive files, local scores and optional cloud recognition. Manage saved scores or revoke access.",
  },
  terms: {
    copy: require("./terms.json"),
    date: "2026-12-16",
    description:
      "Terms for rehearsing with Honu Lab, including score permissions, Google Drive imports, local copies and cloud recognition.",
  },
};
const links = {
  googleTerms: "https://policies.google.com/terms",
  apiTerms: "https://developers.google.com/terms",
  google: "https://developers.google.com/terms/api-services-user-data-policy",
  workspace:
    "https://developers.google.com/workspace/workspace-api-user-data-developer-policy",
  revoke: "https://myaccount.google.com/connections",
  issues: "https://github.com/tagataga/honu-lab/issues",
};

function article(lang, { copy, date }, related) {
  const { title, updated, intro, contents, sections, back, top } = copy[lang];
  const id = (index) => lang + "-" + (index + 1);
  return `<article lang="${lang === "zh" ? "zh-CN" : lang}" id="${lang}">
    <header>
      <time datetime="${date}">${updated}</time>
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
        <footer><a href="/">← ${back}</a><a href="/${related}/#${lang}">${pages[related].copy[lang].title}</a><a href="#${lang}">${top} ↑</a></footer>
      </div>
    </div>
  </article>`.replace(/data-link="(\w+)"/g, (_, key) => {
    if (!links[key]) throw Error("Unknown policy link " + key);
    return 'rel="noreferrer" href="' + links[key] + '"';
  });
}

module.exports = function renderPage(name, logo) {
  const page = pages[name];
  const related = name === "privacy" ? "terms" : "privacy";
  return fs
    .readFileSync("legal.html", "utf8")
    .replace("PAGE_TITLE", page.copy.en.title)
    .replace("PAGE_DESCRIPTION", page.description)
    .replace("<!--TURTLE-->", logo)
    .replace("<!--ARTICLES-->", () =>
      Object.keys(page.copy)
        .map((lang) => article(lang, page, related))
        .join("\n"),
    );
};
