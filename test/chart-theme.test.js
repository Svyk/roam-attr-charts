import assert from "node:assert/strict";
import test from "node:test";

import { resolveTheme } from "../src/chart/theme.js";

function cls(list = []) {
  const s = new Set(list);
  return { contains: (c) => s.has(c) };
}

function world({ html = [], body = [], colors = {} } = {}) {
  const htmlEl = { classList: cls(html), parentElement: null };
  const bodyEl = { classList: cls(body), parentElement: htmlEl };
  const doc = {
    documentElement: htmlEl,
    body: bodyEl,
    defaultView: { getComputedStyle: (el) => ({ backgroundColor: colors[el.id] || "rgba(0, 0, 0, 0)" }) },
  };
  const mk = (id, parent) => ({ id, classList: cls(), parentElement: parent, ownerDocument: doc });
  bodyEl.id = "body";
  bodyEl.ownerDocument = doc;
  htmlEl.id = "html";
  htmlEl.ownerDocument = doc;
  const mid = mk("mid", bodyEl);
  const leaf = mk("leaf", mid);
  return { doc, bodyEl, mid, leaf };
}

test("each dark marker wins", () => {
  for (const [html, body] of [[["bp3-dark"], []], [[], ["rm-dark-theme"]], [[], ["roam-body", "dark"]], [[], ["bt-theme-dark"]]]) {
    assert.equal(resolveTheme(world({ html, body }).leaf).dark, true);
  }
  assert.equal(resolveTheme(world({ body: ["roam-body"] }).leaf).dark, false);
});

test("marker beats a light measured background", () => {
  const w = world({ html: ["bp3-dark"], colors: { body: "rgb(255, 255, 255)" } });
  assert.equal(resolveTheme(w.leaf).dark, true);
});

test("luminance of the first opaque ancestor decides, transparent ones are skipped", () => {
  const dark = world({ colors: { mid: "rgba(0,0,0,0)", body: "rgb(30, 30, 30)" } });
  assert.equal(resolveTheme(dark.leaf).dark, true);
  const light = world({ colors: { body: "rgb(250, 250, 250)" } });
  assert.equal(resolveTheme(light.leaf).dark, false);
  const nearest = world({ colors: { mid: "rgb(255,255,255)", body: "rgb(0,0,0)" } });
  assert.equal(resolveTheme(nearest.leaf).dark, false);
});

test("falls back to light and returns four accents", () => {
  const t = resolveTheme(world().leaf);
  assert.equal(t.dark, false);
  assert.equal(t.accent.length, 4);
  assert.ok(t.grid && t.muted);
  assert.notDeepEqual(resolveTheme(world({ html: ["bp3-dark"] }).leaf).accent, t.accent);
});
