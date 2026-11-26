import { dailyUidToDate, dateKey, localMidnight, rangeStart } from "./dates.js";
import { parseValue, sliceBeforeSecondAttr } from "./values.js";

export const DAILY_QUERY = `[:find ?uid ?s ?page-uid ?edit-time (pull ?par [{:block/refs [:node/title :block/uid :log/id]}])
 :in $ ?name
 :where [?a :node/title ?name]
        [?b :block/refs ?a]
        [?b :block/uid ?uid]
        [?b :block/string ?s]
        [?b :block/page ?pg]
        [?pg :log/id _]
        [?pg :block/uid ?page-uid]
        [(get-else $ ?b :edit/time 0) ?edit-time]
        [?par :block/children ?b]]`;

export const ALL_PAGES_QUERY = `[:find ?uid ?s ?page-uid ?page-title ?edit-time ?create-time
        (pull ?par [{:block/refs [:node/title :block/uid :log/id]}
                    {:block/children [:block/uid :block/string]}])
 :in $ ?name
 :where [?a :node/title ?name]
        [?b :block/refs ?a]
        [?b :block/uid ?uid]
        [?b :block/string ?s]
        [?b :block/page ?pg]
        [?pg :block/uid ?page-uid]
        [?pg :node/title ?page-title]
        [(get-else $ ?b :edit/time 0) ?edit-time]
        [(get-else $ ?b :create/time 0) ?create-time]
        [?par :block/children ?b]]`;

export const PAGE_EXISTS_QUERY = `[:find ?a :in $ ?name :where [?a :node/title ?name]]`;

const MONTHS = {
  January: 0, February: 1, March: 2, April: 3, May: 4, June: 5,
  July: 6, August: 7, September: 8, October: 9, November: 10, December: 11,
};

function fallbackTitleToDate(title) {
  if (typeof title !== "string") return null;
  const m = /^([A-Z][a-z]+) (\d{1,2})(?:st|nd|rd|th), (\d{4})$/.exec(title);
  if (!m || !(m[1] in MONTHS)) return null;
  const year = Number(m[3]);
  const month = MONTHS[m[1]];
  const day = Number(m[2]);
  const d = new Date(year, month, day);
  return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day ? d : null;
}

function extractAttrTail(str, name) {
  if (typeof str !== "string") return null;
  const trimmed = str.trimStart();
  if (!trimmed.startsWith(name) || !trimmed.startsWith("::", name.length)) return null;
  return trimmed.slice(name.length + 2);
}

function extractPageRefs(text) {
  const refs = [];
  const re = /\[\[([^[\]]+)\]\]/g;
  let m;
  while ((m = re.exec(text)) !== null) refs.push(m[1]);
  return refs;
}

function toMidnightDate(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
  return localMidnight(value);
}

function singleDailyDateFromTitles(titles, titleToDate) {
  const unique = new Map();
  for (const title of titles) {
    const d = toMidnightDate(titleToDate(title));
    if (d) unique.set(dateKey(d), d);
  }
  return unique.size === 1 ? [...unique.values()][0] : null;
}

function parentDailyDate(parent, titleToDate) {
  const refs = parent?.[":block/refs"];
  if (!Array.isArray(refs) || refs.length === 0) return null;
  const unique = new Map();
  for (const ref of refs) {
    let d = null;
    if (typeof ref?.[":node/title"] === "string") {
      d = toMidnightDate(titleToDate(ref[":node/title"]));
    } else if (ref?.[":log/id"] != null && typeof ref?.[":block/uid"] === "string") {
      d = dailyUidToDate(ref[":block/uid"]);
    }
    if (d) unique.set(dateKey(d), d);
  }
  return unique.size === 1 ? [...unique.values()][0] : null;
}

function siblingDateAttr(parent, selfUid, titleToDate) {
  const children = parent?.[":block/children"];
  if (!Array.isArray(children) || children.length === 0) return null;
  const unique = new Map();
  for (const child of children) {
    if (child?.[":block/uid"] === selfUid) continue;
    const tail = extractAttrTail(child?.[":block/string"], "Date");
    if (tail === null) continue;
    const d = singleDailyDateFromTitles(extractPageRefs(sliceBeforeSecondAttr(tail)), titleToDate);
    if (d) unique.set(dateKey(d), d);
  }
  return unique.size === 1 ? [...unique.values()][0] : null;
}

function resolveRowDate(row, pages, titleToDate) {
  const fromParent = parentDailyDate(row.parent, titleToDate);
  if (fromParent) return fromParent;

  const tailRefs = extractPageRefs(sliceBeforeSecondAttr(row.tail));
  const fromTail = singleDailyDateFromTitles(tailRefs, titleToDate);
  if (fromTail) return fromTail;

  const fromPage = dailyUidToDate(row.pageUid);
  if (fromPage) return fromPage;

  if (pages === "all") {
    const fromSibling = siblingDateAttr(row.parent, row.uid, titleToDate);
    if (fromSibling) return fromSibling;

    if (typeof row.createTime === "number" && Number.isFinite(row.createTime) && row.createTime > 0) {
      return localMidnight(new Date(row.createTime));
    }
  }
  return null;
}

