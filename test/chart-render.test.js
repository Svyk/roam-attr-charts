import assert from "node:assert/strict";
import test from "node:test";

import { renderChart } from "../src/chart/render.js";

class Node {
  constructor(tagName, doc) {
    this.tagName = tagName;
    this.ownerDocument = doc;
    this.attrs = {};
    this.children = [];
    this.parentNode = null;
    this.listeners = [];
    this.style = { setProperty() {} };
    this._text = "";
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
  }
  getAttribute(k) {
    return k in this.attrs ? this.attrs[k] : null;
  }
  appendChild(c) {
    if (c.parentNode) c.parentNode.removeChild(c);
    c.parentNode = this;
    this.children.push(c);
    return c;
  }
  removeChild(c) {
    this.children = this.children.filter((x) => x !== c);
    c.parentNode = null;
    return c;
  }
  get firstChild() {
    return this.children[0] || null;
  }
  set textContent(v) {
    this._text = String(v);
  }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join("");
  }
  addEventListener(type, fn) {
    this.listeners.push({ type, fn });
  }
  removeEventListener(type, fn) {
    this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn);
  }
  getBoundingClientRect() {
    return { left: 0, top: 0 };
  }
  fire(type, ev = {}) {
    for (const l of this.listeners.filter((x) => x.type === type)) l.fn({ target: this, ...ev });
  }
}

const doc = {
  createElement: (t) => new Node(t, doc),
  createElementNS: (_ns, t) => new Node(t, doc),
};

function walk(n, out = []) {
  out.push(n);
  n.children.forEach((c) => walk(c, out));
  return out;
}
const cls = (n) => (n.attrs.class || "").split(" ");
const byClass = (root, c) => walk(root).filter((n) => cls(n).includes(c));
const countListeners = (root) => walk(root).reduce((n, x) => n + x.listeners.length, 0);

function box(width = 400) {
  const c = new Node("div", doc);
  c.clientWidth = width;
  return c;
}

const DAY = 86400000;
const T0 = new Date(2026, 10, 1).getTime();
const mkSeries = (name, vals, extra = {}) => ({
  name,
  unit: "ms",
  missingPage: false,
  skipped: [],
  points: vals.map((value, i) => ({ t: new Date(2026, 10, 1 + i).getTime(), date: `d${i}`, value, raw: `${value} ms`, uid: `${name}-${i}`, pageUid: "p" })),
  ...extra,
});
const mkModel = (series) => ({ series, start: new Date(T0), end: new Date(T0 + 9 * DAY), error: null });
const spec = (kind, more = {}) => ({ kind, avg: null, stats: false, scale: null, range: { kind: "days", days: 10 }, ...more });
const theme = { dark: false, accent: ["#111", "#222", "#333", "#444"], grid: "g", muted: "m" };
const vals = [30, 35, 28, 40, 38, 33, 45, 41, 37, 39];

test("mark counts per kind", () => {
  const model = mkModel([mkSeries("HRV", vals)]);
  const count = (kind, more) => {
    const c = box();
    const h = renderChart(c, model, spec(kind, more), { theme });
    const root = c.children[0];
    const r = { line: byClass(root, "rac-line").length, area: byClass(root, "rac-area").length, dot: byClass(root, "rac-dot").length, bar: byClass(root, "rac-bar").length, avg: byClass(root, "rac-avg").length, pt: byClass(root, "rac-pt").length };
    h.destroy();
    return r;
  };
  assert.deepEqual(count("line"), { line: 1, area: 0, dot: 10, bar: 0, avg: 0, pt: 0 });
  assert.deepEqual(count("area"), { line: 1, area: 1, dot: 10, bar: 0, avg: 0, pt: 0 });
  assert.deepEqual(count("bar"), { line: 0, area: 0, dot: 0, bar: 10, avg: 0, pt: 0 });
  assert.deepEqual(count("dots"), { line: 0, area: 0, dot: 10, bar: 0, avg: 0, pt: 0 });
  assert.deepEqual(count("spark"), { line: 1, area: 0, dot: 0, bar: 0, avg: 0, pt: 10 });
  const avg = count("line", { avg: 3 });
  assert.equal(avg.avg, 1);
  const c = box();
  renderChart(c, model, spec("line", { avg: 3 }), { theme });
  assert.ok(byClass(c, "rac-dot").every((d) => cls(d).includes("rac-muted")));
});

test("no dots past 60 points", () => {
  const c = box();
  renderChart(c, mkModel([mkSeries("HRV", Array.from({ length: 61 }, (_, i) => i))]), spec("line"), { theme });
  assert.equal(byClass(c, "rac-dot").length, 0);
});

