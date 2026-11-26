export const COMMENTS_QUERY = `[:find ?tuid ?ruid ?rs ?rt
 :in $ [?tuid ...]
 :where [?t :block/uid ?tuid] [?c :block/refs ?t]
        [?c :block/parents ?rc] [?rc :block/string "[[roam/comments]]"]
        [?c :block/children ?r] [?r :block/uid ?ruid] [?r :block/string ?rs]
        [(get-else $ ?r :create/time 0) ?rt]]`;

const CHUNK_SIZE = 400;

export function createComments({ q, addComment, ttlMs = 60000, now = Date.now }) {
  const cache = new Map();
  const uidEpochs = new Map();
  let epoch = 0;

  function isFresh(uid, nowMs) {
    const entry = cache.get(uid);
    return Boolean(entry && nowMs - entry.fetchedAt < ttlMs);
  }

  function invalidate(uid) {
    cache.delete(uid);
    uidEpochs.set(uid, (uidEpochs.get(uid) ?? 0) + 1);
  }

  function clear() {
    cache.clear();
    uidEpochs.clear();
    epoch += 1;
  }

  async function load(uids) {
    const unique = [];
    const seen = new Set();
    for (const uid of uids || []) {
      if (typeof uid !== "string" || !uid || seen.has(uid)) continue;
      seen.add(uid);
      unique.push(uid);
    }

    const nowMs = now();
    const missing = unique.filter((uid) => !isFresh(uid, nowMs));
    const fetched = new Map();

    for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
      const chunk = missing.slice(i, i + CHUNK_SIZE);
      const startEpoch = epoch;
      const startUidEpochs = new Map(chunk.map((u) => [u, uidEpochs.get(u) ?? 0]));
      const rows = (await q(COMMENTS_QUERY, chunk)) || [];

      const grouped = new Map();
      for (const uid of chunk) grouped.set(uid, []);
      for (const row of rows) {
        if (!Array.isArray(row)) continue;
        const [targetUid, replyUid, replyString, createTime] = row;
        if (typeof targetUid !== "string" || typeof replyUid !== "string") continue;
        const list = grouped.get(targetUid);
        if (!list) continue;
        list.push({
          uid: replyUid,
          text: typeof replyString === "string" ? replyString : String(replyString ?? ""),
          time: typeof createTime === "number" && Number.isFinite(createTime) ? createTime : 0,
        });
      }

      const fetchedAt = now();
      for (const [uid, replies] of grouped) {
        replies.sort((a, b) => a.time - b.time);
        if (epoch === startEpoch && (uidEpochs.get(uid) ?? 0) === startUidEpochs.get(uid)) {
          cache.set(uid, { replies, fetchedAt });
        }
        fetched.set(uid, replies);
      }
    }

    const out = new Map();
    for (const uid of unique) {
      const replies = fetched.has(uid) ? fetched.get(uid) : cache.get(uid)?.replies;
      if (replies && replies.length > 0) out.set(uid, replies.slice());
    }
    return out;
  }

  async function add(uid, text) {
    if (typeof uid !== "string" || !uid) throw new Error("missing block uid");
    const trimmed = typeof text === "string" ? text.trim() : "";
    if (!trimmed) throw new Error("comment cannot be empty");
    const result = await addComment({ "block-uid": uid, "reply-string": trimmed });
    invalidate(uid);
    return result;
  }

  return { load, add, invalidate, clear };
}
