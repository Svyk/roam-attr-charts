/* Attribute Charts v0.1.0 | MIT | generated; edit src/ */

// src/lifecycle.js
function isPromiseLike(value) {
  return value != null && typeof value.then === "function";
}
async function callSafely(disposer) {
  const result = disposer();
  if (isPromiseLike(result)) await result;
}
function createLifecycle() {
  let disposed = false;
  const disposers = [];
  const add = (disposer) => {
    if (typeof disposer !== "function") throw new TypeError("A disposer must be a function");
    if (disposed) {
      void callSafely(disposer).catch((error) => console.error("[attr-charts] Late cleanup failed", error));
      return disposer;
    }
    disposers.push(disposer);
    return disposer;
  };
  return {
    get disposed() {
      return disposed;
    },
    add,
    async command(commandApi, config) {
      if (!commandApi?.addCommand || !commandApi?.removeCommand) {
        throw new TypeError("A command API with addCommand/removeCommand is required");
      }
      await commandApi.addCommand(config);
      add(() => commandApi.removeCommand({ label: config.label }));
    },
    event(target, type, listener, options) {
      target.addEventListener(type, listener, options);
      add(() => target.removeEventListener(type, listener, options));
      return listener;
    },
    interval(callback, delay, ...args) {
      const id = globalThis.setInterval(callback, delay, ...args);
      add(() => globalThis.clearInterval(id));
      return id;
    },
    timeout(callback, delay, ...args) {
      const id = globalThis.setTimeout(callback, delay, ...args);
      add(() => globalThis.clearTimeout(id));
      return id;
    },
    observer(observer, target, options) {
      observer.observe(target, options);
      add(() => observer.disconnect());
      return observer;
    },
    node(node, parent = globalThis.document?.body) {
      if (!parent) throw new Error("A parent node is required outside the browser");
      parent.append(node);
      add(() => node.remove());
      return node;
    },
    pullWatch(dataApi, pattern, entity, callback) {
      if (!dataApi?.addPullWatch || !dataApi?.removePullWatch) {
        throw new TypeError("A Roam data API with addPullWatch/removePullWatch is required");
      }
      dataApi.addPullWatch(pattern, entity, callback);
      add(() => dataApi.removePullWatch(pattern, entity, callback));
      return callback;
    },
    async settingsPanel(extensionAPI, config) {
      await extensionAPI.settings.panel.create(config);
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      const errors = [];
      for (const disposer of disposers.splice(0).reverse()) {
        try {
          await callSafely(disposer);
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length) throw new AggregateError(errors, "One or more extension cleanups failed");
    }
  };
}

// src/data/dates.js
function localMidnight(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
function dailyUidToDate(uid) {
  if (typeof uid !== "string") return null;
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(uid);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  const year = Number(m[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}
function dateKey(date) {
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function rangeStart(range, now = /* @__PURE__ */ new Date()) {
  if (!range || range.kind === "all") return null;
  const days = Math.max(1, Math.trunc(range.days));
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
}

// src/data/values.js
var NUMBER_RE = /-?\d+(?:[.,]\d+)?/g;
var UNIT_RE = /^[ \t]*(%|°[A-Za-z]?|[A-Za-zµμΩ][A-Za-z0-9°%²³]*(?:\/[A-Za-zµμΩ][A-Za-z0-9°%²³]*)*)/;
function sliceBeforeSecondAttr(tail) {
  const idx = tail.indexOf("::");
  if (idx === -1) return tail;
  const before = tail.slice(0, idx);
  if (/\[\[[^[\]]*\]\]\s*$/.test(before)) {
    return before.replace(/\[\[[^[\]]*\]\]\s*$/, "");
  }
  const sep = /([—–|;,\n]|\s-\s)(?!.*([—–|;,\n]|\s-\s))/.exec(before);
  if (sep) return before.slice(0, sep.index);
  if (!/\d/.test(before)) return "";
  return before.replace(/\s+\S+\s*$/, "");
}
function stripPageRefs(text) {
  let out = text;
  let prev;
  do {
    prev = out;
    out = out.replace(/#?\[\[[^[\]]*\]\]/g, " ");
  } while (out !== prev);
  return out;
}
function parseValue(tail, num = 1) {
  if (typeof tail !== "string" || !Number.isInteger(num) || num < 1) return null;
  const cleaned = stripPageRefs(sliceBeforeSecondAttr(tail));
  NUMBER_RE.lastIndex = 0;
  let match = null;
  for (let i = 0; i < num; i += 1) {
    match = NUMBER_RE.exec(cleaned);
    if (!match) return null;
  }
  const value = Number(match[0].replace(",", "."));
  if (!Number.isFinite(value)) return null;
  const after = cleaned.slice(match.index + match[0].length);
  const unitMatch = UNIT_RE.exec(after);
  return { value, unit: unitMatch ? unitMatch[1] : "" };
}

// src/data/load.js
var DAILY_QUERY = `[:find ?uid ?s ?page-uid ?edit-time (pull ?par [{:block/refs [:node/title :block/uid :log/id]}])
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
var ALL_PAGES_QUERY = `[:find ?uid ?s ?page-uid ?page-title ?edit-time ?create-time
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
var PAGE_EXISTS_QUERY = `[:find ?a :in $ ?name :where [?a :node/title ?name]]`;
var MONTHS = {
  January: 0,
  February: 1,
  March: 2,
  April: 3,
  May: 4,
  June: 5,
  July: 6,
  August: 7,
  September: 8,
  October: 9,
  November: 10,
  December: 11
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
  const unique = /* @__PURE__ */ new Map();
  for (const title of titles) {
    const d = toMidnightDate(titleToDate(title));
    if (d) unique.set(dateKey(d), d);
  }
  return unique.size === 1 ? [...unique.values()][0] : null;
}
function parentDailyDate(parent, titleToDate) {
  const refs = parent?.[":block/refs"];
  if (!Array.isArray(refs) || refs.length === 0) return null;
  const unique = /* @__PURE__ */ new Map();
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
  const unique = /* @__PURE__ */ new Map();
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
        parent: parent ?? null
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
        parent: parent ?? null
      });
    }
  }
  return normalized;
}
function dominantUnit(points) {
  const counts = /* @__PURE__ */ new Map();
  for (const p of points) {
    counts.set(p.unit, (counts.get(p.unit) ?? 0) + 1);
  }
  let bestUnit = "";
  let bestCount = -1;
  for (const [unit, count] of counts) {
    if (count > bestCount || count === bestCount && unit !== "" && bestUnit === "") {
      bestUnit = unit;
      bestCount = count;
    }
  }
  return bestUnit;
}
function createLoader({ q, pageTitleToDate, now = () => /* @__PURE__ */ new Date(), ttlMs = 6e4 }) {
  const titleToDate = typeof pageTitleToDate === "function" ? pageTitleToDate : fallbackTitleToDate;
  const cache = /* @__PURE__ */ new Map();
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
      const rawRows = await q(query, name) || [];
      let missingPage = false;
      if (rawRows.length === 0) {
        const exists = await q(PAGE_EXISTS_QUERY, name) || [];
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
    const pages = spec.inPrefix != null ? "all" : spec.pages ?? "daily";
    const inPrefix = spec.inPrefix ?? null;
    const num = spec.num ?? 1;
    const { missingPage, rows } = await fetchAttr(name, pages, inPrefix);
    const startMs = start ? start.getTime() : null;
    const endMs = end.getTime();
    const byDate = /* @__PURE__ */ new Map();
    const skipped = [];
    for (const row of rows) {
      const date = resolveRowDate(row, pages, titleToDate);
      if (!date) continue;
      const t = date.getTime();
      if (t > endMs || startMs !== null && t < startMs) continue;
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
          editTime: row.editTime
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
      pageUid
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
          spec.attrs.map((name) => loadAttrSeries(name, spec, start, end))
        );
        return { series, start, end, error: null };
      } catch (err) {
        return {
          series: [],
          start,
          end,
          error: err instanceof Error ? err.message : String(err)
        };
      }
    },
    clear() {
      cache.clear();
    }
  };
}

// src/data/syntax.js
var KINDS = /* @__PURE__ */ new Set(["spark", "line", "area", "bar", "dots"]);
var RANGE_UNIT_DAYS = { d: 1, w: 7, m: 30, y: 365 };
var MAX_SERIES = 4;
function findChartMacro(blockString) {
  if (typeof blockString !== "string") return null;
  const startMatch = /\{\{\s*plot\s*:/i.exec(blockString);
  if (!startMatch) return null;
  let i = startMatch.index + startMatch[0].length;
  let bracketDepth = 0;
  while (i < blockString.length) {
    if (blockString.startsWith("[[", i)) {
      bracketDepth += 1;
      i += 2;
    } else if (bracketDepth > 0 && blockString.startsWith("]]", i)) {
      bracketDepth -= 1;
      i += 2;
    } else if (bracketDepth === 0 && blockString.startsWith("}}", i)) {
      return blockString.slice(startMatch.index, i + 2);
    } else {
      i += 1;
    }
  }
  return null;
}
function parseRangeToken(text) {
  if (typeof text !== "string") return null;
  const lower = text.toLowerCase();
  if (lower === "all") return { kind: "all" };
  const m = /^([1-9]\d*)([dwmy])$/.exec(lower);
  if (!m) return null;
  return { kind: "days", days: Number(m[1]) * RANGE_UNIT_DAYS[m[2]] };
}
function tokenize(body) {
  const tokens = [];
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i])) i += 1;
    if (i >= body.length) break;
    if (body[i] === ",") {
      tokens.push({ type: "comma", raw: "," });
      i += 1;
      continue;
    }
    if (body.startsWith("[[", i)) {
      const start2 = i;
      i += 2;
      let depth = 1;
      while (i < body.length && depth > 0) {
        if (body.startsWith("[[", i)) {
          depth += 1;
          i += 2;
        } else if (body.startsWith("]]", i)) {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      if (depth !== 0) return { error: 'unclosed "[["' };
      const value2 = body.slice(start2 + 2, i - 2);
      const hasColon2 = body.startsWith("::", i);
      if (hasColon2) i += 2;
      tokens.push({ type: "ref", value: value2, hasColon: hasColon2, raw: body.slice(start2, i) });
      continue;
    }
    const start = i;
    while (i < body.length && !/\s/.test(body[i]) && body[i] !== "," && !body.startsWith("[[", i)) {
      i += 1;
    }
    const raw = body.slice(start, i);
    const hasColon = raw.endsWith("::");
    const value = hasColon ? raw.slice(0, -2) : raw;
    tokens.push({ type: "word", value, hasColon, raw });
  }
  return { tokens };
}
function isOptionStart(tokens, idx) {
  const tok = tokens[idx];
  if (!tok || tok.type !== "word" || tok.hasColon) return false;
  const lower = tok.raw.toLowerCase();
  if (parseRangeToken(lower) || KINDS.has(lower)) return true;
  if (lower === "stats" || lower === "num" || lower === "avg" || lower === "pages" || lower === "scale") {
    return true;
  }
  const next = tokens[idx + 1];
  if (lower === "last" && next?.type === "word" && !next.hasColon && parseRangeToken(next.raw)) {
    return true;
  }
  if (lower === "in" && next?.type === "ref") return true;
  return false;
}
function resolveDefaultRange(rangeDefault) {
  if (rangeDefault && typeof rangeDefault === "object") return rangeDefault;
  return parseRangeToken(rangeDefault ?? "30d") ?? { kind: "days", days: 30 };
}
function resolveDefaultKind(kindDefault) {
  const lower = typeof kindDefault === "string" ? kindDefault.toLowerCase() : "spark";
  return KINDS.has(lower) ? lower : "spark";
}
function parsePositiveInt(tok) {
  if (!tok || tok.type !== "word" || tok.hasColon) return null;
  if (!/^[1-9]\d*$/.test(tok.raw)) return null;
  return Number(tok.raw);
}
function parseChartMacro(blockString, defaults = { range: "30d", kind: "spark" }) {
  const macro = findChartMacro(blockString);
  if (!macro) {
    return { ok: false, error: "missing {{plot: ...}} macro", raw: String(blockString ?? "") };
  }
  const raw = macro;
  const fail = (error) => ({ ok: false, error, raw });
  const colonIdx = macro.indexOf(":");
  const body = macro.slice(colonIdx + 1, -2).trim();
  if (!body) return fail("missing attribute name");
  const lexed = tokenize(body);
  if (lexed.error) return fail(lexed.error);
  const { tokens } = lexed;
  const attrs = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.type === "comma") return fail("empty attribute name");
    if (tok.type === "ref") {
      const name = tok.value.trim();
      if (!name) return fail("empty attribute name");
      attrs.push(name);
      i += 1;
    } else {
      if (isOptionStart(tokens, i) || /\d/.test(tok.raw)) {
        if (attrs.length === 0) {
          return fail(isOptionStart(tokens, i) ? "missing attribute name" : `unknown option "${tok.raw}"`);
        }
        return fail("empty attribute name");
      }
      const words = [];
      while (i < tokens.length && tokens[i].type === "word") {
        if (words.length > 0 && (isOptionStart(tokens, i) || /\d/.test(tokens[i].raw))) break;
        const w = tokens[i];
        words.push(w.value);
        i += 1;
        if (w.hasColon) break;
      }
      const name = words.join(" ").trim();
      if (!name) return fail("empty attribute name");
      attrs.push(name);
    }
    if (i < tokens.length && tokens[i].type === "comma") {
      i += 1;
      if (i >= tokens.length) return fail("empty attribute name");
      continue;
    }
    break;
  }
  if (attrs.length === 0) return fail("missing attribute name");
  if (attrs.length > MAX_SERIES) return fail(`at most ${MAX_SERIES} series allowed`);
  const spec = {
    attrs,
    range: resolveDefaultRange(defaults?.range),
    kind: resolveDefaultKind(defaults?.kind),
    num: 1,
    avg: null,
    pages: "daily",
    inPrefix: null,
    stats: false,
    scale: null
  };
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.type !== "word" || tok.hasColon) return fail(`unknown option "${tok.raw}"`);
    const lower = tok.raw.toLowerCase();
    if (lower === "last") {
      const next = tokens[i + 1];
      const range2 = next?.type === "word" && !next.hasColon ? parseRangeToken(next.raw) : null;
      if (!range2) return fail('expected range after "last"');
      spec.range = range2;
      i += 2;
      continue;
    }
    const range = parseRangeToken(lower);
    if (range) {
      spec.range = range;
      i += 1;
      continue;
    }
    if (KINDS.has(lower)) {
      spec.kind = lower;
      i += 1;
      continue;
    }
    if (lower === "stats") {
      spec.stats = true;
      i += 1;
      continue;
    }
    if (lower === "num") {
      const n = parsePositiveInt(tokens[i + 1]);
      if (n === null) return fail(`invalid num value "${tokens[i + 1]?.raw ?? ""}"`);
      spec.num = n;
      i += 2;
      continue;
    }
    if (lower === "avg") {
      const n = parsePositiveInt(tokens[i + 1]);
      if (n === null) return fail(`invalid avg value "${tokens[i + 1]?.raw ?? ""}"`);
      spec.avg = n;
      i += 2;
      continue;
    }
    if (lower === "pages") {
      const next = tokens[i + 1];
      const val = next?.type === "word" && !next.hasColon ? next.raw.toLowerCase() : null;
      if (val !== "daily" && val !== "all") {
        return fail(`invalid pages option "${next?.raw ?? ""}"`);
      }
      spec.pages = val;
      i += 2;
      continue;
    }
    if (lower === "in") {
      const next = tokens[i + 1];
      if (!next || next.type !== "ref" || next.hasColon || !next.value) {
        return fail('expected [[Prefix]] after "in"');
      }
      spec.inPrefix = next.value;
      i += 2;
      continue;
    }
    if (lower === "scale") {
      const next = tokens[i + 1];
      const val = next?.type === "word" && !next.hasColon ? next.raw.toLowerCase() : null;
      if (val !== "own" && val !== "shared") {
        return fail(`invalid scale option "${next?.raw ?? ""}"`);
      }
      spec.scale = val;
      i += 2;
      continue;
    }
    return fail(`unknown option "${tok.raw}"`);
  }
  if (spec.inPrefix !== null) spec.pages = "all";
  return { ok: true, spec };
}

