import assert from "node:assert/strict";
import test from "node:test";

import { createAttrIndex } from "../src/data/attrs.js";
import { COMMENTS_QUERY, createComments } from "../src/data/comments.js";
import { DAILY_QUERY, createLoader } from "../src/data/load.js";
import { startMount } from "../src/mount.js";
import { createLifecycle } from "../src/lifecycle.js";
import { createChartDom } from "./helpers/fake-dom-chart.js";
import { createFakeDom, flush } from "./helpers/fake-dom.js";

function setup(blocks) {
  const dom = createFakeDom();
  const calls = { daily: [], open: [], sidebar: [], pulls: [] };
  const q = async (query, name) => {
    if (query === DAILY_QUERY) {
      calls.daily.push(name);
      return [];
    }
    return [[1]];
  };
  const api = {
    data: {
      pull: async (_pattern, [, uid]) => {
        calls.pulls.push(uid);
        return uid in blocks ? { ":block/string": blocks[uid] } : null;
      },
    },
    ui: {
      mainWindow: { openBlock: (a) => calls.open.push(a) },
      rightSidebar: { addWindow: (a) => calls.sidebar.push(a) },
    },
  };
  const loader = createLoader({ q, pageTitleToDate: () => null });
  const lifecycle = createLifecycle();
  const mount = startMount({
    doc: dom.doc,
    api,
    loader,
    attrIndex: createAttrIndex({ q: async () => [] }),
    comments: createComments({ q: async () => [], addComment: async () => null }),
    getDefaults: () => ({ range: "30d", kind: "spark" }),
    lifecycle,
    MutationObserverCtor: dom.MutationObserver,
    IntersectionObserverCtor: dom.IntersectionObserver,
  });
  return { dom, calls, mount, lifecycle };
}

const hosts = (dom) => dom.doc.querySelectorAll(".rac-host");

test("a button added later mounts a sized frame and loads only after intersection", async () => {
  const { dom, calls, mount } = setup({ aaaaaaaaa: "{{plot: HRV}}" });
  const block = dom.chartBlock(dom.doc.body, "aaaaaaaaa");
  const button = dom.chartButton(block);
  dom.notifyTree([block]);
  await flush();

  assert.equal(hosts(dom).length, 1);
  assert.ok(button.classList.contains("rac-hidden-button"));
  assert.equal(button.nextSibling, hosts(dom)[0]);
  assert.equal(dom.count(".rac-loading"), 1);
  assert.equal(calls.daily.length, 0);

  dom.intersect(hosts(dom)[0]);
  await flush();
  assert.deepEqual(calls.daily, ["HRV"]);
  assert.equal(dom.count(".rac-loading"), 0);
  mount.unmountAll();
});

test("buttons already on screen at load are mounted", async () => {
  const dom = createFakeDom();
  const block = dom.chartBlock(dom.doc.body, "bbbbbbbbb");
  dom.chartButton(block);
  const mount = startMount({
    doc: dom.doc,
    api: { data: { pull: async () => ({ ":block/string": "{{plot: HRV 7d line}}" }) } },
    attrIndex: createAttrIndex({ q: async () => [] }),
    comments: createComments({ q: async () => [], addComment: async () => null }),
    loader: { loadSeries: async () => ({ series: [], start: null, end: new Date(), error: null }), clear() {} },
    getDefaults: () => ({ range: "30d", kind: "spark" }),
    lifecycle: createLifecycle(),
    MutationObserverCtor: dom.MutationObserver,
    IntersectionObserverCtor: dom.IntersectionObserver,
  });
  await flush();
  assert.equal(hosts(dom).length, 1);
  mount.unmountAll();
});

