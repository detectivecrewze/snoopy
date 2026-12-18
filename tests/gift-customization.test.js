"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Customization = require("../shared/gift-customization.js");
const Project = require("../shared/project.js");
const I18n = require("../shared/i18n.js");

test("monthsary is limited to the exact commissioned project and never changes birthday dictionaries", () => {
  const original = JSON.stringify(I18n.dictionaries);
  for (const language of ["id", "en"]) {
    I18n.setProject(Customization.PROJECT_ID);
    assert.equal(I18n.t("gift.happy", {}, language), "Happy 9 Monthsary,");
    assert.equal(I18n.t("gift.title", {name:"Ashaa"}, language), "Happy 9 Monthsary, Ashaa!");
    for (const key of Object.keys(I18n.dictionaries[language])) {
      assert.doesNotMatch(I18n.t(key, {}, language), /birthday|ulang tahun|candles/i, key);
    }
    for (const id of ["", "sample-demo", "gift-other-birthday", Customization.PROJECT_ID + "-copy", "Ashaa"]) {
      I18n.setProject(id);
      for (const [key, value] of Object.entries(I18n.dictionaries[language])) {
        assert.equal(I18n.t(key, {}, language), value, `${id}: ${key}`);
      }
    }
  }
  assert.equal(JSON.stringify(I18n.dictionaries), original);
});

test("custom opening uses the loving Snoopy asset without replacing any theme assets", () => {
  const themes = JSON.stringify(Project.THEMES);
  for (const theme of Object.values(Project.THEMES)) {
    for (const [slot, source] of Object.entries(theme.gifs)) {
      assert.equal(Customization.asset("gift-other-birthday", theme, slot), source);
      const selected = Customization.asset(Customization.PROJECT_ID, theme, slot);
      assert.equal(selected, theme.id === "snoopy" && slot === "welcome" ? theme.gifs.hug : source);
    }
  }
  assert.equal(JSON.stringify(Project.THEMES), themes);
});

test("monthsary HTML metadata is present before JavaScript and preserves renderer selectors", () => {
  const root = path.resolve(__dirname, "..");
  const original = fs.readFileSync(path.join(root, "gift/index.html"), "utf8");
  assert.equal(Customization.customizeShell(original, "gift-other-birthday"), original);
  const customized = Customization.customizeShell(original, Customization.PROJECT_ID);
  assert.match(customized, /property="og:title" content="Happy 9 Monthsary, Ashaa!"/);
  assert.match(customized, /name="twitter:title" content="Happy 9 Monthsary, Ashaa!"/);
  assert.doesNotMatch(customized, /content="[^"]*(?:birthday|ulang tahun)/i);
  assert.deepEqual([...customized.matchAll(/id="([^"]+)"/g)].map(m=>m[1]), [...original.matchAll(/id="([^"]+)"/g)].map(m=>m[1]));
  const built = fs.readFileSync(path.join(root, "dist", Customization.STATIC_ROUTE, "index.html"), "utf8");
  assert.equal(built, customized);
  assert.equal(fs.readFileSync(path.join(root,"dist/gift/index.html"),"utf8"), original);
});
