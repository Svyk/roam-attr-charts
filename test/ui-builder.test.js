import assert from "node:assert/strict";
import test, { mock } from "node:test";

import { renderBuilder } from "../src/ui/builder.js";
import { createBuilderDom, flush } from "./helpers/fake-dom-builder.js";

const SPEC = {
  attrs: ["Weight", "Sleep"],
  range: { kind: "days", days: 30 },
  kind: "line",
  num: 1,
  avg: null,
  pages: "daily",
  inPrefix: null,
  stats: false,
  scale: null,
};
const EMPTY = { ...SPEC, attrs: [] };
const ATTRS = [
  { name: "Weight", count: 120 },
  { name: "weight", count: 3 },
  { name: "Sleep", count: 90 },
  { name: "Steps", count: 80 },
  ...Array.from({ length: 10 }, (_, i) => ({ name: `Wxtra ${i}`, count: 10 - i })),
];

function setup(over = {}) {
  const d = createBuilderDom();
  const container = d.doc.createElement("div");
  d.doc.body.appendChild(container);
  const calls = { done: [], cancel: 0, serialize: [], render: [], destroyed: 0, load: [] };
  const opts = {
    spec: SPEC,
    theme: { dark: false },
    listAttrs: () => Promise.resolve(ATTRS),
    loadPreview: (s) => { calls.load.push(s); return Promise.resolve({ for: s }); },
    renderPreview: (el, model, s) => { calls.render.push({ el, model, s }); return { destroy() { calls.destroyed += 1; } }; },
    serialize: (s) => { calls.serialize.push(s); return `${s.attrs.join(", ")} ${s.kind}`; },
    onDone: (s) => { calls.done.push(s); },
    onCancel: () => { calls.cancel += 1; },
    ...over,
  };
  const api = renderBuilder(container, opts);
  const root = d.one(container, ".rac-builder");
  const q = (sel) => d.one(root, sel);
  const qa = (sel) => d.all(root, sel);
  const input = q(".rac-b-input");
  return { d, container, calls, api, root, q, qa, input, opts };
}

const chipNames = (s) => s.qa(".rac-b-chiptext").map((c) => c.textContent);
const segSelected = (s, label) => {
  const group = s.qa(".rac-b-seg").find((g) => g.getAttribute("aria-label") === label);
  return group.children.filter((b) => b.classList.contains("rac-on")).map((b) => b.textContent);
};
const itemNames = (s) => s.qa(".rac-b-itemname").map((n) => n.textContent);
const macroText = (s) => s.q(".rac-b-macro").textContent;
const sel = (s, id) => s.qa("select").find((x) => x.getAttribute("id") === id);
const lastSpec = (s) => s.calls.serialize[s.calls.serialize.length - 1];

test.beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
test.afterEach(() => mock.timers.reset());

test("initial state from a full spec", () => {
  const s = setup({ spec: { ...SPEC, avg: 14, stats: true, num: 2, pages: "all", scale: "own" } });
  assert.ok(s.root.classList.contains("rac-builder"));
  assert.ok(!s.root.classList.contains("rac-dark"));
  assert.deepEqual(chipNames(s), ["Weight", "Sleep"]);
  assert.deepEqual(segSelected(s, "Range"), ["30d"]);
  assert.deepEqual(segSelected(s, "Type"), ["Line"]);
  assert.equal(sel(s, "rac-b-avg").value, "14");
  assert.equal(sel(s, "rac-b-num").value, "2");
  assert.equal(sel(s, "rac-b-pages").value, "all");
  assert.equal(sel(s, "rac-b-scale").value, "own");
  assert.equal(s.q(".rac-b-stats").checked, true);
  assert.equal(macroText(s), "{{plot: Weight, Sleep line}}");
  assert.equal(s.q(".rac-b-done").disabled, false);
  assert.equal(s.q(".rac-b-hint").hidden, true);
});

test("dark theme adds rac-dark", () => {
  const s = setup({ theme: { dark: true } });
  assert.ok(s.root.classList.contains("rac-dark"));
});