test("two buttons in one block each read their own macro", async () => {
  const { dom, calls, mount } = setup({ ccccccccc: "{{plot: HRV}} then {{plot: RHR 7d line}}" });
  const block = dom.chartBlock(dom.doc.body, "ccccccccc");
  dom.chartButton(block);
  dom.chartButton(block);
  dom.notifyTree([block]);
  await flush();

  const [first, second] = hosts(dom);
  assert.ok(first.classList.contains("rac-host-spark"));
  assert.ok(!second.classList.contains("rac-host-spark"));
  dom.intersect(first);
  dom.intersect(second);
  await flush();
  assert.deepEqual([...calls.daily].sort(), ["HRV", "RHR"]);
  mount.unmountAll();
});

test("bad syntax shows the error text and no query", async () => {
  const { dom, calls, mount } = setup({ ddddddddd: "{{plot: HRV 9od}}" });
  const block = dom.chartBlock(dom.doc.body, "ddddddddd");
  dom.chartButton(block);
  dom.notifyTree([block]);
  await flush();
  assert.match(dom.doc.querySelectorAll(".rac-state")[0].textContent, /^plot: /);
  assert.equal(calls.daily.length, 0);
  mount.unmountAll();
});

test("removing the block destroys the mount", async () => {
  const { dom, mount } = setup({ eeeeeeeee: "{{plot: HRV 30d line}}" });
  const block = dom.chartBlock(dom.doc.body, "eeeeeeeee");
  dom.chartButton(block);
  dom.notifyTree([block]);
  await flush();
  assert.ok(dom.count(".rac-root") > 0);

  dom.doc.body.removeChild(block);
  dom.notifyTree([], [block]);
  assert.equal(dom.count(".rac-root"), 0);
  assert.equal(hosts(dom).length, 0);
  mount.unmountAll();
});

test("a re-rendered button replaces an orphaned host", async () => {
  const { dom, mount } = setup({ fffffffff: "{{plot: HRV}}" });
  const block = dom.chartBlock(dom.doc.body, "fffffffff");
  const old = dom.chartButton(block);
  dom.notifyTree([block]);
  await flush();
  block.removeChild(old);
  dom.notifyTree([], [old]);
  assert.equal(hosts(dom).length, 0);
  const fresh = dom.chartButton(block);
  dom.notifyTree([fresh]);
  await flush();
  assert.equal(hosts(dom).length, 1);
  mount.unmountAll();
});

test("unmountAll restores every button and leaves zero .rac-root", async () => {
  const { dom, mount, lifecycle } = setup({ ggggggggg: "{{plot: HRV}}", hhhhhhhhh: "{{plot: RHR 14d bar}}" });
  const buttons = ["ggggggggg", "hhhhhhhhh"].map((uid) => {
    const block = dom.chartBlock(dom.doc.body, uid);
    const b = dom.chartButton(block);
    dom.notifyTree([block]);
    return b;
  });
  await flush();
  hosts(dom).forEach((h) => dom.intersect(h));
  await flush();
  assert.equal(hosts(dom).length, 2);

  mount.unmountAll();
  assert.equal(dom.count(".rac-root"), 0);
  assert.equal(hosts(dom).length, 0);
  buttons.forEach((b) => assert.ok(!b.classList.contains("rac-hidden-button")));

  await lifecycle.dispose();
  assert.ok(dom.mutationObservers.every((o) => !o.connected));
});

test("refreshAll re-queries once per attribute across charts that share it", async () => {
  const { dom, calls, mount } = setup({ iiiiiiiii: "{{plot: HRV 30d line}}", jjjjjjjjj: "{{plot: HRV 90d bar}}" });
  for (const uid of ["iiiiiiiii", "jjjjjjjjj"]) {
    const block = dom.chartBlock(dom.doc.body, uid);
    dom.chartButton(block);
    dom.notifyTree([block]);
  }
  await flush();
  hosts(dom).forEach((h) => dom.intersect(h));
  await flush();
  assert.equal(calls.daily.length, 1);

  mount.refreshAll();
  await flush();
  assert.equal(calls.daily.length, 2);
  mount.unmountAll();
});

