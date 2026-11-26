import assert from "node:assert/strict";
import test from "node:test";

import { renderChart } from "../src/chart/render.js";
import { createChartDom } from "./helpers/fake-dom-chart.js";

const { doc, walk, cls, byClass, countListeners, box } = createChartDom();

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

test("spark has last value, point titles and only click-shield listeners", () => {
  const c = box();
  renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("spark"), { theme });
  const root = c.children[0];
  assert.deepEqual(root.listeners.map((l) => l.type).sort(), ["click", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerup"]);
  assert.equal(byClass(root, "rac-last")[0].textContent, "39 ms");
  const pt = byClass(root, "rac-pt")[0];
  assert.match(pt.children[0].textContent, /Nov 1, 2026 · 30 ms/);
});

test("non-spark attaches pointer, click and shield listeners on the root only", () => {
  const c = box();
  renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme });
  const root = c.children[0];
  assert.deepEqual(root.listeners.map((l) => l.type).sort(), ["click", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerleave", "pointermove", "pointerup"]);
  assert.equal(countListeners(root), 8);
  assert.equal(doc.listeners.length, 0);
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

const two = () => mkModel([mkSeries("HRV", vals), mkSeries("RHR", vals.map((v) => v + 20), { unit: "bpm" })]);
const xTwo = (i, d = 2) => 40 + (316 / 9) * i + d;
const note = (uid, text, time = 1) => ({ uid: `r-${uid}`, text, time });
const shield = ["mousedown", "mouseup", "pointerdown", "pointerup", "click", "dblclick"];

test("toolbar buttons call their callbacks and are absent without them", () => {
  const c = box();
  const calls = [];
  renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme, onEdit: () => calls.push("edit"), onEditText: () => calls.push("text"), onRefresh: () => calls.push("refresh") });
  const root = c.children[0];
  const btns = byClass(root, "rac-tool");
  assert.deepEqual(btns.map((b) => b.attrs["aria-label"]), ["Edit chart", "Edit text", "Refresh"]);
  assert.ok(btns.every((b) => b.attrs.type === "button" && b.attrs.title === b.attrs["aria-label"]));
  btns.forEach((b) => b.fire("click", {}));
  assert.deepEqual(calls, ["edit", "text", "refresh"]);

  const d = box();
  renderChart(d, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme, onRefresh: () => {} });
  assert.deepEqual(byClass(d, "rac-tool").map((b) => b.attrs["aria-label"]), ["Refresh"]);
  const e = box();
  renderChart(e, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme });
  assert.equal(byClass(e, "rac-tools").length, 0);
});

test("toolbar survives update and error states", () => {
  const c = box();
  const h = renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme, onEdit: () => {} });
  h.update(mkModel([mkSeries("HRV", vals)]));
  assert.equal(byClass(c, "rac-tools").length, 1);
  const err = console.error;
  console.error = () => {};
  h.update({ series: [], start: null, end: new Date(), error: "boom" });
  console.error = err;
  assert.equal(byClass(c, "rac-tools").length, 1);
});

test("spark gets one small Edit chart button after its value", () => {
  const c = box();
  let n = 0;
  renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("spark"), { theme, onEdit: () => n++, onRefresh: () => {} });
  const root = c.children[0];
  assert.equal(byClass(root, "rac-tools").length, 0);
  const btns = byClass(root, "rac-tool");
  assert.equal(btns.length, 1);
  assert.equal(btns[0].attrs["aria-label"], "Edit chart");
  assert.equal(root.children.indexOf(btns[0]), root.children.indexOf(byClass(root, "rac-last")[0]) + 1);
  btns[0].fire("click", {});
  assert.equal(n, 1);
  assert.equal(byClass(root, "rac-note").length, 0);
});

test("comment marks appear only for commented uids, per kind", () => {
  const comments = new Map([["HRV-2", [note("a", "x")]], ["HRV-5", [note("b", "y")]], ["RHR-1", []]]);
  const count = (kind, map = comments) => {
    const c = box();
    renderChart(c, mkModel([mkSeries("HRV", vals)]), spec(kind), { theme, comments: map });
    return byClass(c, "rac-note");
  };
  for (const kind of ["line", "area", "dots"]) {
    const m = count(kind);
    assert.equal(m.length, 2, kind);
    assert.ok(m.every((n) => n.tagName === "circle" && n.attrs.r === "5" && cls(n).includes("rac-s0")));
  }
  const bars = count("bar");
  assert.equal(bars.length, 2);
  assert.ok(bars.every((n) => n.attrs.r === "3"));
  assert.equal(count("line", new Map()).length, 0);
  assert.equal(count("spark").length, 0);
});

test("bar mark sits 6px above its bar", () => {
  const c = box();
  renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("bar"), { theme, comments: new Map([["HRV-3", [note("a", "x")]]]) });
  const bar = byClass(c, "rac-bar")[3];
  const mark = byClass(c, "rac-note")[0];
  assert.equal(Number(mark.attrs.cy), Number(bar.attrs.y) - 6);
  assert.equal(Number(mark.attrs.cx), Number(bar.attrs.x) + Number(bar.attrs.width) / 2);
});