test("empty spec shows the hint and disables Done", () => {
  const s = setup({ spec: EMPTY });
  assert.equal(s.q(".rac-b-hint").textContent, "Pick an attribute to plot");
  assert.equal(s.q(".rac-b-hint").hidden, false);
  assert.equal(s.q(".rac-b-done").disabled, true);
  assert.equal(s.calls.serialize.length, 0);
});

test("typing filters, limits to 8, shows counts, hides chosen names", async () => {
  const s = setup({ spec: EMPTY });
  s.d.fire(s.input, "focus");
  assert.equal(s.q(".rac-b-list").textContent, "Loading attributes…");
  await flush();
  assert.equal(itemNames(s).length, 8);
  s.d.type(s.input, "wei");
  assert.deepEqual(itemNames(s), ["Weight", "weight"]);
  assert.deepEqual(s.qa(".rac-b-itemcount").map((n) => n.textContent), ["120", "3"]);
  s.d.type(s.input, "x");
  assert.equal(itemNames(s).length, 8);
  assert.ok(itemNames(s).every((n) => n.toLowerCase().includes("x")));
});

test("listAttrs is called once", async () => {
  let n = 0;
  const s = setup({ spec: EMPTY, listAttrs: () => { n += 1; return Promise.resolve(ATTRS); } });
  s.d.fire(s.input, "focus");
  s.d.type(s.input, "s");
  s.d.fire(s.input, "focus");
  await flush();
  assert.equal(n, 1);
});

test("an attribute already chosen is not offered; names compare exactly", async () => {
  const s = setup({ spec: { ...EMPTY, attrs: ["Weight"] } });
  s.d.fire(s.input, "focus");
  await flush();
  s.d.type(s.input, "weight");
  assert.deepEqual(itemNames(s), ["weight"]);
});

test("Enter adds the highlighted name; Down moves the highlight", async () => {
  const s = setup({ spec: EMPTY });
  s.d.fire(s.input, "focus");
  await flush();
  s.d.type(s.input, "wei");
  const down = s.d.key(s.input, "ArrowDown");
  assert.equal(down.defaultPrevented, true);
  assert.deepEqual(s.qa(".rac-hl").map((n) => n.textContent), ["weight3"]);
  const enter = s.d.key(s.input, "Enter");
  assert.equal(enter.defaultPrevented, true);
  assert.deepEqual(chipNames(s), ["weight"]);
  assert.equal(s.input.value, "");
});

test("typed free text is added when no match", async () => {
  const s = setup({ spec: EMPTY });
  s.d.fire(s.input, "focus");
  await flush();
  s.d.type(s.input, "Brand New");
  s.d.key(s.input, "Enter");
  assert.deepEqual(chipNames(s), ["Brand New"]);
});

test("clicking a list item adds it", async () => {
  const s = setup({ spec: EMPTY });
  s.d.fire(s.input, "focus");
  await flush();
  s.d.fire(s.qa(".rac-b-item")[2], "click");
  assert.deepEqual(chipNames(s), ["Sleep"]);
});

test("Escape closes the list", async () => {
  const s = setup({ spec: EMPTY });
  s.d.fire(s.input, "focus");
  await flush();
  assert.equal(s.q(".rac-b-list").hidden, false);
  s.d.key(s.input, "Escape");
  assert.equal(s.q(".rac-b-list").hidden, true);
});

test("Backspace in an empty input removes the last chip; with text it does not", () => {
  const s = setup();
  s.input.value = "x";
  s.d.key(s.input, "Backspace");
  assert.deepEqual(chipNames(s), ["Weight", "Sleep"]);
  s.input.value = "";
  s.d.key(s.input, "Backspace");
  assert.deepEqual(chipNames(s), ["Weight"]);
});

test("chip remove button removes that attribute", () => {
  const s = setup();
  s.d.fire(s.qa(".rac-b-chipx")[0], "click");
  assert.deepEqual(chipNames(s), ["Sleep"]);
  assert.deepEqual(lastSpec(s).attrs, ["Sleep"]);
});