// src/chart/scale.js
function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return p * (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10);
}
function niceTicks(min, max, count = 3) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { lo: 0, hi: 1, ticks: [0, 1] };
  if (min > max) [min, max] = [max, min];
  if (min === max) {
    const pad = Math.abs(min) * 0.05 || 1;
    min -= pad;
    max += pad;
  }
  const step = niceStep((max - min) / Math.max(1, count - 1));
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
  return { lo: ticks[0], hi: ticks[ticks.length - 1], ticks };
}
function xScale(t, t0, t1, x0, x1) {
  return t1 === t0 ? (x0 + x1) / 2 : x0 + (t - t0) / (t1 - t0) * (x1 - x0);
}
function nearestIndex(points, t) {
  if (!points.length) return -1;
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = lo + hi >> 1;
    if (points[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && t - points[lo - 1].t <= points[lo].t - t) lo -= 1;
  return lo;
}
function trailingMean(points, n) {
  const out = [];
  if (!(n >= 2)) return out;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    sum += points[i].value;
    if (i >= n) sum -= points[i - n].value;
    if (i >= n - 1) out.push({ t: points[i].t, value: sum / n });
  }
  return out;
}
function stats(points) {
  if (!points.length) return null;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const p of points) {
    if (p.value < min) min = p.value;
    if (p.value > max) max = p.value;
    sum += p.value;
  }
  return { min, avg: sum / points.length, max, n: points.length };
}
function segmentsByGap(points) {
  if (!points.length) return [];
  if (points.length < 2) return [points];
  const gaps = [];
  for (let i = 1; i < points.length; i++) gaps.push(points[i].t - points[i - 1].t);
  const sorted = [...gaps].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const limit = Math.max(3 * median, 2 * 864e5);
  const out = [[points[0]]];
  for (let i = 1; i < points.length; i++) {
    if (gaps[i - 1] > limit) out.push([]);
    out[out.length - 1].push(points[i]);
  }
  return out;
}
function decimals(values, cap = 2) {
  let d = 0;
  for (const v of values) {
    const s = String(+Number(v).toFixed(cap));
    const i = s.indexOf(".");
    if (i >= 0) d = Math.max(d, s.length - i - 1);
  }
  return Math.min(cap, d);
}

