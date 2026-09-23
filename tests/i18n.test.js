
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const I18n = require("../shared/i18n.js");
const Project = require("../shared/project.js");
const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
test("both dictionaries cover all declared UI keys and interpolation parameters", () => {
  assert.deepEqual(Object.keys(I18n.dictionaries.id).sort(), Object.keys(I18n.dictionaries.en).sort());
  const parameters = value => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
  for (const key of Object.keys(I18n.dictionaries.id)) {
    assert.ok(I18n.dictionaries.en[key].trim(), key);
    assert.deepEqual(parameters(I18n.dictionaries.id[key]), parameters(I18n.dictionaries.en[key]), key);
  }
  for (const file of ["studio/app.js", "app.js", "shared/project.js", "studio/index.html", "gift/index.html"]) {
    const source = read(file);
    const matches = [...source.matchAll(/\bt\("([^"]+)"/g), ...source.matchAll(/data-i18n(?:-[\w-]+)?="([^"]+)"/g)];
    for (const [, key] of matches) assert.ok(Object.hasOwn(I18n.dictionaries.en, key), file + ": " + key);
  }
  for (const theme of Object.keys(Project.THEMES)) for (const slot of Object.keys(Project.THEMES[theme].alt)) {
    assert.ok(I18n.dictionaries.en["theme." + theme + "." + slot]);
  }
});
test("browser normalizer defaults old gifts, preserves omitted language and rejects invalid values", () => {
  assert.equal(Project.emptyProject().settings.language, "id");
  assert.equal(Project.normalizeProject({}).settings.language, "id");
  const previous = {settings: {language: "en"}};
  assert.equal(Project.normalizeProject({}, "gift-id", previous).settings.language, "en");
  for (const language of [null, {}, "", "EN", "fr", 1]) {
    assert.equal(Project.normalizeProject({settings: {language}}, "gift-id", previous).settings.language, "id");
  }
  assert.equal(Project.normalizeProject({settings: {language:"en"}}).schemaVersion, 3);
});
test("switching languages preserves every personal field and only changes exact built-in subtitles", () => {
  const project = Project.emptyProject("test-gift");
  project.identity.recipient = "  Nur <3  ";
  project.identity.sender = "Aldo";
  project.warmWish = {message: " Selamat ulang tahun!\nStay you. ", signature:"dari aku"};
  project.letter = {greeting:"Untukmu,", paragraphs:["  Dear you\n\nTetap bahagia  "], signoff:"Love,\nA"};
  project.gallery[0] = {id:"one",title:"Momen istimewa",story:"A story\nuntukmu",mediaUrl:"/assets/photo.webp",mediaType:"image"};
  project.music.tracks = [{title:"Lagu kita",artist:"Someone",audioUrl:"/assets/song.mp3"}];
  project.themeId = "nailong";
  const original = structuredClone(project);
  Project.changeLanguage(project, "en");
  assert.equal(project.identity.subtitle, Project.DEFAULT_SUBTITLES.en.home);
  assert.equal(project.galleryRoom.subtitle, Project.DEFAULT_SUBTITLES.en.gallery);
  Project.changeLanguage(project, "id");
  assert.deepEqual(project, original);
  project.identity.subtitle += " ";
  project.galleryRoom.subtitle = "Kumpulan foto milik Nur";
  const customized = structuredClone(project);
  Project.changeLanguage(project, "en");
  customized.settings.language = "en";
  assert.deepEqual(project, customized);
});
test("old four-room default subtitles upgrade to the visible five-room copy", () => {
  const upgradedId = Project.normalizeProject({identity:{subtitle:"Empat kejutan kecil yang dibuat khusus untukmu."},settings:{language:"id"}}, "legacy-id");
  const upgradedEn = Project.normalizeProject({identity:{subtitle:"Four little surprises made especially for you."},settings:{language:"en"}}, "legacy-en");
  const custom = Project.normalizeProject({identity:{subtitle:"Empat cerita dari aku untukmu."},settings:{language:"id"}}, "custom-id");
  assert.equal(upgradedId.identity.subtitle, Project.DEFAULT_SUBTITLES.id.home);
  assert.equal(upgradedEn.identity.subtitle, Project.DEFAULT_SUBTITLES.en.home);
  assert.equal(custom.identity.subtitle, "Empat cerita dari aku untukmu.");
});
test("dates and presets use the selected locale without mutating a stored message", () => {
  assert.match(Project.formatBirthdayDate("2030-01-01", "en-GB"), /January/);
  assert.match(Project.formatBirthdayDate("2030-01-01", "id-ID"), /Januari/);
  I18n.setLanguage("en");
  assert.match(I18n.t("preset.warm.simple"), /Happy birthday/);
  assert.equal(I18n.t("preset.letter.warm.0",{recipient:"<Nur>"}), "Dear <Nur>,");
  I18n.setLanguage("id");
  assert.match(I18n.t("preset.warm.simple"), /Selamat ulang tahun/);
});
test("birthday calendar parses local date parts and always builds a stable six-week grid", () => {
  const june = Project.birthdayCalendar("2004-06-04", "en-GB");
  assert.equal(june.daysInMonth, 30);
  assert.equal(june.firstWeekday, 2);
  assert.equal(june.cells.length, 42);
  assert.deepEqual(june.cells[5], {day: 4, isBirthday: true});
  assert.match(june.monthLabel, /June 2004/);

  const leapDay = Project.birthdayCalendar("2024-02-29", "id-ID");
  assert.equal(leapDay.daysInMonth, 29);
  assert.match(leapDay.formattedDate, /29 Februari 2024/);

  const sixRows = Project.birthdayCalendar("2020-08-31", "en-GB");
  assert.deepEqual(sixRows.cells[36], {day: 31, isBirthday: true});
  for (const invalid of ["", "2023-02-29", "2024-13-01", "04-06-2004"]) {
    assert.equal(Project.birthdayCalendar(invalid, "id-ID"), null);
  }
});
function saveHarness(saveStudio) {
  const source = read("studio/app.js");
  const start = source.indexOf("  async function performSaveDraft(");
  const end = source.indexOf("  function saveDraft(", start);
  const draft = Project.emptyProject("test-gift");
  draft.settings.language = "en";
  const warning = {hidden:true};
  const states = [];
  const context = vm.createContext({
    Project, I18n, t:I18n.t, draft, draftRevision:1, projectId:"test-gift",
    workerSupportsThemes:true,workerSupportsLanguage:true,hasUnpublishedChanges:true,saveTimer:null,
    api:{saveStudio}, window:{clearTimeout(){}}, readForm(){}, $(){return warning},
    updatePublishedResult(){},updateBackendThemeWarning(){},setSaveState(state,message){states.push({state,message})}
  });
  vm.runInContext(source.slice(start,end), context);
  return {context,warning,states,save:()=>context.performSaveDraft("draft")};
}
test("old Worker dropping language never reports a successful save", async () => {
  const h = saveHarness(async project => {
    const old = structuredClone(project); delete old.settings.language;
    return {project:old};
  });
  await assert.rejects(h.save(), error => error.i18nKey === "language.unsupported");
  assert.equal(h.warning.hidden, false);
  assert.equal(h.context.draft.settings.language, "en");
  assert.equal(h.states.at(-1).state, "error");
  assert.equal(h.states.some(state => state.state === "saved"), false);
});
test("a delayed save response cannot overwrite a new language, theme, or personal edit", async () => {
  let resolve; let submitted;
  const h = saveHarness(project => {submitted=project; return new Promise(done=>{resolve=done});});
  h.context.draft.themeId = "dubu-duu";
  const saved = h.save();
  h.context.draft.settings.language = "id";
  h.context.draft.themeId = "nailong";
  h.context.draft.warmWish.message = "New personal message";
  h.context.draftRevision++;
  assert.equal(submitted.settings.language,"en");
  resolve({project:submitted});
  await saved;
  assert.equal(h.context.draft.settings.language,"id");
  assert.equal(h.context.draft.themeId,"nailong");
  assert.equal(h.context.draft.warmWish.message,"New personal message");
});