test("a class change on html re-themes mounted charts", async () => {
  const { dom, mount } = setup({ kkkkkkkkk: "{{plot: HRV 30d line}}" });
  const block = dom.chartBlock(dom.doc.body, "kkkkkkkkk");
  dom.chartButton(block);
  dom.notifyTree([block]);
  await flush();
  assert.equal(dom.count(".rac-dark"), 0);

  dom.doc.documentElement.classList.add("bp3-dark");
  dom.notifyClass();
  assert.equal(dom.count(".rac-dark"), 1);
  assert.equal(dom.count(".rac-root"), 1);
  mount.unmountAll();
});

// ---- v0.2: builder, toolbar, comments, context menu ----

const TARGETS = { HRV: 40, RHR: 60 };
const mkSeries = (name) => ({
  name,
  unit: "ms",
  missingPage: false,
  skipped: [],
  points: Array.from({ length: 10 }, (_, i) => ({
    t: new Date(2026, 10, 1 + i).getTime(), date: `d${i}`, value: TARGETS[name] + i, raw: `${i}`, uid: `${name}-${i}`, pageUid: "p",
  })),
});
const modelFor = (spec) => ({
  series: spec.attrs.map(mkSeries),
  start: new Date(2026, 10, 1),
  end: new Date(2026, 10, 10),
  error: null,
});
const xAt = (i) => 40 + (316 / 9) * i + 2;

function setup2(blocks, { replies = [], commentFails = false } = {}) {
  const dom = createChartDom();
  const log = { updates: [], creates: [], loads: [], commentQueries: 0, added: [], focus: [], pulls: [], menu: [], menuRemoved: [] };
  const store = { ...blocks };
  const api = {
    data: {
      pull: async (pattern, [, uid]) => {
        log.pulls.push(pattern);
        if (!(uid in store)) return null;
        return {
          ":block/string": store[uid],
          ":block/order": 2,
          ":block/_children": [{ ":block/uid": "parent001" }],
        };
      },
    },
    updateBlock: async ({ block }) => { log.updates.push(block); store[block.uid] = block.string; },
    createBlock: async (a) => { log.creates.push(a); },
    ui: {
      mainWindow: { openBlock() {} },
      rightSidebar: { addWindow() {} },
      setBlockFocusAndSelection: (a) => log.focus.push(a),
      blockContextMenu: {
        addCommand: async (c) => { log.menu.push(c); },
        removeCommand: (a) => { log.menuRemoved.push(a); },
      },
    },
  };
  const loader = {
    loadSeries: async (spec) => { log.loads.push(spec); return modelFor(spec); },
    clear() {},
  };
  const q = async (query) => {
    if (query === COMMENTS_QUERY) {
      log.commentQueries += 1;
      return replies.map((r) => [...r]);
    }
    return [];
  };
  const comments = createComments({
    q,
    addComment: async (a) => {
      if (commentFails) throw new Error("nope");
      log.added.push(a);
      replies.push([a["block-uid"], "r1", a["reply-string"], 5]);
      return null;
    },
  });
  const attrIndex = createAttrIndex({ q: async () => [["HRV", 211], ["weight", 36], ["Weight", 1]] });
  const lifecycle = createLifecycle();
  const mount = startMount({
    doc: dom.doc,
    api,
    loader,
    attrIndex,
    comments,
    getDefaults: () => ({ range: "30d", kind: "spark" }),
    lifecycle,
    MutationObserverCtor: dom.MutationObserver,
    IntersectionObserverCtor: dom.IntersectionObserver,
  });
  const add = async (uid) => {
    const block = dom.chartBlock(dom.doc.body, uid);
    dom.chartButton(block);
    dom.notifyTree([block]);
    await flush();
    return block;
  };
  const pick = (cls, root = dom.doc.documentElement) => dom.walk(root).filter((n) => dom.cls(n).includes(cls));
  return { dom, log, store, mount, lifecycle, add, pick };
}