// src/chart/render.js
var SVG = "http://www.w3.org/2000/svg";
var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var MAX_DOTS = 60;
var H = 160;
var SPARK_W = 120;
var SPARK_H = 24;
var fmt = (v) => String(+Number(v).toFixed(2));
var fixed = (v, p) => Number(v).toFixed(p);
var prec = (s) => decimals(s.points.map((p) => p.value));
var withUnit = (v, u, p) => (p === void 0 ? fmt(v) : fixed(v, p)) + (u === "%" ? "%" : u ? ` ${u}` : "");
var shortDate = (t) => {
  const d = new Date(t);
  return `${MON[d.getMonth()]} ${d.getDate()}`;
};
var longDate = (t) => `${shortDate(t)}, ${new Date(t).getFullYear()}`;
var rangeLabel = (spec) => spec && spec.range && spec.range.kind === "days" ? ` in last ${spec.range.days}d` : "";
function renderChart(container, model, spec, { theme, onOpen } = {}) {
  const doc = container.ownerDocument || globalThis.document;
  const root = doc.createElement("div");
  const hidden = /* @__PURE__ */ new Set();
  let current = model;
  let width = 0;
  let geo = null;
  let hover = null;
  let observer = null;
  let loggedError = false;
  let destroyed = false;
  const spark = spec.kind === "spark";
  const svgEl = (name, attrs = {}, kids = []) => {
    const n = doc.createElementNS(SVG, name);
    for (const k in attrs) n.setAttribute(k, String(attrs[k]));
    for (const c of kids) n.appendChild(c);
    return n;
  };
  const htmlEl = (cls, text) => {
    const n = doc.createElement("div");
    n.setAttribute("class", cls);
    if (text !== void 0) n.textContent = text;
    return n;
  };
  const titled = (n, text) => {
    const t = doc.createElementNS(SVG, "title");
    t.textContent = text;
    n.appendChild(t);
    return n;
  };
  const clear = () => {
    while (root.firstChild) root.removeChild(root.firstChild);
  };
  function applyTheme() {
    root.setAttribute("class", `rac-root${spark ? " rac-spark" : ""}${theme && theme.dark ? " rac-dark" : ""}`);
    if (theme && root.style && root.style.setProperty) {
      (theme.accent || []).forEach((c, i) => root.style.setProperty(`--rac-c${i + 1}`, c));
      if (theme.grid) root.style.setProperty("--rac-grid", theme.grid);
      if (theme.muted) root.style.setProperty("--rac-muted", theme.muted);
    }
  }
  function frame(w, h, cls) {
    return svgEl("svg", { class: `rac-svg ${cls || ""}`.trim(), width: w, height: h, viewBox: `0 0 ${w} ${h}` });
  }
  function textState(text, title) {
    const n = htmlEl("rac-state", text);
    if (title) n.setAttribute("title", title);
    root.appendChild(n);
  }
  function skippedNote(series) {
    const rows = series.flatMap((s) => s.skipped || []);
    if (!rows.length) return;
    const n = htmlEl("rac-skipped", `${rows.length} skipped`);
    n.setAttribute("title", rows.map((r) => r.raw).join("\n"));
    root.appendChild(n);
  }
  function showError(err) {
    clear();
    geo = null;
    const msg = err && err.message ? err.message : String(err);
    if (!loggedError) {
      loggedError = true;
      try {
        console.error("[attr-charts]", err);
      } catch {
      }
    }
    textState("plot: error", msg);
  }
  function pathFor(pts, X, Y) {
    return pts.map((p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)} ${Y(p.value).toFixed(1)}`).join("");
  }
  function pathSegments(pts, X, Y) {
    return segmentsByGap(pts).map((seg) => pathFor(seg, X, Y)).join("");
  }
  function drawChart(vis, all) {
    const own = (spec.scale || (new Set(vis.map((s) => s.unit)).size > 1 ? "own" : "shared")) === "own" && vis.length > 1;
    const sideRight = own && vis.length > 1 ? 36 : 0;
    const padL = spark ? 1 : 40;
    const padR = spark ? 1 : 8 + sideRight;
    const padT = spark ? 2 : 16;
    const padB = spark ? 2 : 20;
    const W = spark ? SPARK_W : Math.max(120, width || container.clientWidth || 320);
    const Ht = spark ? SPARK_H : H;
    const x0 = padL;
    const x1 = W - padR;
    const top = padT;
    const bottom = Ht - padB;
    const allPts = vis.flatMap((s) => s.points);
    const t0 = current.start ? current.start.getTime() : Math.min(...allPts.map((p) => p.t));
    const t1 = current.end ? current.end.getTime() : Math.max(...allPts.map((p) => p.t));
    const X = (t) => xScale(t, t0, t1, x0, x1);
    const svg = frame(W, Ht);
    const grid = [];
    const labels = [];
    const ys = vis.map((s) => {
      const vals = s.points.map((p) => p.value);
      let lo = Math.min(...vals);
      let hi = Math.max(...vals);
      if (spec.kind === "bar") lo = Math.min(lo, 0);
      if (own || spark) {
        const flat = hi === lo;
        return { lo, hi, Y: (v) => flat ? (top + bottom) / 2 : bottom - (v - lo) / (hi - lo) * (bottom - top) };
      }
      return { lo, hi, Y: null };
    });
    if (!own) {
      const lo = Math.min(...ys.map((y) => y.lo));
      const hi = Math.max(...ys.map((y) => y.hi));
      if (spark) {
        const flat = hi === lo;
        const Y = (v) => flat ? (top + bottom) / 2 : bottom - (v - lo) / (hi - lo) * (bottom - top);
        ys.forEach((y) => y.Y = Y);
      } else {
        const t = niceTicks(lo, hi, 3);
        const Y = (v) => bottom - (v - t.lo) / (t.hi - t.lo) * (bottom - top);
        ys.forEach((y) => y.Y = Y);
        for (const v of t.ticks) {
          const y = Y(v);
          grid.push(svgEl("line", { class: "rac-grid", x1: x0, x2: x1, y1: y, y2: y }));
          const n = svgEl("text", { class: "rac-axis", x: x0 - 4, y: y + 3, "text-anchor": "end" });
          n.textContent = fmt(v);
          labels.push(n);
        }
      }
    } else if (!spark) {
      vis.forEach((s, i) => {
        const right = i % 2 === 1;
        const row = i >> 1;
        const idx = all.indexOf(s);
        const mk = (v, y) => {
          const n = svgEl("text", { class: `rac-axis rac-s${idx}`, x: right ? x1 + 4 : x0 - 4, y, "text-anchor": right ? "start" : "end" });
          n.textContent = fmt(v);
          return n;
        };
        labels.push(mk(ys[i].hi, top + 8 + row * 11), mk(ys[i].lo, bottom - row * 11));
      });
      grid.push(svgEl("line", { class: "rac-grid", x1: x0, x2: x1, y1: bottom, y2: bottom }));
    }
    grid.forEach((n) => svg.appendChild(n));
    const marks = [];
    const nBar = vis.length;
    const spanDays = Math.max(1, Math.round((t1 - t0) / 864e5) + 1);
    const bw = Math.max(1, Math.min(14, (x1 - x0) / spanDays * 0.8 / nBar));
    vis.forEach((s, i) => {
      const idx = all.indexOf(s);
      const cls = `rac-s${idx}`;
      const { Y } = ys[i];
      const pts = s.points;
      const pr = prec(s);
      const avg = spec.avg ? trailingMean(pts, spec.avg) : [];
      const mute = avg.length ? " rac-muted" : "";
      const kind = spark ? "line" : spec.kind;
      if (kind === "area") {
        const base = bottom;
        const d = segmentsByGap(pts).map((seg) => `${pathFor(seg, X, Y)}L${X(seg[seg.length - 1].t).toFixed(1)} ${base.toFixed(1)}L${X(seg[0].t).toFixed(1)} ${base.toFixed(1)}Z`).join("");
        marks.push(svgEl("path", { class: `rac-area ${cls}${mute}`, d }));
      }
      if (kind === "line" || kind === "area") {
        marks.push(svgEl("path", { class: `rac-line ${cls}${mute}`, d: pathSegments(pts, X, Y) }));
        if (!spark && pts.length <= MAX_DOTS) {
          for (const p of pts) marks.push(titled(svgEl("circle", { class: `rac-dot ${cls}${mute}`, cx: X(p.t), cy: Y(p.value), r: 2.5 }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
        }
      } else if (kind === "bar") {
        const base = own ? bottom : Y(Math.max(ys[i].lo, 0));
        for (const p of pts) {
          const y = Y(p.value);
          marks.push(titled(svgEl("rect", { class: `rac-bar ${cls}${mute}`, x: X(p.t) - bw * nBar / 2 + i * bw, y: Math.min(y, base), width: bw, height: Math.max(1, Math.abs(base - y)) }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
        }
      } else if (kind === "dots") {
        for (const p of pts) marks.push(titled(svgEl("circle", { class: `rac-dot ${cls}${mute}`, cx: X(p.t), cy: Y(p.value), r: 3 }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
      }
      if (avg.length) marks.push(svgEl("path", { class: `rac-avg ${cls}`, d: pathSegments(avg, X, Y) }));
      if (spark) {
        for (const p of pts) marks.push(titled(svgEl("circle", { class: "rac-pt", cx: X(p.t), cy: Y(p.value), r: 2.5 }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
      }
    });
    marks.forEach((n) => svg.appendChild(n));
    labels.forEach((n) => svg.appendChild(n));
    const lastText = vis.map((s) => withUnit(s.points[s.points.length - 1].value, s.unit, prec(s))).join(" · ");
    if (!spark) {
      const a = svgEl("text", { class: "rac-label", x: x0, y: Ht - 6, "text-anchor": "start" });
      a.textContent = shortDate(t0);
      const b = svgEl("text", { class: "rac-label", x: x1, y: Ht - 6, "text-anchor": "end" });
      b.textContent = shortDate(t1);
      const l = svgEl("text", { class: "rac-last", x: x1, y: 11, "text-anchor": "end" });
      l.textContent = lastText;
      const cross = svgEl("line", { class: "rac-cross", x1: 0, x2: 0, y1: top, y2: bottom, visibility: "hidden" });
      [a, b, l, cross].forEach((n) => svg.appendChild(n));
      geo = { svg, cross, X, ys, vis, x0, x1, top, bottom, t0, t1, W, Ht };
    } else {
      geo = null;
    }
    root.appendChild(svg);
    if (spark) {
      const l = doc.createElement("span");
      l.setAttribute("class", "rac-last");
      l.textContent = lastText;
      root.appendChild(l);
    }
    if (!spark) {
      const ro = htmlEl("rac-readout", "");
      ro.style.display = "none";
      root.appendChild(ro);
      geo.readout = ro;
    }
  }
  function legend(all) {
    const lg = htmlEl("rac-legend");
    all.forEach((s, i) => {
      if (s.missingPage) return;
      const item = htmlEl(`rac-leg${hidden.has(i) ? " rac-off" : ""}`);
      item.setAttribute("data-rac-series", String(i));
      const sw = doc.createElement("span");
      sw.setAttribute("class", `rac-swatch rac-sw${i}`);
      item.appendChild(sw);
      const nm = doc.createElement("span");
      nm.setAttribute("data-rac-series", String(i));
      nm.textContent = s.name;
      item.appendChild(nm);
      lg.appendChild(item);
    });
    root.appendChild(lg);
  }
  function statsLine(vis, all) {
    const row = htmlEl("rac-stats");
    for (const s of vis) {
      const st = stats(s.points);
      const sp = doc.createElement("span");
      sp.setAttribute("class", `rac-stat rac-s${all.indexOf(s)}`);
      const p = prec(s);
      sp.textContent = `${s.name} min ${fixed(st.min, p)} · avg ${fixed(st.avg, Math.max(p, 1))} · max ${fixed(st.max, p)} · n ${st.n}`;
      row.appendChild(sp);
    }
    root.appendChild(row);
  }
  function draw() {
    if (destroyed) return;
    try {
      clear();
      geo = null;
      hover = null;
      applyTheme();
      if (!current) {
        const f = frame(spark ? SPARK_W : Math.max(120, width || container.clientWidth || 320), spark ? SPARK_H : H, "rac-loading");
        root.appendChild(f);
        return;
      }
      if (current.error) return showError(current.error);
      const all = current.series || [];
      const real = all.filter((s) => !s.missingPage);
      const names = all.map((s) => s.name).join(", ");
      const missing = all.filter((s) => s.missingPage);
      if (!real.length) return textState(missing.map((s) => `plot: no page [[${s.name}]]`).join(" · ") || `${names} · no values${rangeLabel(spec)}`);
      const vis = real.filter((s) => !hidden.has(all.indexOf(s)) && s.points.length);
      const total = real.reduce((n, s) => n + s.points.length, 0);
      if (!total) {
        textState(`${real.map((s) => s.name).join(", ")} · no values${rangeLabel(spec)}`);
      } else if (Math.max(...real.map((s) => s.points.length)) < 2) {
        textState(
          real.filter((s) => s.points.length).map((s) => `${s.name} ${withUnit(s.points[0].value, s.unit)} (${shortDate(s.points[0].t)})`).join(" · ")
        );
      } else {
        if (vis.length) drawChart(vis, all);
        else root.appendChild(frame(spark ? SPARK_W : Math.max(120, width || container.clientWidth || 320), spark ? SPARK_H : H));
        if (!spark && real.length > 1) legend(all);
        if (spec.stats && vis.length) statsLine(vis, all);
      }
      missing.forEach((s) => textState(`plot: no page [[${s.name}]]`));
      skippedNote(real);
    } catch (err) {
      showError(err);
    }
  }
  function localX(ev) {
    const r = geo.svg.getBoundingClientRect();
    return ev.clientX - r.left;
  }
  function snap(x) {
    const t = geo.t0 + (x - geo.x0) / (geo.x1 - geo.x0 || 1) * (geo.t1 - geo.t0);
    let best = null;
    for (const s of geo.vis) {
      const i = nearestIndex(s.points, t);
      if (i >= 0 && (!best || Math.abs(s.points[i].t - t) < Math.abs(best - t))) best = s.points[i].t;
    }
    return best;
  }
  function moveHover(ev) {
    if (!geo) return;
    const t = snap(localX(ev));
    if (t === null) return;
    const rows = [];
    geo.vis.forEach((s) => {
      const i = nearestIndex(s.points, t);
      if (i >= 0 && s.points[i].t === t) rows.push({ s, p: s.points[i] });
    });
    hover = rows;
    const x = geo.X(t);
    geo.cross.setAttribute("x1", String(x));
    geo.cross.setAttribute("x2", String(x));
    geo.cross.setAttribute("visibility", "visible");
    geo.readout.textContent = [shortDate(t), ...rows.map((r) => `${r.s.name} ${withUnit(r.p.value, r.s.unit, prec(r.s))}`)].join(" · ");
    geo.readout.style.display = "block";
    geo.readout.style.left = `${Math.max(0, Math.min(x + 8, geo.W - 140))}px`;
  }
  function leaveHover() {
    if (!geo) return;
    hover = null;
    geo.cross.setAttribute("visibility", "hidden");
    geo.readout.style.display = "none";
  }
  function within(el, cls) {
    for (; el && el !== root; el = el.parentNode) {
      if (el.getAttribute && el.getAttribute("class") && el.getAttribute("class").split(" ").includes(cls)) return true;
    }
    return false;
  }
  function onClick(ev) {
    try {
      for (let el = ev.target; el && el !== root; el = el.parentNode) {
        const id = el.getAttribute && el.getAttribute("data-rac-series");
        if (id !== null && id !== void 0 && id !== "") {
          const i = Number(id);
          if (hidden.has(i)) hidden.delete(i);
          else hidden.add(i);
          draw();
          return;
        }
      }
      if (!geo) return;
      if (within(ev.target, "rac-readout")) {
        if (hover && hover.length && onOpen) onOpen(hover[0].p.uid, { main: !!ev.shiftKey });
        return;
      }
      const r = geo.svg.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      if (x < geo.x0 || x > geo.x1 || y < geo.top || y > geo.bottom) return;
      const t = snap(x);
      if (t === null) return;
      for (const s of geo.vis) {
        const i = nearestIndex(s.points, t);
        if (i >= 0 && s.points[i].t === t) {
          if (onOpen) onOpen(s.points[i].uid, { main: !!ev.shiftKey });
          return;
        }
      }
    } catch (err) {
      showError(err);
    }
  }
  applyTheme();
  container.appendChild(root);
  width = container.clientWidth || 0;
  if (!spark) {
    root.addEventListener("pointermove", moveHover, { passive: true });
    root.addEventListener("pointerleave", leaveHover, { passive: true });
    root.addEventListener("click", onClick);
  }
  draw();
  if (typeof ResizeObserver !== "undefined" && !spark) {
    observer = new ResizeObserver(() => {
      const w = container.clientWidth || 0;
      if (w && w !== width) {
        width = w;
        draw();
      }
    });
    observer.observe(container);
  }
  return {
    update(next) {
      if (destroyed) return;
      current = next;
      width = container.clientWidth || width;
      draw();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (observer) observer.disconnect();
      root.removeEventListener("pointermove", moveHover);
      root.removeEventListener("pointerleave", leaveHover);
      root.removeEventListener("click", onClick);
      if (root.parentNode) root.parentNode.removeChild(root);
      clear();
    }
  };
}

// src/chart/theme.js
var LIGHT = {
  dark: false,
  accent: ["#1b9e77", "#d95f02", "#7570b3", "#e7298a"],
  grid: "rgba(128, 128, 128, 0.28)",
  muted: "rgba(100, 100, 100, 0.85)"
};
var DARK = {
  dark: true,
  accent: ["#66c2a5", "#fc8d62", "#8da0cb", "#e78ac3"],
  grid: "rgba(160, 160, 160, 0.30)",
  muted: "rgba(180, 180, 180, 0.85)"
};
function parseColor(value) {
  const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?/i.exec(value || "");
  if (!m) return null;
  let a = m[4] === void 0 ? 1 : parseFloat(m[4]);
  if (m[4] && m[4].endsWith("%")) a /= 100;
  return { r: +m[1], g: +m[2], b: +m[3], a };
}
var has = (el, cls) => !!(el && el.classList && el.classList.contains(cls));
function resolveTheme(element) {
  const doc = element && element.ownerDocument || globalThis.document;
  const html = doc && doc.documentElement;
  const body = doc && doc.body;
  if (has(html, "bp3-dark") || has(body, "rm-dark-theme") || has(body, "roam-body") && has(body, "dark") || has(body, "bt-theme-dark")) {
    return { ...DARK, accent: [...DARK.accent] };
  }
  const view = doc && doc.defaultView || globalThis;
  for (let el = element; el; el = el.parentElement) {
    let c = null;
    try {
      c = parseColor(view.getComputedStyle(el).backgroundColor);
    } catch {
      c = null;
    }
    if (c && c.a > 0) {
      const lum = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
      return lum < 0.5 ? { ...DARK, accent: [...DARK.accent] } : { ...LIGHT, accent: [...LIGHT.accent] };
    }
  }
  return { ...LIGHT, accent: [...LIGHT.accent] };
}

// src/mount.js
var BUTTON_SELECTOR = "button.rm-xparser-default-plot";
var HIDDEN_CLASS = "rac-hidden-button";
var MACRO_START = /\{\{\s*plot\s*:/gi;
function blockUidFor(button) {
  const holder = button.closest?.("[id^='block-input-']") || button.closest?.(".roam-block[id]");
  const id = holder?.id;
  if (!id || id.length < 9) return null;
  return id.slice(-9);
}
function buttonIndexInBlock(button) {
  const block = button.closest?.(".roam-block") || button.closest?.("[id^='block-input-']");
  if (!block) return 0;
  const all = block.querySelectorAll(BUTTON_SELECTOR);
  const i = Array.prototype.indexOf.call(all, button);
  return i < 0 ? 0 : i;
}
function nthMacroSlice(blockString, index) {
  MACRO_START.lastIndex = 0;
  let m;
  let n = 0;
  while ((m = MACRO_START.exec(blockString)) !== null) {
    if (n === index) return blockString.slice(m.index);
    n += 1;
  }
  return blockString;
}
function startMount({
  doc = globalThis.document,
  api = globalThis.roamAlphaAPI,
  loader,
  getDefaults,
  lifecycle,
  MutationObserverCtor = globalThis.MutationObserver,
  IntersectionObserverCtor = globalThis.IntersectionObserver
}) {
  const mounts = /* @__PURE__ */ new Map();
  const pending = /* @__PURE__ */ new Set();
  let disposed = false;
  const io = IntersectionObserverCtor ? new IntersectionObserverCtor((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const entry = hostEntries.get(e.target);
      if (!entry) continue;
      io.unobserve(e.target);
      void load(entry);
    }
  }, { rootMargin: "200px" }) : null;
  const hostEntries = /* @__PURE__ */ new Map();
  const isConnected = (node) => typeof node.isConnected === "boolean" ? node.isConnected : doc.contains(node);
  function onOpen(uid, { main }) {
    try {
      if (main) api.ui.mainWindow.openBlock({ block: { uid } });
      else api.ui.rightSidebar.addWindow({ window: { type: "block", "block-uid": uid } });
    } catch (error) {
      console.error("[attr-charts] open failed", error);
    }
  }
  function draw(entry, model) {
    entry.chart = renderChart(entry.host, model, entry.spec, {
      theme: resolveTheme(entry.host),
      onOpen,
      onRefresh: () => {
        loader.clear();
        void load(entry);
      }
    });
  }
  async function load(entry) {
    if (entry.destroyed) return;
    entry.wanted = true;
    const token = ++entry.token;
    let model;
    try {
      model = await loader.loadSeries(entry.spec);
    } catch (error) {
      model = { series: [], start: null, end: /* @__PURE__ */ new Date(), error: error?.message || String(error) };
    }
    if (entry.destroyed || token !== entry.token) return;
    entry.model = model;
    entry.chart.update(model);
  }
  function destroy(entry) {
    if (entry.destroyed) return;
    entry.destroyed = true;
    if (io) io.unobserve(entry.host);
    hostEntries.delete(entry.host);
    try {
      entry.chart?.destroy();
    } catch (error) {
      console.error("[attr-charts] destroy failed", error);
    }
    entry.host.remove();
    entry.button.classList.remove(HIDDEN_CLASS);
    mounts.delete(entry.button);
  }
  async function mountButton(button) {
    if (disposed || mounts.has(button) || pending.has(button)) return;
    pending.add(button);
    try {
      const uid = blockUidFor(button);
      if (!uid) return;
      const index = buttonIndexInBlock(button);
      const pulled = await api.data.pull("[:block/string]", [":block/uid", uid]);
      if (disposed || !isConnected(button) || mounts.has(button)) return;
      const blockString = pulled?.[":block/string"];
      const parsed = typeof blockString === "string" ? parseChartMacro(nthMacroSlice(blockString, index), getDefaults()) : { ok: false, error: "block not found", raw: "" };
      const next = button.nextSibling;
      if (next?.classList?.contains("rac-host")) next.remove();
      const host = doc.createElement("div");
      const isSpark = parsed.ok && parsed.spec.kind === "spark";
      host.setAttribute("class", `rac-host${isSpark ? " rac-host-spark" : ""}`);
      button.parentNode.insertBefore(host, button.nextSibling);
      button.classList.add(HIDDEN_CLASS);
      const entry = { button, host, uid, spec: parsed.ok ? parsed.spec : null, chart: null, model: null, token: 0, destroyed: false, wanted: false };
      mounts.set(button, entry);
      hostEntries.set(host, entry);
      if (!parsed.ok) {
        const state = doc.createElement("div");
        state.setAttribute("class", "rac-root");
        const text = doc.createElement("div");
        text.setAttribute("class", "rac-state");
        text.textContent = `plot: ${parsed.error}`;
        text.setAttribute("title", parsed.raw);
        state.appendChild(text);
        host.appendChild(state);
        entry.chart = { update() {
        }, destroy() {
        } };
        return;
      }
      draw(entry, null);
      if (io) io.observe(host);
      else void load(entry);
    } catch (error) {
      console.error("[attr-charts] mount failed", error);
    } finally {
      pending.delete(button);
    }
  }
  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.matches?.(BUTTON_SELECTOR)) void mountButton(node);
    if (node.querySelectorAll) node.querySelectorAll(BUTTON_SELECTOR).forEach((b) => void mountButton(b));
  }
  function sweepRemoved() {
    for (const entry of [...mounts.values()]) {
      if (!isConnected(entry.button) || !isConnected(entry.host)) destroy(entry);
    }
  }
  const domObserver = new MutationObserverCtor((records) => {
    let removed = false;
    for (const r of records) {
      if (r.removedNodes && r.removedNodes.length) removed = true;
      for (const n of r.addedNodes) scan(n);
    }
    if (removed) sweepRemoved();
  });
  lifecycle.observer(domObserver, doc.body, { childList: true, subtree: true });
  const themeObserver = new MutationObserverCtor(() => {
    for (const entry of mounts.values()) {
      if (!entry.chart || !entry.spec) continue;
      entry.chart.destroy();
      draw(entry, entry.model);
    }
  });
  lifecycle.observer(themeObserver, doc.documentElement, { attributes: true, attributeFilter: ["class"] });
  themeObserver.observe(doc.body, { attributes: true, attributeFilter: ["class"] });
  doc.querySelectorAll(BUTTON_SELECTOR).forEach((b) => void mountButton(b));
  function refreshAll() {
    loader.clear();
    for (const entry of mounts.values()) if (entry.wanted && entry.spec) void load(entry);
  }
  function unmountAll() {
    disposed = true;
    if (io) io.disconnect();
    for (const entry of [...mounts.values()]) destroy(entry);
    hostEntries.clear();
  }
  return { refreshAll, unmountAll };
}

// src/settings.js
var SETTING_IDS = Object.freeze({
  defaultRange: "default-range",
  defaultKind: "default-kind"
});
var DEFAULTS = Object.freeze({ range: "30d", kind: "spark" });
async function initializeSettings(extensionAPI) {
  if (extensionAPI.settings.canSet === false) return;
  if (extensionAPI.settings.get(SETTING_IDS.defaultRange) == null) {
    await extensionAPI.settings.set(SETTING_IDS.defaultRange, DEFAULTS.range);
  }
  if (extensionAPI.settings.get(SETTING_IDS.defaultKind) == null) {
    await extensionAPI.settings.set(SETTING_IDS.defaultKind, DEFAULTS.kind);
  }
}
function getChartDefaults(extensionAPI) {
  const range = extensionAPI.settings.get(SETTING_IDS.defaultRange);
  const kind = extensionAPI.settings.get(SETTING_IDS.defaultKind);
  return {
    range: typeof range === "string" && range.trim() ? range.trim() : DEFAULTS.range,
    kind: typeof kind === "string" && kind ? kind : DEFAULTS.kind
  };
}
function createSettingsPanel() {
  return {
    tabTitle: "Attribute Charts",
    settings: [
      {
        id: SETTING_IDS.defaultRange,
        name: "Default range",
        description: "Range used when a chart names none, such as 30d, 12w, 6m, 1y or all.",
        action: { type: "input", placeholder: DEFAULTS.range }
      },
      {
        id: SETTING_IDS.defaultKind,
        name: "Default kind",
        description: "Chart kind used when a chart names none.",
        action: { type: "select", items: ["spark", "line", "area", "bar", "dots"] }
      }
    ]
  };
}

// src/extension.js
var COMMAND_LABEL = "Attribute Charts: Refresh all charts";
var VERSION_FLAG = "__ROAM_ATTR_CHARTS_VERSION";
var VERSION = true ? "0.1.0" : "development";
var activeLifecycle = null;
async function onload({ extensionAPI }) {
  if (!extensionAPI) throw new TypeError("Roam did not provide extensionAPI");
  if (activeLifecycle) await activeLifecycle.dispose();
  const lifecycle = createLifecycle();
  activeLifecycle = lifecycle;
  try {
    const roam = globalThis.roamAlphaAPI;
    await initializeSettings(extensionAPI);
    await lifecycle.settingsPanel(extensionAPI, createSettingsPanel());
    const asyncQ = roam.data.async?.q;
    const q = asyncQ ? (query, ...inputs) => roam.data.async.q(query, ...inputs) : (query, ...inputs) => roam.data.q(query, ...inputs);
    const loader = createLoader({ q, pageTitleToDate: roam.util.pageTitleToDate });
    const mount = startMount({
      api: roam,
      loader,
      getDefaults: () => getChartDefaults(extensionAPI),
      lifecycle
    });
    lifecycle.add(mount.unmountAll);
    await lifecycle.command(extensionAPI.ui.commandPalette, {
      label: COMMAND_LABEL,
      callback: () => mount.refreshAll()
    });
    globalThis[VERSION_FLAG] = VERSION;
    lifecycle.add(() => {
      delete globalThis[VERSION_FLAG];
    });
    console.info(`[attr-charts] Loaded v${VERSION}`);
  } catch (error) {
    if (activeLifecycle === lifecycle) activeLifecycle = null;
    await lifecycle.dispose().catch((cleanupError) => console.error(cleanupError));
    throw error;
  }
  return async () => {
    if (activeLifecycle === lifecycle) activeLifecycle = null;
    await lifecycle.dispose();
  };
}
async function onunload() {
  const lifecycle = activeLifecycle;
  activeLifecycle = null;
  if (lifecycle) await lifecycle.dispose();
  console.info("[attr-charts] Unloaded");
}
var extension_default = { onload, onunload };
export {
  extension_default as default,
  onload,
  onunload
};