test("maximum 4 hides the input", () => {
  const s = setup({ spec: { ...SPEC, attrs: ["a", "b", "c"] } });
  assert.equal(s.input.hidden, false);
  s.input.value = "d";
  s.d.key(s.input, "Enter");
  assert.deepEqual(chipNames(s), ["a", "b", "c", "d"]);
  assert.equal(s.input.hidden, true);
  s.d.fire(s.qa(".rac-b-chipx")[0], "click");
  assert.equal(s.input.hidden, false);
});

test("listAttrs rejection shows a message and typed names still work", async () => {
  const s = setup({ spec: EMPTY, listAttrs: () => Promise.reject(new Error("nope")) });
  s.d.fire(s.input, "focus");
  await flush();
  assert.equal(s.q(".rac-b-list").textContent, "Could not list attributes");
  s.d.type(s.input, "Mood");
  s.d.key(s.input, "Enter");
  assert.deepEqual(chipNames(s), ["Mood"]);
});

test("range presets and a non-preset range", () => {
  const s = setup();
  const group = s.qa(".rac-b-seg").find((g) => g.getAttribute("aria-label") === "Range");
  assert.deepEqual(group.children.map((b) => b.textContent), ["7d", "30d", "90d", "6m", "1y", "All"]);
  for (const [text, range] of [
    ["6m", { kind: "days", days: 180 }],
    ["1y", { kind: "days", days: 365 }],
    ["7d", { kind: "days", days: 7 }],
    ["All", { kind: "all" }],
  ]) {
    s.d.fire(group.children.find((b) => b.textContent === text), "click");
    assert.deepEqual(lastSpec(s).range, range);
    assert.deepEqual(segSelected(s, "Range"), [text]);
  }
  const odd = setup({ spec: { ...SPEC, range: { kind: "days", days: 45 } } });
  assert.deepEqual(segSelected(odd, "Range"), ["45d"]);
  const g2 = odd.qa(".rac-b-seg").find((g) => g.getAttribute("aria-label") === "Range");
  assert.equal(g2.children.length, 7);
  odd.d.fire(g2.children.find((b) => b.textContent === "90d"), "click");
  assert.deepEqual(segSelected(odd, "Range"), ["90d"]);
  assert.equal(g2.children.length, 6);
});

test("type change", () => {
  const s = setup();
  const group = s.qa(".rac-b-seg").find((g) => g.getAttribute("aria-label") === "Type");
  assert.deepEqual(group.children.map((b) => b.textContent), ["Spark", "Line", "Area", "Bar", "Dots"]);
  s.d.fire(group.children[3], "click");
  assert.equal(lastSpec(s).kind, "bar");
  assert.deepEqual(segSelected(s, "Type"), ["Bar"]);
  assert.equal(macroText(s), "{{plot: Weight, Sleep bar}}");
});

test("each option changes the spec passed to serialize", () => {
  const s = setup();
  const change = (id, value) => { sel(s, id).value = value; s.d.fire(sel(s, id), "change"); };
  change("rac-b-avg", "7");
  assert.equal(lastSpec(s).avg, 7);
  change("rac-b-avg", "");
  assert.equal(lastSpec(s).avg, null);
  s.q(".rac-b-stats").checked = true;
  s.d.fire(s.q(".rac-b-stats"), "change");
  assert.equal(lastSpec(s).stats, true);
  change("rac-b-num", "3");
  assert.equal(lastSpec(s).num, 3);
  change("rac-b-pages", "all");
  assert.equal(lastSpec(s).pages, "all");
  change("rac-b-scale", "shared");
  assert.equal(lastSpec(s).scale, "shared");
  change("rac-b-scale", "");
  assert.equal(lastSpec(s).scale, null);
});

test("a non-listed average is added to the list", () => {
  const s = setup({ spec: { ...SPEC, avg: 10 } });
  const sl = sel(s, "rac-b-avg");
  assert.equal(sl.value, "10");
  assert.deepEqual(sl.children.map((o) => o.getAttribute("value")), ["", "7", "14", "30", "10"]);
});

