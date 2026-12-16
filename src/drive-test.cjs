// Exercise the actual button and request flow without external scripts or an account.
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
const code = require("esbuild").buildSync({
  entryPoints: ["drive.js"],
  bundle: true,
  write: false,
  format: "iife",
  globalName: "Drive",
  define: {
    __DRIVE__: JSON.stringify({
      clientId: "123-example",
      project: "123",
      key: "public",
    }),
  },
}).outputFiles[0].text;
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage();
    p.setDefaultTimeout(4000);
    await p.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === "test.local")
        return route.fulfill({
          contentType: "text/html",
          body: "<dialog></dialog>",
        });
      if (url.hostname === "www.googleapis.com") {
        assert.equal(
          route.request().headers().authorization,
          "Bearer ephemeral",
        );
        assert.equal(url.pathname, "/drive/v3/files/song");
        return route.fulfill({
          headers: { "Access-Control-Allow-Origin": "*" },
          body:
            url.searchParams.get("alt") === "media"
              ? "score"
              : JSON.stringify({
                  name: "song.MXL",
                  parents: ["music"],
                  size: "5",
                }),
        });
      }
      return route.fulfill({
        contentType: "application/javascript",
        body: "/* stub */",
      });
    });
    await p.goto("https://test.local");
    await p.addScriptTag({ content: code });
    await p.evaluate(() => {
      const dialog = document.querySelector("dialog");
      const docs = [
        { mimeType: "application/vnd.google-apps.folder", id: "scores" },
        { id: "song" },
      ];
      window.parents = [];
      window.gapi = { load: (name, opts) => opts.callback() };
      window.google = {
        accounts: {
          oauth2: {
            initTokenClient: (opts) => ({
              requestAccessToken() {
                window.requested = opts.scope;
                opts.callback({ access_token: "ephemeral" });
              },
            }),
          },
        },
        picker: {
          ViewId: { DOCS: "docs" },
          Action: { PICKED: "picked", CANCEL: "cancel" },
          DocsView: class {
            setParent(id) {
              parents.push(id);
              return this;
            }
            setIncludeFolders() {
              return this;
            }
            setSelectFolderEnabled() {
              return this;
            }
            setMimeTypes() {
              return this;
            }
          },
          PickerBuilder: class {
            setAppId() {
              return this;
            }
            setOrigin() {
              return this;
            }
            setOAuthToken() {
              return this;
            }
            setDeveloperKey() {
              return this;
            }
            addView() {
              return this;
            }
            setCallback(cb) {
              this.cb = cb;
              return this;
            }
            build() {
              return {
                dispose() {},
                setVisible: () =>
                  this.cb({ action: "picked", docs: [docs.shift()] }),
              };
            }
          },
        },
      };
      window.show = () => {
        dialog.replaceChildren();
        dialog.showModal();
        Drive.driveButton(
          dialog,
          async (file, source) =>
            (window.opened = [file.name, await file.text(), source.fileId]),
          () => dialog.close(),
          (msg) => (window.failure = msg),
        );
      };
      show();
    });
    assert.equal(await p.getAttribute(".driveNotice a", "href"), "/privacy/");
    await p.click("#drive");
    await p.click("#drive");
    await p.waitForFunction(() => window.opened || window.failure);
    assert.deepEqual(await p.evaluate(() => window.opened), [
      "song.MXL",
      "score",
      "song",
    ]);
    assert.equal(
      await p.evaluate(() => requested),
      "https://www.googleapis.com/auth/drive.file",
    );
    assert(
      !(await p.evaluate(() =>
        JSON.stringify(localStorage).includes("ephemeral"),
      )),
    );
    await p.evaluate(() => show());
    await p.click("#drive");
    await p.waitForFunction(() => parents.length === 2);
    assert.deepEqual(await p.evaluate(() => parents), ["scores", "music"]);
    console.log(
      "Drive scope, folder selection, download and parent recall passed (mock)",
    );
  } finally {
    await b.close();
  }
})();