test("an empty macro mounts the builder with no attribute and Done is disabled", async () => {
  const t = setup2({ aaaaaaaa1: "{{plot}}" });
  await t.add("aaaaaaaa1");
  assert.equal(t.pick("rac-builder").length, 1);
  assert.equal(t.pick("rac-b-chip").length, 0);
  assert.equal(t.pick("rac-b-done")[0].disabled, true);
  const host = t.pick("rac-host")[0];
  assert.equal(host.attrs.class, "rac-host dont-focus-block rac-host-building");
  t.mount.unmountAll();
});

test("Done rewrites only the macro and leaves the surrounding block text byte-identical", async () => {
  const before = "pre  text {{plot: HRV}} mid\n{{plot}} tail  ";
  const t = setup2({ aaaaaaaa2: before });
  const block = t.dom.chartBlock(t.dom.doc.body, "aaaaaaaa2");
  t.dom.chartButton(block);
  const second = t.dom.chartButton(block);
  t.dom.notifyTree([block]);
  await flush();
  assert.equal(t.pick("rac-builder").length, 1);
  assert.ok(second.classList.contains("rac-hidden-button"));

  const input = t.pick("rac-b-input")[0];
  input.fire("focus");
  input.value = "weight";
  input.fire("input");
  await flush();
  input.fire("keydown", { key: "Enter" });
  const seg = (label, text) => t.pick("rac-b-seg").find((g) => g.attrs["aria-label"] === label).children.find((b) => b.textContent === text);
  seg("Range", "90d").fire("click");
  seg("Type", "Line").fire("click");
  t.pick("rac-b-done")[0].fire("click");
  await flush();

  assert.equal(t.log.updates.length, 1);
  assert.deepEqual(t.log.updates[0], { uid: "aaaaaaaa2", string: "pre  text {{plot: HRV}} mid\n{{plot: weight 90d line}} tail  " });
  assert.equal(t.pick("rac-b-error").length, 1);
  assert.equal(t.pick("rac-b-error")[0].hidden, true);
  assert.equal(t.pick("rac-builder").length, 1);
  t.mount.unmountAll();
});

test("Done on a block that lost its macro rejects with the changed-block message", async () => {
  const t = setup2({ aaaaaaaa3: "{{plot}}" });
  await t.add("aaaaaaaa3");
  const input = t.pick("rac-b-input")[0];
  input.fire("focus");
  input.value = "weight";
  input.fire("input");
  await flush();
  input.fire("keydown", { key: "Enter" });
  t.store.aaaaaaaa3 = "someone typed over it";
  t.pick("rac-b-done")[0].fire("click");
  await flush();
  assert.equal(t.log.updates.length, 0);
  const err = t.pick("rac-b-error")[0];
  assert.equal(err.textContent, "the block changed; reopen the builder");
  assert.notEqual(err.hidden, true);
  t.mount.unmountAll();
});

test("Done with the same macro text redraws the chart without writing", async () => {
  const t = setup2({ aaaaaaaa4: "{{plot: HRV 30d line}}" });
  await t.add("aaaaaaaa4");
  t.dom.intersect(t.pick("rac-host")[0]);
  await flush();
  t.pick("rac-tool").find((b) => b.attrs["data-rac-act"] === "edit").fire("click");
  await flush();
  assert.equal(t.pick("rac-builder").length, 1);
  t.pick("rac-b-done")[0].fire("click");
  await flush();
  assert.equal(t.log.updates.length, 0);
  assert.equal(t.pick("rac-builder").length, 0);
  assert.equal(t.pick("rac-tools").length, 1);
  t.mount.unmountAll();
});