test("Scale select only with 2+ attributes", () => {
  const s = setup({ spec: { ...SPEC, attrs: ["Weight"] } });
  const wrap = () => sel(s, "rac-b-scale").parentNode;
  assert.equal(wrap().hidden, true);
  s.input.value = "Sleep";
  s.d.key(s.input, "Enter");
  assert.equal(wrap().hidden, false);
  s.d.fire(s.qa(".rac-b-chipx")[1], "click");
  assert.equal(wrap().hidden, true);
});

test("inPrefix is carried through and the spec passed in is not mutated", () => {
  const given = { ...SPEC, attrs: ["Weight"], pages: "all", inPrefix: "Receipts/" };
  const frozen = JSON.stringify(given);
  const s = setup({ spec: given });
  s.d.fire(s.qa(".rac-b-seg")[1].children[3], "click");
  s.d.fire(s.q(".rac-b-done"), "click");
  assert.equal(s.calls.done[0].inPrefix, "Receipts/");
  assert.equal(s.calls.done[0].kind, "bar");
  assert.notEqual(s.calls.done[0], given);
  assert.equal(JSON.stringify(given), frozen);
  assert.equal(sel(s, "rac-b-pages").disabled, true);
});

test("preview is debounced and a stale result is dropped", async () => {
  let resolveFirst;
  let n = 0;
  const s = setup({
    loadPreview: (sp) => {
      n += 1;
      if (n === 1) return new Promise((r) => { resolveFirst = () => r({ id: "first", sp }); });
      return Promise.resolve({ id: "second", sp });
    },
  });
  assert.equal(s.calls.render.length, 0);
  mock.timers.tick(149);
  assert.equal(n, 0);
  mock.timers.tick(1);
  assert.equal(n, 1);
  s.d.fire(s.qa(".rac-b-seg")[1].children[3], "click");
  mock.timers.tick(150);
  assert.equal(n, 2);
  await flush();
  resolveFirst();
  await flush();
  assert.equal(s.calls.render.length, 1);
  assert.equal(s.calls.render[0].model.id, "second");
  assert.equal(s.calls.render[0].s.kind, "bar");
  assert.equal(s.calls.render[0].el.parentNode.getAttribute("class"), "rac-b-preview");
});

test("several quick changes load the preview once; the previous preview is destroyed", async () => {
  const s = setup();
  mock.timers.tick(150);
  await flush();
  assert.equal(s.calls.render.length, 1);
  const group = s.qa(".rac-b-seg")[1];
  s.d.fire(group.children[0], "click");
  s.d.fire(group.children[2], "click");
  mock.timers.tick(150);
  await flush();
  assert.equal(s.calls.load.length, 2);
  assert.equal(s.calls.render.length, 2);
  assert.equal(s.calls.destroyed, 1);
});

test("removing every attribute destroys the preview and shows the hint", async () => {
  const s = setup({ spec: { ...SPEC, attrs: ["Weight"] } });
  mock.timers.tick(150);
  await flush();
  s.d.fire(s.qa(".rac-b-chipx")[0], "click");
  assert.equal(s.calls.destroyed, 1);
  assert.equal(s.q(".rac-b-hint").hidden, false);
  mock.timers.tick(500);
  assert.equal(s.calls.load.length, 1);
});

test("Done passes the spec; pending disables both buttons; resolves back", async () => {
  let finish;
  const s = setup({ onDone: (sp) => new Promise((r) => { finish = r; s.calls.done.push(sp); }) });
  s.d.fire(s.q(".rac-b-done"), "click");
  assert.deepEqual(s.calls.done[0], SPEC);
  assert.equal(s.q(".rac-b-done").disabled, true);
  assert.equal(s.q(".rac-b-cancel").disabled, true);
  s.d.fire(s.q(".rac-b-done"), "click");
  assert.equal(s.calls.done.length, 1);
  finish();
  await flush();
  assert.equal(s.q(".rac-b-done").disabled, false);
  assert.equal(s.q(".rac-b-cancel").disabled, false);
  assert.equal(s.q(".rac-b-error").hidden, true);
});

