import assert from "node:assert/strict";
import test from "node:test";

import { DAILY_QUERY, createLoader } from "../src/data/load.js";
import { startMount } from "../src/mount.js";
import { createLifecycle } from "../src/lifecycle.js";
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