test("Edit chart opens the builder with the chart's spec and Cancel restores the chart without reloading", async () => {
  const t = setup2({ aaaaaaaa5: "{{plot: HRV, RHR 30d line}}" });
  await t.add("aaaaaaaa5");
  t.dom.intersect(t.pick("rac-host")[0]);
  await flush();
  assert.equal(t.log.loads.length, 1);
  assert.equal(t.pick("rac-tools").length, 1);

  t.pick("rac-tool").find((b) => b.attrs["data-rac-act"] === "edit").fire("click");
  assert.equal(t.pick("rac-builder").length, 1);
  assert.equal(t.pick("rac-tools").length, 0);
  assert.deepEqual(t.pick("rac-b-chiptext").map((n) => n.textContent), ["HRV", "RHR"]);

  t.pick("rac-b-cancel")[0].fire("click");
  assert.equal(t.pick("rac-builder").length, 0);
  assert.equal(t.pick("rac-tools").length, 1);
  assert.equal(t.pick("rac-host")[0].attrs.class, "rac-host dont-focus-block");
  assert.equal(t.log.loads.length, 1);
  t.mount.unmountAll();
});

test("a parse error shows the message and an Edit chart button that opens the builder with defaults", async () => {
  const t = setup2({ aaaaaaaa6: "{{plot: HRV 9od}}" });
  await t.add("aaaaaaaa6");
  assert.match(t.pick("rac-state")[0].textContent, /^plot: /);
  const edit = t.pick("rac-state-edit")[0];
  assert.equal(edit.textContent, "Edit chart");
  assert.equal(edit.attrs.type, "button");
  edit.fire("click");
  assert.equal(t.pick("rac-builder").length, 1);
  assert.equal(t.pick("rac-state").length, 0);
  assert.equal(t.pick("rac-b-chip").length, 0);
  t.pick("rac-b-cancel")[0].fire("click");
  assert.equal(t.pick("rac-builder").length, 0);
  assert.equal(t.pick("rac-state-edit").length, 1);
  t.mount.unmountAll();
});

test("comments load once per chart load and reach setComments as marks", async () => {
  const t = setup2({ aaaaaaaa7: "{{plot: HRV 10d line}}" }, { replies: [["HRV-3", "r0", "felt sick", 1]] });
  await t.add("aaaaaaaa7");
  assert.equal(t.log.commentQueries, 0);
  t.dom.intersect(t.pick("rac-host")[0]);
  await flush();
  assert.equal(t.log.commentQueries, 1);
  assert.equal(t.dom.doc.querySelectorAll("circle.rac-note").length, 1);
  t.mount.unmountAll();
});

test("a spark does not load comments", async () => {
  const t = setup2({ aaaaaaaa8: "{{plot: HRV 10d spark}}" }, { replies: [["HRV-3", "r0", "x", 1]] });
  await t.add("aaaaaaaa8");
  t.dom.intersect(t.pick("rac-host")[0]);
  await flush();
  assert.equal(t.log.commentQueries, 0);
  t.mount.unmountAll();
});

test("onComment adds a native comment, reloads and shows the reply and mark", async () => {
  const t = setup2({ aaaaaaaa9: "{{plot: HRV, RHR 10d line}}" });
  await t.add("aaaaaaaa9");
  t.dom.intersect(t.pick("rac-host")[0]);
  await flush();
  const root = t.pick("rac-root")[0];
  root.fire("click", { clientX: xAt(3), clientY: 30 });
  const input = t.pick("rac-pop-input")[0];
  input.value = "felt sick";
  input.fire("keydown", { key: "Enter" });
  await flush();
  await flush();
  assert.deepEqual(t.log.added, [{ "block-uid": "HRV-3", "reply-string": "felt sick" }]);
  assert.equal(t.log.commentQueries, 2);
  assert.equal(t.dom.doc.querySelectorAll("circle.rac-note").length, 1);
  assert.deepEqual(t.pick("rac-pop-reply").map((n) => n.textContent), ["felt sick"]);
  t.mount.unmountAll();
});