test("Done rejection shows .rac-b-error", async () => {
  const s = setup({ onDone: () => Promise.reject(new Error("the block changed; reopen the builder")) });
  s.d.fire(s.q(".rac-b-done"), "click");
  await flush();
  assert.equal(s.q(".rac-b-error").textContent, "the block changed; reopen the builder");
  assert.equal(s.q(".rac-b-error").hidden, false);
  assert.equal(s.q(".rac-b-done").disabled, false);
});

test("Cancel calls onCancel", () => {
  const s = setup();
  s.d.fire(s.q(".rac-b-cancel"), "click");
  assert.equal(s.calls.cancel, 1);
});

test("key and pointer events do not reach an ancestor listener", () => {
  const s = setup();
  const seen = [];
  const types = ["mousedown", "mouseup", "pointerdown", "pointerup", "click", "dblclick", "keydown", "keyup", "keypress", "beforeinput", "input", "paste", "copy", "cut"];
  for (const t of types) s.container.addEventListener(t, () => seen.push(t));
  for (const t of types) {
    const e = s.d.fire(s.input, t, { key: "a" });
    assert.equal(e.defaultPrevented, false);
  }
  s.d.fire(s.qa(".rac-b-seg")[0].children[0], "click");
  assert.deepEqual(seen, []);
  const outside = s.d.fire(s.container, "click");
  assert.equal(outside.stopped, false);
  assert.deepEqual(seen, ["click"]);
});

test("destroy leaves the container empty, no listeners, no timer", async () => {
  const s = setup();
  const before = s.container.listeners.length;
  s.api.destroy();
  assert.equal(s.container.children.length, 0);
  assert.equal(s.d.countListeners(s.root), 0);
  assert.equal(s.container.listeners.length, before);
  mock.timers.tick(1000);
  await flush();
  assert.equal(s.calls.load.length, 0);
  s.api.destroy();
});

test("destroy destroys the drawn preview", async () => {
  const s = setup();
  mock.timers.tick(150);
  await flush();
  s.api.destroy();
  assert.equal(s.calls.destroyed, 1);
});

test("destroy while a preview load is pending draws nothing", async () => {
  let resolve;
  const s = setup({ loadPreview: () => new Promise((r) => { resolve = r; }) });
  mock.timers.tick(150);
  s.api.destroy();
  resolve({});
  await flush();
  assert.equal(s.calls.render.length, 0);
});

test("loadPreview rejection shows a message", async () => {
  const s = setup({ loadPreview: () => Promise.reject(new Error("x")) });
  mock.timers.tick(150);
  await flush();
  assert.match(s.q(".rac-b-chart").textContent, /Could not load preview/);
});

test("picking an attribute closes the list so the rows under it stay clickable", async () => {
  const s = setup({ spec: EMPTY });
  s.d.fire(s.input, "focus");
  await flush();
  assert.ok(s.qa(".rac-b-item").length > 0);
  s.d.key(s.input, "Enter");
  assert.equal(s.qa(".rac-b-item").length, 0);
  s.d.type(s.input, "st");
  assert.ok(s.qa(".rac-b-item").length > 0);
  s.d.fire(s.qa(".rac-b-item")[0], "click");
  assert.equal(s.qa(".rac-b-item").length, 0);
});

test("blur closes the list and a press inside the list does not steal focus", async () => {
  const s = setup({ spec: EMPTY });
  s.d.fire(s.input, "focus");
  await flush();
  const list = s.q(".rac-b-list");
  const press = s.d.fire(list, "mousedown");
  assert.equal(press.defaultPrevented, true);
  s.d.fire(s.input, "blur", { relatedTarget: null });
  assert.equal(s.qa(".rac-b-item").length, 0);
});

test("a Cancel click stops at the button, even though Cancel tears the builder down", () => {
  const s = setup({ onCancel: () => s.api.destroy() });
  const cancel = s.q(".rac-b-cancel");
  const e = s.d.fire(cancel, "click");
  assert.equal(e.stopped, true);
});
