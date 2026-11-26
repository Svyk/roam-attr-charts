import assert from "node:assert/strict";
import test from "node:test";

import { renderChart } from "../src/chart/render.js";
import { createChartDom } from "./helpers/fake-dom-chart.js";
import { flush } from "./helpers/fake-dom.js";

const { walk, cls, byClass, countListeners } = createChartDom();
let doc;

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
const spec = { kind: "line", avg: null, stats: false, scale: null, range: { kind: "days", days: 10 } };
const theme = { dark: false, accent: ["#111", "#222", "#333", "#444"], grid: "g", muted: "m" };
const vals = [30, 35, 28, 40, 38, 33, 45, 41, 37, 39];
const two = () => mkModel([mkSeries("HRV", vals), mkSeries("RHR", vals.map((v) => v + 20), { unit: "bpm" })]);
const xAt = (i) => 40 + (316 / 9) * i + 2;
const reply = (uid, text, time = 1) => ({ uid: `r-${uid}-${text}`, text, time });

function setup(opts = {}, model = two()) {
  const dom = createChartDom();
  doc = dom.doc;
  const c = dom.box(400);
  const handle = renderChart(c, model, spec, { theme, ...opts });
  const root = c.children[0];
  const pin = (i = 3) => root.fire("click", { clientX: xAt(i), clientY: 30 });
  const pop = () => byClass(root, "rac-pop")[0];
  const input = () => byClass(root, "rac-pop-input")[0];
  return { c, handle, root, pin, pop, input };
}

test("pinned popover lists a row per visible series with value, replies and +N more", () => {
  const comments = new Map([["HRV-3", [reply(1, "a"), reply(2, "b"), reply(3, "c"), reply(4, "d"), reply(5, "e")]]]);
  const { root, pin, pop } = setup({ comments, onOpen: () => {}, onComment: () => {} });
  pin(3);
  assert.equal(byClass(root, "rac-pop-date")[0].textContent, "Nov 4, 2026");
  const rows = byClass(root, "rac-pop-row");
  assert.equal(rows.length, 2);
  assert.deepEqual(byClass(root, "rac-pop-name").map((n) => n.textContent), ["HRV", "RHR"]);
  assert.deepEqual(byClass(root, "rac-pop-value").map((n) => n.textContent), ["40 ms", "60 bpm"]);
  assert.equal(byClass(root, "rac-pop-open").length, 2);
  assert.deepEqual(byClass(root, "rac-pop-reply").map((n) => n.textContent), ["c", "d", "e"]);
  assert.equal(byClass(root, "rac-pop-more")[0].textContent, "+2 more");
  assert.equal(pop().attrs.role, "dialog");
  assert.equal(byClass(root, "rac-pop-close")[0].attrs["aria-label"], "Close");
  assert.equal(byClass(root, "rac-pop-input")[0].attrs.placeholder, "Comment on HRV…");
});

test("controls are absent without callbacks", () => {
  const { root, pin } = setup();
  pin(3);
  assert.equal(byClass(root, "rac-pop-open").length, 0);
  assert.equal(byClass(root, "rac-pop-input").length, 0);
  assert.equal(byClass(root, "rac-pop-send").length, 0);
});

test("Open button calls onOpen with uid and main on shift", () => {
  const opened = [];
  const { root, pin } = setup({ onOpen: (uid, o) => opened.push([uid, o]) });
  pin(3);
  const [first, second] = byClass(root, "rac-pop-open");
  first.fire("click", { shiftKey: false });
  second.fire("click", { shiftKey: true });
  assert.deepEqual(opened, [["HRV-3", { main: false }], ["RHR-3", { main: true }]]);
  assert.equal(byClass(root, "rac-pop").length, 1);
});

test("clicking another date moves the popover; outside the plot closes it", () => {
  const { root, pin } = setup({ onComment: () => {} });
  pin(3);
  pin(5);
  assert.equal(byClass(root, "rac-pop").length, 1);
  assert.equal(byClass(root, "rac-pop-date")[0].textContent, "Nov 6, 2026");
  assert.equal(doc.listeners.length, 1);
  root.fire("click", { clientX: 5, clientY: 30 });
  assert.equal(byClass(root, "rac-pop").length, 0);
  assert.equal(doc.listeners.length, 0);
  assert.equal(byClass(root, "rac-cross")[0].attrs.visibility, "hidden");
});