function normalizeRows(rawRows, name, pages, inPrefix) {
  const normalized = [];
  for (const r of rawRows) {
    if (!Array.isArray(r)) continue;
    if (pages === "all") {
      const [uid, str, pageUid, pageTitle, editTime, createTime, parent] = r;
      if (inPrefix !== null && (typeof pageTitle !== "string" || !pageTitle.startsWith(inPrefix))) {
        continue;
      }
      const tail = extractAttrTail(str, name);
      if (tail === null) continue;
      normalized.push({
        uid,
        tail,
        pageUid,
        editTime: typeof editTime === "number" ? editTime : 0,
        createTime: typeof createTime === "number" ? createTime : 0,
        parent: parent ?? null,
      });
    } else {
      const [uid, str, pageUid, editTime, parent] = r;
      const tail = extractAttrTail(str, name);
      if (tail === null) continue;
      normalized.push({
        uid,
        tail,
        pageUid,
        editTime: typeof editTime === "number" ? editTime : 0,
        createTime: 0,
        parent: parent ?? null,
      });
    }
  }
  return normalized;
}

function dominantUnit(points) {
  const counts = new Map();
  for (const p of points) {
    counts.set(p.unit, (counts.get(p.unit) ?? 0) + 1);
  }
  let bestUnit = "";
  let bestCount = -1;
  for (const [unit, count] of counts) {
    if (count > bestCount || (count === bestCount && unit !== "" && bestUnit === "")) {
      bestUnit = unit;
      bestCount = count;
    }
  }
  return bestUnit;
}

export function createLoader({ q, pageTitleToDate, now = () => new Date(), ttlMs = 60000 }) {
  const titleToDate = typeof pageTitleToDate === "function" ? pageTitleToDate : fallbackTitleToDate;
  const cache = new Map();

  async function fetchAttr(name, pages, inPrefix) {
    const key = JSON.stringify([name, pages, inPrefix ?? null]);
    const nowMs = now().getTime();
    const cached = cache.get(key);
    if (cached) {
      if (cached.promise) return cached.promise;
      if (nowMs - cached.fetchedAt < ttlMs) return cached.data;
    }

    const entry = { promise: null, data: null, fetchedAt: 0 };
    entry.promise = (async () => {
      const query = pages === "all" ? ALL_PAGES_QUERY : DAILY_QUERY;
      const rawRows = (await q(query, name)) || [];
      let missingPage = false;
      if (rawRows.length === 0) {
        const exists = (await q(PAGE_EXISTS_QUERY, name)) || [];
        missingPage = exists.length === 0;
      }
      const rows = normalizeRows(rawRows, name, pages, inPrefix ?? null);
      const data = { missingPage, rows };
      if (cache.get(key) === entry) {
        entry.data = data;
        entry.fetchedAt = now().getTime();
        entry.promise = null;
      }
      return data;
    })().catch((err) => {
      if (cache.get(key) === entry) cache.delete(key);
      throw err;
    });

    cache.set(key, entry);
    return entry.promise;
  }

  async function loadAttrSeries(name, spec, start, end) {
    const pages = spec.inPrefix != null ? "all" : (spec.pages ?? "daily");
    const inPrefix = spec.inPrefix ?? null;
    const num = spec.num ?? 1;
    const { missingPage, rows } = await fetchAttr(name, pages, inPrefix);

    const startMs = start ? start.getTime() : null;
    const endMs = end.getTime();
    const byDate = new Map();
    const skipped = [];

    for (const row of rows) {
      const date = resolveRowDate(row, pages, titleToDate);
      if (!date) continue;
      const t = date.getTime();
      if (t > endMs || (startMs !== null && t < startMs)) continue;

      const raw = row.tail.trim();
      const parsed = parseValue(row.tail, num);
      if (!parsed) {
        skipped.push({ raw, uid: row.uid });
        continue;
      }

      const key = dateKey(date);
      const prev = byDate.get(key);
      if (!prev || row.editTime > prev.editTime) {
        byDate.set(key, {
          t,
          date: key,
          value: parsed.value,
          unit: parsed.unit,
          raw,
          uid: row.uid,
          pageUid: row.pageUid,
          editTime: row.editTime,
        });
      }
    }

    const sorted = [...byDate.values()].sort((a, b) => a.t - b.t);
    const unit = dominantUnit(sorted);
    const points = sorted.map(({ t, date, value, raw, uid, pageUid }) => ({
      t,
      date,
      value,
      raw,
      uid,
      pageUid,
    }));

    return { name, unit, missingPage, points, skipped };
  }

  return {
    async loadSeries(spec) {
      const nowDate = now();
      const end = localMidnight(nowDate);
      const start = rangeStart(spec.range, nowDate);
      try {
        const series = await Promise.all(
          spec.attrs.map((name) => loadAttrSeries(name, spec, start, end)),
        );
        return { series, start, end, error: null };
      } catch (err) {
        return {
          series: [],
          start,
          end,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
    clear() {
      cache.clear();
    },
  };
}
