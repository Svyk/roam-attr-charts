export const NUMERIC_ATTRS_QUERY = String.raw`[:find ?title (count ?b)
 :where [?b :block/refs ?a] [?a :node/title ?title] [?b :block/string ?s]
        [(str ?title "::") ?pre] [(clojure.string/starts-with? ?s ?pre)]
        [(re-pattern "::\\s*-?\\d") ?re] [(re-find ?re ?s)]]`;

export function createAttrIndex({ q, ttlMs = 60000, now = Date.now }) {
  let cached = null;
  let fetchedAt = 0;
  let inflight = null;

  return {
    list() {
      if (inflight) return inflight;
      if (cached && now() - fetchedAt < ttlMs) return Promise.resolve(cached);

      const req = (async () => {
        const rows = (await q(NUMERIC_ATTRS_QUERY)) || [];
        const items = [];
        for (const row of rows) {
          if (!Array.isArray(row) || typeof row[0] !== "string") continue;
          const count = Number(row[1]);
          if (!Number.isFinite(count)) continue;
          items.push({ name: row[0], count });
        }
        items.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
        if (inflight === req) {
          cached = items;
          fetchedAt = now();
          inflight = null;
        }
        return items;
      })().catch((err) => {
        if (inflight === req) inflight = null;
        throw err;
      });

      inflight = req;
      return req;
    },
    clear() {
      cached = null;
      fetchedAt = 0;
      inflight = null;
    },
  };
}
