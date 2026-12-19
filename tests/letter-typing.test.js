"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Customization = require("../shared/gift-customization.js");
const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
// Run the actual rendering functions with a deterministic timer, including every frame.
const renderFunctions = source.slice(source.indexOf("  function escapeHtml("), source.indexOf("  function applyProject("));

function renderer(projectId, reducedMotion = false) {
  const frames = [];
  const output = { innerHTML: "" };
  Object.defineProperty(output, "textContent", { set(value) { frames.push(value); }, get() { return frames.at(-1); } });
  const nodes = { "#letter-copy": output, "#skip-typing": {}, "#finish-button": {} };
  let tick = null;
  const config = { identity: { recipient: "Ashaa", sender: "Velisha" }, letter: {
    greeting: 'Dear Ashaa, "my favorite person",',
    paragraphs: ["We're still here. I'm happy & I'll keep choosing you.", "Literal <img src=x onerror=alert(1)> and &#039; stay as written.\nHappy 9 Monthsary!"],
    signoff: "With love,\nVelisha"
  } };
  const sandbox = { config, projectId, reducedMotion, fullLetterText: "", fullLetterMarkup: "", typingTimer: null,
    $: selector => nodes[selector], t: (_key, params) => "Dear " + params.name,
    window: { GiftCustomization: Customization, clearInterval() { tick = null; }, setInterval(callback) { tick = callback; return 1; } }
  };
  vm.createContext(sandbox);vm.runInContext(renderFunctions, sandbox);
  return { sandbox, config, frames, nodes, output, tick() { assert.ok(tick); tick(); } };
}

test("Ashaa's animated letter uses the unchanged source text on every frame", () => {
  const r = renderer(Customization.PROJECT_ID);
  const original = structuredClone(r.config);
  const expected = [r.config.letter.greeting, ...r.config.letter.paragraphs, r.config.letter.signoff].join("\n\n");
  r.sandbox.buildLetter();r.sandbox.typeLetter();
  for (let i = 1; i <= expected.length; i++) { r.tick();assert.equal(r.frames.at(-1), expected.slice(0, i)); }
  assert.ok(r.frames.some(frame => frame.includes("We're still here.")));
  assert.equal(r.nodes["#skip-typing"].hidden, true);
  assert.equal(r.nodes["#finish-button"].hidden, false);
  assert.match(r.output.innerHTML, /<strong>Dear Ashaa, &quot;my favorite person&quot;,<\/strong>/);
  assert.match(r.output.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(r.output.innerHTML, /&amp;#039;/);
  assert.doesNotMatch(r.output.innerHTML, /<img/);
  assert.deepEqual(r.config, original);
});

test("skipping and reduced motion keep exactly the same escaped final letter", () => {
  const normal = renderer(Customization.PROJECT_ID);
  normal.sandbox.buildLetter();normal.sandbox.typeLetter();normal.tick();normal.nodes["#skip-typing"].onclick();
  const reduced = renderer(Customization.PROJECT_ID, true);
  reduced.sandbox.buildLetter();reduced.sandbox.typeLetter();
  assert.equal(normal.output.innerHTML, reduced.output.innerHTML);
  assert.deepEqual(reduced.frames, [""]);
  assert.equal(reduced.nodes["#finish-button"].hidden, false);
});

test("every project uses literal source text while preserving its existing final HTML", () => {
  for (const id of ["gift-birthday-control", "sample-demo", Customization.PROJECT_ID + "-copy"]) {
    const r = renderer(id);
    const original = structuredClone(r.config);
    const expected = [r.config.letter.greeting, ...r.config.letter.paragraphs, r.config.letter.signoff].join("\n\n");
    r.sandbox.buildLetter();const finalHtml = r.sandbox.fullLetterMarkup;
    r.sandbox.typeLetter();
    for (let i = 1; i <= expected.length; i++) { r.tick();assert.equal(r.frames.at(-1), expected.slice(0, i)); }
    assert.ok(r.frames.some(frame => frame.includes("We're still here.")));
    assert.equal(r.output.innerHTML, finalHtml);
    assert.deepEqual(r.config, original);
  }
});

test("legacy missing greeting, paragraphs and signoff retain their fallback text", () => {
  const r = renderer("gift-legacy");
  r.config.letter = { greeting: "", paragraphs: [], signoff: "" };
  const original = structuredClone(r.config);
  r.sandbox.buildLetter();r.sandbox.typeLetter();
  const expected = "Dear Ashaa\n\nVelisha";
  for (let i = 1; i <= expected.length; i++) { r.tick();assert.equal(r.frames.at(-1), expected.slice(0, i)); }
  assert.equal(r.output.innerHTML, "<strong>Dear Ashaa</strong>\n\n<em>Velisha</em>");
  assert.deepEqual(r.config, original);
});
