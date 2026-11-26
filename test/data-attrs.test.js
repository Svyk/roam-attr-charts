import assert from "node:assert/strict";
import test from "node:test";

import { NUMERIC_ATTRS_QUERY, createAttrIndex } from "../src/data/attrs.js";

test("NUMERIC_ATTRS_QUERY matches spec §3", () => {
  assert.match(NUMERIC_ATTRS_QUERY, /:find\s+\?title\s+\(count\s+\?b\)/);
  assert.match(NUMERIC_ATTRS_QUERY, /:block\/refs/);
  assert.match(NUMERIC_ATTRS_QUERY, /clojure\.string\/starts-with\?/);
  assert.ok(NUMERIC_ATTRS_QUERY.includes(String.raw`(re-pattern "::\\s*-?\\d")`));
});

test("createAttrIndex sorts by count descending then name", async () => {
  const index = createAttrIndex({
    q: () => [
      ["Sleep", 10],
      ["HRV", 42],
      ["Day strain", 10],
      ["Recovery", 42],
      ["Weight", 10],
    ],
  });

  const list = await index.list();
  assert.deepEqual(list, [
    { name: "HRV", count: 42 },
    { name: "Recovery", count: 42 },
    { name: "Day strain", count: 10 },
    { name: "Sleep", count: 10 },
    { name: "Weight", count: 10 },
  ]);
});

test("createAttrIndex caches within ttl, re-queries after ttl, and clears on clear()", async () => {
  let clock = 1000;
  let calls = 0;
  const index = createAttrIndex({
    q: async () => {
      calls += 1;
      return [["HRV", calls]];
    },
    ttlMs: 60000,
    now: () => clock,
  });

  assert.deepEqual(await index.list(), [{ name: "HRV", count: 1 }]);
  assert.equal(calls, 1);

  clock += 59999;
  assert.deepEqual(await index.list(), [{ name: "HRV", count: 1 }]);
  assert.equal(calls, 1);

  clock += 1;
  assert.deepEqual(await index.list(), [{ name: "HRV", count: 2 }]);
  assert.equal(calls, 2);

  index.clear();
  assert.deepEqual(await index.list(), [{ name: "HRV", count: 3 }]);
  assert.equal(calls, 3);
});

test("createAttrIndex de-dupes in-flight calls into one query", async () => {
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const index = createAttrIndex({
    q: async () => {
      calls += 1;
      await gate;
      return [["HRV", 12]];
    },
  });

  const p1 = index.list();
  const p2 = index.list();
  assert.equal(p1, p2);
  assert.equal(calls, 1);

  release();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(calls, 1);
  assert.deepEqual(r1, [{ name: "HRV", count: 12 }]);
  assert.deepEqual(r2, [{ name: "HRV", count: 12 }]);
});

test("createAttrIndex rejects on failed query and does not cache the failure", async () => {
  let attempt = 0;
  const index = createAttrIndex({
    q: async () => {
      attempt += 1;
      if (attempt === 1) throw new Error("query failed");
      return [["RHR", 5]];
    },
  });

  await assert.rejects(() => index.list(), /query failed/);
  assert.deepEqual(await index.list(), [{ name: "RHR", count: 5 }]);
  assert.equal(attempt, 2);
});