test("spark has last value, point titles and no listeners", () => {
  const c = box();
  renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("spark"), { theme });
  const root = c.children[0];
  assert.equal(countListeners(root), 0);
  assert.equal(byClass(root, "rac-last")[0].textContent, "39 ms");
  const pt = byClass(root, "rac-pt")[0];
  assert.match(pt.children[0].textContent, /Nov 1, 2026 · 30 ms/);
});

test("non-spark attaches only pointermove, pointerleave, click on the root", () => {
  const c = box();
  renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme });
  const root = c.children[0];
  assert.deepEqual(root.listeners.map((l) => l.type).sort(), ["click", "pointerleave", "pointermove"]);
  assert.equal(countListeners(root), 3);
});

test("states: loading, empty, single, skipped, missing, error", () => {
  const c = box();
  const h = renderChart(c, null, spec("line"), { theme });
  const loading = byClass(c, "rac-loading");
  assert.equal(loading.length, 1);
  assert.equal(loading[0].attrs.height, "160");
  assert.equal(byClass(c, "rac-line").length, 0);

  h.update(mkModel([mkSeries("HRV", [])]));
  assert.equal(c.textContent, "HRV · no values in last 10d");

  h.update(mkModel([mkSeries("HRV", [28.3])]));
  assert.equal(c.textContent, "HRV 28.3 ms (Nov 1)");

  h.update(mkModel([mkSeries("HRV", vals, { skipped: [{ raw: "pending", uid: "a" }, { raw: "n/a", uid: "b" }] })]));
  const sk = byClass(c, "rac-skipped")[0];
  assert.equal(sk.textContent, "2 skipped");
  assert.equal(sk.attrs.title, "pending\nn/a");

  h.update(mkModel([mkSeries("HRV", [], { missingPage: true })]));
  assert.equal(c.textContent, "plot: no page [[HRV]]");

  const err = console.error;
  console.error = () => {};
  h.update({ series: [], start: null, end: new Date(), error: "boom" });
  console.error = err;
  assert.equal(c.textContent, "plot: error");
  assert.equal(byClass(c, "rac-state")[0].attrs.title, "boom");
});

test("update never throws on a malformed model", () => {
  const c = box();
  const h = renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme });
  const err = console.error;
  console.error = () => {};
  assert.doesNotThrow(() => h.update({ series: [null], end: null, start: null }));
  console.error = err;
  assert.equal(c.textContent, "plot: error");
});

test("stats line", () => {
  const c = box();
  renderChart(c, mkModel([mkSeries("HRV", [10, 20, 30])]), spec("line", { stats: true }), { theme });
  assert.equal(byClass(c, "rac-stat")[0].textContent, "HRV min 10 · avg 20.0 · max 30 · n 3");
});

test("legend toggles a series and persists across update", () => {
  const model = mkModel([mkSeries("HRV", vals), mkSeries("RHR", vals.map((v) => v + 20), { unit: "bpm" })]);
  const c = box();
  const h = renderChart(c, model, spec("line"), { theme });
  const root = c.children[0];
  assert.equal(byClass(root, "rac-line").length, 2);
  assert.equal(byClass(root, "rac-leg").length, 2);
  const name = walk(root).find((n) => n.attrs["data-rac-series"] === "1" && n.tagName === "span" && n.textContent === "RHR");
  root.fire("click", { target: name, clientX: 0, clientY: 0 });
  assert.equal(byClass(root, "rac-line").length, 1);
  assert.ok(cls(byClass(root, "rac-leg")[1]).includes("rac-off"));
  h.update(model);
  assert.equal(byClass(root, "rac-line").length, 1);
  const again = walk(root).find((n) => n.attrs["data-rac-series"] === "1" && n.tagName === "span");
  root.fire("click", { target: again });
  assert.equal(byClass(root, "rac-line").length, 2);
});

test("own scale labels use series colors", () => {
  const model = mkModel([mkSeries("HRV", vals), mkSeries("RHR", vals.map((v) => v + 20), { unit: "bpm" })]);
  const c = box();
  renderChart(c, model, spec("line"), { theme });
  const axis = byClass(c, "rac-axis");
  assert.ok(axis.some((n) => cls(n).includes("rac-s0")) && axis.some((n) => cls(n).includes("rac-s1")));
});

