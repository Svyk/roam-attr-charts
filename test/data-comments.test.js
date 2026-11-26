import assert from "node:assert/strict";
import test from "node:test";

import { COMMENTS_QUERY, createComments } from "../src/data/comments.js";

test("COMMENTS_QUERY matches spec §4", () => {
  assert.match(COMMENTS_QUERY, /:find\s+\?tuid\s+\?ruid\s+\?rs\s+\?rt/);
  assert.match(COMMENTS_QUERY, /:in\s+\$\s+\[\?tuid\s+\.\.\.\]/);
  assert.ok(COMMENTS_QUERY.includes('[[roam/comments]]'));
});

test("load groups replies by target uid, orders oldest first, and omits uids with no replies", async () => {
  const comments = createComments({
    q: () => [
      ["u1", "r2", "later", 200],
      ["u2", "r3", "only", 150],
      ["u1", "r1", "earlier", 100],
      ["u1", "r4", "latest", 300],
    ],
    addComment: async () => {},
  });

  const map = await comments.load(["u1", "u2", "u3"]);
  assert.deepEqual([...map.keys()], ["u1", "u2"]);
  assert.equal(map.has("u3"), false);
  assert.deepEqual(map.get("u1"), [
    { uid: "r1", text: "earlier", time: 100 },
    { uid: "r2", text: "later", time: 200 },
    { uid: "r4", text: "latest", time: 300 },
  ]);
  assert.deepEqual(map.get("u2"), [{ uid: "r3", text: "only", time: 150 }]);
});

test("load caches per uid (including empty uids) and only queries uncached uids", async () => {
  let clock = 5000;
  const queried = [];
  const store = {
    u1: [["u1", "r1", "note 1", 100]],
    u3: [["u3", "r3", "note 3", 300]],
  };

  const comments = createComments({
    q: async (_query, uids) => {
      queried.push([...uids]);
      return uids.flatMap((u) => store[u] ?? []);
    },
    addComment: async () => {},
    ttlMs: 60000,
    now: () => clock,
  });

  const m1 = await comments.load(["u1", "u2"]);
  assert.deepEqual(queried, [["u1", "u2"]]);
  assert.equal(m1.has("u1"), true);
  assert.equal(m1.has("u2"), false);

  // u2 was cached as empty; only u3 should be queried
  clock += 10000;
  const m2 = await comments.load(["u1", "u2", "u3"]);
  assert.deepEqual(queried, [["u1", "u2"], ["u3"]]);
  assert.deepEqual([...m2.keys()], ["u1", "u3"]);

  // After u1/u2 TTL expires (at 65000), u3 is still fresh until 75000
  clock = 65000;
  await comments.load(["u1", "u2", "u3"]);
  assert.deepEqual(queried, [["u1", "u2"], ["u3"], ["u1", "u2"]]);

  comments.clear();
  await comments.load(["u3"]);
  assert.deepEqual(queried.at(-1), ["u3"]);
});

test("load chunks queries at 400 uids (401 uids -> 2 queries)", async () => {
  const chunks = [];
  const comments = createComments({
    q: async (_query, uids) => {
      chunks.push(uids.length);
      return [];
    },
    addComment: async () => {},
  });

  const uids = Array.from({ length: 401 }, (_, i) => `u-${i}`);
  await comments.load(uids);
  assert.deepEqual(chunks, [400, 1]);
});

test("add trims text, rejects empty, calls addComment with exact shape, and invalidates uid", async () => {
  const queried = [];
  const added = [];
  const store = { u1: [["u1", "r1", "old", 100]] };

  const comments = createComments({
    q: async (_query, uids) => {
      queried.push([...uids]);
      return uids.flatMap((u) => store[u] ?? []);
    },
    addComment: async (arg) => {
      added.push(arg);
      store[arg["block-uid"]].push([arg["block-uid"], "r2", arg["reply-string"], 200]);
      return { ok: true, uid: "r2" };
    },
  });

  await comments.load(["u1", "u2"]);
  assert.deepEqual(queried, [["u1", "u2"]]);

  await assert.rejects(() => comments.add("u1", "   \n\t "), /empty/i);
  await assert.rejects(() => comments.add("u1", ""), /empty/i);
  assert.equal(added.length, 0);

  const res = await comments.add("u1", "  new reply  ");
  assert.deepEqual(res, { ok: true, uid: "r2" });
  assert.deepEqual(added, [{ "block-uid": "u1", "reply-string": "new reply" }]);

  // u1 was invalidated, u2 remains cached
  const map = await comments.load(["u1", "u2"]);
  assert.deepEqual(queried, [["u1", "u2"], ["u1"]]);
  assert.deepEqual(map.get("u1").map((r) => r.text), ["old", "new reply"]);
});

test("failed add rejects and does not invalidate cached uid", async () => {
  const queried = [];
  const comments = createComments({
    q: async (_query, uids) => {
      queried.push([...uids]);
      return [["u1", "r1", "existing", 100]];
    },
    addComment: async () => {
      throw new Error("write denied");
    },
  });

  await comments.load(["u1"]);
  assert.equal(queried.length, 1);

  await assert.rejects(() => comments.add("u1", "hello"), /write denied/);

  const map = await comments.load(["u1"]);
  assert.equal(queried.length, 1);
  assert.deepEqual(map.get("u1").map((r) => r.text), ["existing"]);
});