test("Edit text focuses the block in its own window", async () => {
  const t = setup2({ aaaaaaaa0: "{{plot: HRV 10d line}}" });
  await t.add("aaaaaaaa0");
  t.dom.intersect(t.pick("rac-host")[0]);
  await flush();
  t.pick("rac-tool").find((b) => b.attrs["data-rac-act"] === "text").fire("click");
  assert.deepEqual(t.log.focus, [{ location: { "block-uid": "aaaaaaaa0", "window-id": "fakeuser-body-outline-pageuid00" } }]);
  t.mount.unmountAll();
});

test("Refresh clears the loader and comment caches and reloads that chart", async () => {
  const t = setup2({ bbbbbbbb1: "{{plot: HRV 10d line}}" });
  await t.add("bbbbbbbb1");
  t.dom.intersect(t.pick("rac-host")[0]);
  await flush();
  t.pick("rac-tool").find((b) => b.attrs["data-rac-act"] === "refresh").fire("click");
  await flush();
  assert.equal(t.log.loads.length, 2);
  assert.equal(t.log.commentQueries, 2);
  t.mount.unmountAll();
});

test("a class change re-themes an open builder without destroying it", async () => {
  const t = setup2({ bbbbbbbb2: "{{plot}}" });
  await t.add("bbbbbbbb2");
  const builder = t.pick("rac-builder")[0];
  t.dom.doc.documentElement.classList.add("bp3-dark");
  t.dom.notifyClass();
  assert.equal(t.pick("rac-builder")[0], builder);
  assert.ok(builder.classList.contains("rac-dark"));
  t.dom.doc.documentElement.classList.remove("bp3-dark");
  t.dom.notifyClass();
  assert.ok(!builder.classList.contains("rac-dark"));
  t.mount.unmountAll();
});

test("the context menu entry turns an empty block into {{plot}}", async () => {
  const t = setup2({});
  await t.mount.ready;
  assert.equal(t.log.menu.length, 1);
  assert.equal(t.log.menu[0].label, "Attribute Charts: Insert chart");
  await t.log.menu[0].callback({ "block-uid": "emptyblk1", "block-string": "   ", "read-only?": false });
  assert.deepEqual(t.log.updates, [{ uid: "emptyblk1", string: "{{plot}}" }]);
  assert.equal(t.log.creates.length, 0);
  t.mount.unmountAll();
});

test("the context menu entry adds a {{plot}} block directly below a non-empty block", async () => {
  const t = setup2({ fullblk01: "weight notes" });
  await t.mount.ready;
  await t.log.menu[0].callback({ "block-uid": "fullblk01", "block-string": "weight notes", "read-only?": false });
  assert.equal(t.log.updates.length, 0);
  assert.deepEqual(t.log.creates, [{ location: { "parent-uid": "parent001", order: 3 }, block: { string: "{{plot}}" } }]);
  assert.ok(t.log.pulls.some((p) => p.includes(":block/_children")));
  t.mount.unmountAll();
});

test("unload removes the context menu entry and leaves zero hosts", async () => {
  const t = setup2({ cccccccc1: "{{plot}}", cccccccc2: "{{plot: HRV 10d line}}" });
  t.lifecycle.add(t.mount.unmountAll);
  await t.mount.ready;
  await t.add("cccccccc1");
  await t.add("cccccccc2");
  t.dom.intersect(t.pick("rac-host")[1]);
  await flush();
  t.pick("rac-root")[0].fire("click", { clientX: xAt(3), clientY: 30 });
  assert.equal(t.pick("rac-pop").length, 1);
  assert.equal(t.pick("rac-host").length, 2);

  await t.lifecycle.dispose();
  assert.deepEqual(t.log.menuRemoved, [{ label: "Attribute Charts: Insert chart" }]);
  assert.equal(t.pick("rac-host").length, 0);
  assert.equal(t.pick("rac-builder").length, 0);
  assert.equal(t.pick("rac-pop").length, 0);
  assert.equal(t.dom.doc.listeners.length, 0);
});