test("hover snaps to nearest date and readout lists every series", () => {
  const model = mkModel([mkSeries("HRV", vals), mkSeries("RHR", vals.map((v) => v + 20), { unit: "bpm" })]);
  const c = box(400);
  renderChart(c, model, spec("line"), { theme });
  const root = c.children[0];
  const x = 40 + (316 / 9) * 2 + 3;
  root.fire("pointermove", { clientX: x, clientY: 50 });
  const ro = byClass(root, "rac-readout")[0];
  assert.equal(ro.textContent, "Nov 3 · HRV 28 ms · RHR 48 bpm");
  assert.equal(ro.style.display, "block");
  const cross = byClass(root, "rac-cross")[0];
  assert.equal(cross.attrs.visibility, "visible");
  root.fire("pointerleave", {});
  assert.equal(ro.style.display, "none");
  assert.equal(cross.attrs.visibility, "hidden");
});

test("click anywhere in the plot opens the hovered point, shift opens main", () => {
  const model = mkModel([mkSeries("HRV", vals), mkSeries("RHR", vals.map((v) => v + 20), { unit: "bpm" })]);
  const c = box(400);
  const opened = [];
  let refreshed = 0;
  renderChart(c, model, spec("line"), { theme, onOpen: (uid, o) => opened.push([uid, o]), onRefresh: () => refreshed++ });
  const root = c.children[0];
  const x = 40 + (316 / 9) * 3 + 2;
  root.fire("click", { clientX: x, clientY: 30, shiftKey: false });
  root.fire("click", { clientX: x, clientY: 120, shiftKey: true });
  assert.deepEqual(opened, [["HRV-3", { main: false }], ["HRV-3", { main: true }]]);
  root.fire("click", { clientX: 5, clientY: 30 });
  root.fire("click", { clientX: x, clientY: 158 });
  assert.equal(opened.length, 2);
  assert.equal(refreshed, 0);
});

test("click uses the first visible series with a point on that date", () => {
  const model = mkModel([mkSeries("HRV", vals), mkSeries("RHR", vals.map((v) => v + 20), { unit: "bpm" })]);
  const c = box(400);
  const opened = [];
  renderChart(c, model, spec("line"), { theme, onOpen: (uid) => opened.push(uid) });
  const root = c.children[0];
  const name = walk(root).find((n) => n.attrs["data-rac-series"] === "0" && n.tagName === "span" && n.textContent === "HRV");
  root.fire("click", { target: name });
  root.fire("click", { clientX: 40 + (316 / 9) * 3, clientY: 30 });
  assert.deepEqual(opened, ["RHR-3"]);
});

test("line breaks at data gaps", () => {
  const model = mkModel([mkSeries("HRV", vals)]);
  model.series[0].points = model.series[0].points.filter((_, i) => i !== 4 && i !== 5 && i !== 6);
  const c = box();
  renderChart(c, model, spec("area"), { theme });
  const line = byClass(c, "rac-line")[0].attrs.d;
  assert.equal(line.split("M").length - 1, 2);
  assert.equal(byClass(c, "rac-area")[0].attrs.d.split("M").length - 1, 2);
});

test("stats and last value use series precision", () => {
  const c = box();
  renderChart(c, mkModel([mkSeries("HRV", [24.3, 30.25, 48.2])]), spec("line", { stats: true }), { theme });
  assert.equal(byClass(c, "rac-stat")[0].textContent, "HRV min 24.30 · avg 34.25 · max 48.20 · n 3");
  assert.equal(byClass(c, "rac-last")[0].textContent, "48.20 ms");
});

test("destroy empties the container and removes listeners and observer", () => {
  const made = [];
  globalThis.ResizeObserver = class {
    constructor(fn) {
      this.fn = fn;
      this.disconnected = false;
      made.push(this);
    }
    observe() {}
    disconnect() {
      this.disconnected = true;
    }
  };
  try {
    const c = box();
    const h = renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme });
    const root = c.children[0];
    assert.equal(made.length, 1);
    h.destroy();
    h.destroy();
    assert.equal(c.children.length, 0);
    assert.equal(countListeners(root), 0);
    assert.equal(made[0].disconnected, true);
  } finally {
    delete globalThis.ResizeObserver;
  }
});

test("resize redraws only when width changes", () => {
  let observer;
  globalThis.ResizeObserver = class {
    constructor(fn) {
      observer = fn;
    }
    observe() {}
    disconnect() {}
  };
  try {
    const c = box(400);
    renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme });
    assert.equal(c.children[0].children[0].attrs.width, "400");
    c.clientWidth = 250;
    observer();
    assert.equal(c.children[0].children[0].attrs.width, "250");
  } finally {
    delete globalThis.ResizeObserver;
  }
});

test("dark theme sets the modifier class", () => {
  const c = box();
  renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme: { ...theme, dark: true } });
  assert.ok(cls(c.children[0]).includes("rac-dark"));
});