test("setComments redraws marks", () => {
  const c = box();
  const h = renderChart(c, mkModel([mkSeries("HRV", vals)]), spec("line"), { theme });
  assert.equal(byClass(c, "rac-note").length, 0);
  h.setComments(new Map([["HRV-0", [note("a", "x")]]]));
  assert.equal(byClass(c, "rac-note").length, 1);
  h.setComments(new Map());
  assert.equal(byClass(c, "rac-note").length, 0);
});

test("readout second line shows the newest reply cut at 80 characters", () => {
  const long = "x".repeat(120);
  const comments = new Map([["HRV-2", [note("a", "old", 1), note("b", long, 2)]], ["RHR-2", [note("c", "mid", 1.5)]]]);
  const c = box();
  renderChart(c, two(), spec("line"), { theme, comments });
  const root = c.children[0];
  root.fire("pointermove", { clientX: xTwo(2), clientY: 50 });
  const line = byClass(root, "rac-readout-line")[0];
  const nt = byClass(root, "rac-readout-note")[0];
  assert.equal(line.textContent, "Nov 3 · HRV 28 ms · RHR 48 bpm");
  assert.equal(nt.textContent.length, 80);
  assert.ok(nt.textContent.startsWith("xxxx"));
  assert.equal(nt.style.display, "block");
  root.fire("pointermove", { clientX: xTwo(4), clientY: 50 });
  assert.equal(nt.textContent, "");
  assert.equal(nt.style.display, "none");
});

test("root shields mouse and pointer events with stopPropagation only", () => {
  for (const kind of ["line", "spark"]) {
    const c = box();
    renderChart(c, mkModel([mkSeries("HRV", vals)]), spec(kind), { theme });
    const reached = [];
    shield.forEach((t) => c.addEventListener(t, () => reached.push(t)));
    const root = c.children[0];
    for (const t of shield) {
      const e = root.fire(t, { clientX: 5, clientY: 5 });
      assert.equal(e.stopped, true, `${kind} ${t}`);
      assert.equal(e.prevented, undefined);
    }
    assert.deepEqual(reached, []);
  }
});

test("click pins the popover instead of calling onOpen", () => {
  const c = box();
  const opened = [];
  renderChart(c, two(), spec("line"), { theme, onOpen: (uid, o) => opened.push([uid, o]) });
  const root = c.children[0];
  root.fire("click", { clientX: xTwo(3), clientY: 30 });
  assert.equal(opened.length, 0);
  assert.equal(byClass(root, "rac-pop").length, 1);
  assert.equal(byClass(root, "rac-cross")[0].attrs.visibility, "visible");
});

test("popover stays when the pointer leaves, crosshair stays at the pin", () => {
  const c = box();
  renderChart(c, two(), spec("line"), { theme });
  const root = c.children[0];
  root.fire("click", { clientX: xTwo(3), clientY: 30 });
  const x = byClass(root, "rac-cross")[0].attrs.x1;
  root.fire("pointermove", { clientX: xTwo(6), clientY: 30 });
  root.fire("pointerleave", {});
  const cross = byClass(root, "rac-cross")[0];
  assert.equal(cross.attrs.visibility, "visible");
  assert.equal(cross.attrs.x1, x);
});

test("lone point after a gap is drawn", () => {
  const day = (i) => new Date(2026, 10, 1 + i).getTime();
  const mk = (n, gap) => {
    const points = Array.from({ length: n }, (_, i) => ({ t: day(i), date: `d${i}`, value: 30 + (i % 7), raw: "x", uid: `u${i}`, pageUid: "p" }));
    if (gap) points.push({ t: day(n - 1 + gap), date: "last", value: 50, raw: "50 ms", uid: "ulast", pageUid: "p" });
    return { name: "W", unit: "ms", missingPage: false, skipped: [], points };
  };
  const run = (series, kind) => {
    const c = box();
    const model = { series: [series], start: new Date(series.points[0].t), end: new Date(series.points[series.points.length - 1].t), error: null };
    const h = renderChart(c, model, { kind, avg: null, stats: false, scale: null, range: { kind: "all" } }, { theme });
    return { root: c.children[0], destroy: () => h.destroy() };
  };

  const lineRun = run(mk(70, 40), "line");
  const line = lineRun.root;
  const dots = byClass(line, "rac-dot");
  assert.equal(dots.length, 1);
  const lastPath = byClass(line, "rac-line")[0].attrs.d.split("M").pop();
  const [mx, my] = lastPath.split(" ").map(Number);
  assert.equal(Number(dots[0].attrs.cx).toFixed(1), String(mx.toFixed(1)));
  assert.equal(Number(dots[0].attrs.cy).toFixed(1), String(my.toFixed(1)));

  const area = run(mk(70, 40), "area").root;
  assert.equal(byClass(area, "rac-dot").length, 1);
  const zs = (byClass(area, "rac-area")[0].attrs.d.match(/Z/g) || []).length;
  assert.equal(zs, 1);

  const small = run(mk(30, 40), "line").root;
  assert.equal(byClass(small, "rac-dot").length, 31);

  const spark = run(mk(70, 40), "spark").root;
  const sd = byClass(spark, "rac-dot");
  assert.equal(sd.length, 1);
  assert.equal(sd[0].attrs.r, "1.5");

  assert.equal(byClass(run(mk(80, 0), "line").root, "rac-dot").length, 0);
});