test("popover stays inside the chart width", () => {
  const { root, pin, pop } = setup();
  root.fire("click", { clientX: 355, clientY: 30 });
  const left = parseInt(pop().style.left, 10);
  const width = parseInt(pop().style.width, 10);
  assert.ok(width <= 260 && left >= 0 && left + width <= 400);
  pin(0);
  assert.ok(parseInt(pop().style.left, 10) >= 0);
});

test("target selection decides which uid receives the comment", async () => {
  const sent = [];
  const { root, pin, input } = setup({ onComment: (uid, text) => (sent.push([uid, text]), Promise.resolve()) });
  pin(3);
  assert.ok(cls(byClass(root, "rac-pop-row")[0]).includes("rac-pop-target"));
  byClass(root, "rac-pop-name")[1].fire("click", {});
  assert.ok(cls(byClass(root, "rac-pop-row")[1]).includes("rac-pop-target"));
  assert.equal(input().attrs.placeholder, "Comment on RHR…");
  input().value = "slept badly";
  input().fire("keydown", { key: "Enter" });
  await flush();
  assert.deepEqual(sent, [["RHR-3", "slept badly"]]);
});

test("Enter and the Comment button submit; empty text does nothing", async () => {
  const sent = [];
  const { root, pin, input } = setup({ onComment: (uid, text) => (sent.push([uid, text]), Promise.resolve()) });
  pin(3);
  input().value = "   ";
  input().fire("keydown", { key: "Enter" });
  assert.equal(sent.length, 0);
  input().value = " one ";
  input().fire("keydown", { key: "Enter" });
  await flush();
  input().value = "two";
  byClass(root, "rac-pop-send")[0].fire("click", {});
  await flush();
  assert.deepEqual(sent, [["HRV-3", "one"], ["HRV-3", "two"]]);
});

test("pending disables the input, resolve clears it and shows the reply", async () => {
  let done;
  const { root, pin, input } = setup({ onComment: () => new Promise((r) => (done = r)) });
  pin(3);
  input().value = "hello";
  input().fire("keydown", { key: "Enter" });
  assert.equal(input().disabled, true);
  assert.equal(byClass(root, "rac-pop-send")[0].disabled, true);
  input().fire("keydown", { key: "Enter" });
  done();
  await flush();
  assert.equal(input().disabled, false);
  assert.equal(input().value, "");
  assert.deepEqual(byClass(root, "rac-pop-reply").map((n) => n.textContent), ["hello"]);
});

test("moving to another date drops typed text and a stale error", async () => {
  const { root, pin, input } = setup({ onComment: () => Promise.reject(new Error("no write")) });
  pin(3);
  input().value = "about day 3";
  input().fire("keydown", { key: "Enter" });
  await flush();
  assert.equal(byClass(root, "rac-pop-error")[0].style.display, "block");
  pin(5);
  assert.equal(input().value, "");
  assert.equal(byClass(root, "rac-pop-error")[0].style.display, "none");
});

test("reject shows the error and keeps the text", async () => {
  const { root, pin, input } = setup({ onComment: () => Promise.reject(new Error("no write")) });
  pin(3);
  input().value = "keep me";
  input().fire("keydown", { key: "Enter" });
  await flush();
  const err = byClass(root, "rac-pop-error")[0];
  assert.equal(err.textContent, "no write");
  assert.equal(err.style.display, "block");
  assert.equal(input().value, "keep me");
  assert.equal(input().disabled, false);
  assert.equal(byClass(root, "rac-pop-reply").length, 0);
});

test("a synchronous throw from onComment is shown like a rejection", async () => {
  const { root, pin, input } = setup({ onComment: () => { throw new Error("sync"); } });
  pin(3);
  input().value = "x";
  input().fire("keydown", { key: "Enter" });
  await flush();
  assert.equal(byClass(root, "rac-pop-error")[0].textContent, "sync");
});

test("Escape closes the popover and removes the document listener", () => {
  const { root, pin, input } = setup({ onComment: () => {} });
  pin(3);
  assert.equal(doc.listeners.length, 1);
  input().fire("keydown", { key: "Escape" });
  assert.equal(byClass(root, "rac-pop").length, 0);
  assert.equal(doc.listeners.length, 0);
});

test("document pointerdown outside the root closes; inside does not; listener is capture", () => {
  const { c, root, pin } = setup({ onComment: () => {} });
  pin(3);
  assert.equal(doc.listeners[0].type, "pointerdown");
  assert.equal(doc.listeners[0].capture, true);
  doc.fire("pointerdown", { target: root });
  doc.fire("pointerdown", { target: byClass(root, "rac-pop-input")[0] });
  assert.equal(byClass(root, "rac-pop").length, 1);
  doc.fire("pointerdown", { target: c });
  assert.equal(byClass(root, "rac-pop").length, 0);
  assert.equal(doc.listeners.length, 0);
});

test("setComments keeps the popover open with the same input and typed text", () => {
  const { root, handle, pin, input } = setup({ onComment: () => {} });
  pin(3);
  const el = input();
  el.value = "draft";
  handle.setComments(new Map([["HRV-3", [reply(1, "fresh")]]]));
  assert.equal(byClass(root, "rac-pop").length, 1);
  assert.equal(input(), el);
  assert.equal(el.parentNode.parentNode, byClass(root, "rac-pop")[0]);
  assert.equal(el.value, "draft");
  assert.deepEqual(byClass(root, "rac-pop-reply").map((n) => n.textContent), ["fresh"]);
});

test("update and resize keep typed text; update closes only when the date is gone", () => {
  const { root, handle, pin, input, c } = setup({ onComment: () => {} });
  pin(3);
  const el = input();
  el.value = "draft";
  handle.update(two());
  assert.equal(input(), el);
  assert.equal(el.value, "draft");
  c.clientWidth = 400;
  handle.update(two());
  assert.equal(byClass(root, "rac-pop").length, 1);
  handle.update(mkModel([mkSeries("HRV", vals.slice(0, 2)), mkSeries("RHR", vals.slice(0, 2), { unit: "bpm" })]));
  assert.equal(byClass(root, "rac-pop").length, 0);
  assert.equal(doc.listeners.length, 0);
});

test("a reply added locally is not doubled once setComments delivers it", async () => {
  const { root, handle, pin, input } = setup({ onComment: () => Promise.resolve() });
  pin(3);
  input().value = "mine";
  input().fire("keydown", { key: "Enter" });
  await flush();
  handle.setComments(new Map([["HRV-3", [reply(1, "mine")]]]));
  assert.deepEqual(byClass(root, "rac-pop-reply").map((n) => n.textContent), ["mine"]);
});

test("key and clipboard events inside the popover do not reach an ancestor", () => {
  const { c, root, pin, input } = setup({ onComment: () => {} });
  pin(3);
  const seen = [];
  const types = ["keydown", "keyup", "keypress", "beforeinput", "input", "paste", "copy", "cut"];
  types.forEach((t) => {
    c.addEventListener(t, () => seen.push(t));
    root.addEventListener(t, () => seen.push(t));
  });
  for (const t of types) input().fire(t, { key: "a" });
  assert.deepEqual(seen, []);
  byClass(root, "rac-pop-name")[0].fire("click", {});
  const e = input().fire("click", {});
  assert.equal(e.stopped, true);
});

test("destroy leaves the container empty and no listeners on root or document", () => {
  const { c, root, handle, pin } = setup({ onComment: () => {}, onOpen: () => {}, onEdit: () => {}, onRefresh: () => {} });
  pin(3);
  const nodes = walk(root);
  handle.destroy();
  assert.equal(c.children.length, 0);
  assert.equal(countListeners(root), 0);
  assert.equal(doc.listeners.length, 0);
  assert.equal(nodes.reduce((n, x) => n + x.listeners.length, 0), 0);
  handle.setComments(new Map());
  handle.update(two());
  assert.equal(c.children.length, 0);
});

test("closing via the x button clears the pin and the crosshair", () => {
  const { root, pin } = setup({ onComment: () => {} });
  pin(3);
  byClass(root, "rac-pop-close")[0].fire("click", {});
  assert.equal(byClass(root, "rac-pop").length, 0);
  assert.equal(byClass(root, "rac-cross")[0].attrs.visibility, "hidden");
  assert.equal(doc.listeners.length, 0);
});

test("legend toggle keeps the popover and drops the hidden series row", () => {
  const { root, pin } = setup({ onComment: () => {} });
  pin(3);
  const name = walk(root).find((n) => n.attrs["data-rac-series"] === "1" && n.tagName === "span" && n.textContent === "RHR");
  root.fire("click", { target: name });
  assert.equal(byClass(root, "rac-pop").length, 1);
  assert.equal(byClass(root, "rac-pop-row").length, 1);
});

test("moving over the popover hides the hover readout instead of updating it", () => {
  const { root, pin, pop } = setup({ onOpen: () => {}, onComment: () => {} });
  pin(3);
  root.fire("pointermove", { clientX: xAt(5), clientY: 30 });
  const readout = byClass(root, "rac-readout")[0];
  assert.equal(readout.style.display, "block");
  pop().fire("pointermove", { clientX: xAt(5), clientY: 30 });
  assert.equal(readout.style.display, "none");
});
