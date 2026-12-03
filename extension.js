/* Attribute Charts v0.2.1 | MIT | generated; edit src/ */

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

// src/data/syntax.js
var MACRO_START_SOURCE = "\\{\\{\\s*(?:\\[\\[plot\\]\\]|plot)\\s*(?::|\\}\\})";
var RANGE_PRESETS = ["7d", "30d", "90d", "6m", "1y", "all"];
var KINDS = /* @__PURE__ */ new Set(["spark", "line", "area", "bar", "dots"]);
var RANGE_UNIT_DAYS = { d: 1, w: 7, m: 30, y: 365 };
var MAX_SERIES = 4;
function findMacros(blockString) {
  if (typeof blockString !== "string") return [];
  const re = new RegExp(MACRO_START_SOURCE, "gi");
  const out = [];
  let m;
  while ((m = re.exec(blockString)) !== null) {
    const start = m.index;
    const afterStart = start + m[0].length;
    if (m[0].endsWith("}}")) {
      out.push({ start, end: afterStart, body: "" });
      continue;
    }
    let i = afterStart;
    let bracketDepth = 0;
    let end = -1;
    while (i < blockString.length) {
      if (blockString.startsWith("[[", i)) {
        bracketDepth += 1;
        i += 2;
      } else if (bracketDepth > 0 && blockString.startsWith("]]", i)) {
        bracketDepth -= 1;
        i += 2;
      } else if (bracketDepth === 0 && blockString.startsWith("}}", i)) {
        end = i + 2;
        break;
      } else {
        i += 1;
      }
    }
    if (end !== -1) {
      out.push({ start, end, body: blockString.slice(afterStart, end - 2).trim() });
      re.lastIndex = end;
    }
  }
  return out;
}
function parseRangeToken(text) {
  if (typeof text !== "string") return null;
  const lower = text.toLowerCase();
  if (lower === "all") return { kind: "all" };
  const m = /^([1-9]\d*)([dwmy])$/.exec(lower);
  if (!m) return null;
  return { kind: "days", days: Number(m[1]) * RANGE_UNIT_DAYS[m[2]] };
}
var PRESET_DAYS = /* @__PURE__ */ new Map();
for (const token of RANGE_PRESETS) {
  const parsed = parseRangeToken(token);
  if (parsed?.kind === "days") PRESET_DAYS.set(parsed.days, token);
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
function defaultSpec(defaults, attrs = []) {
  return {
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
}
function parseChartMacro(blockString, defaults = { range: "30d", kind: "spark" }) {
  const found = findMacros(blockString)[0];
  if (!found) {
    return { ok: false, error: "missing {{plot: ...}} macro", raw: String(blockString ?? "") };
  }
  const raw = blockString.slice(found.start, found.end);
  const fail = (error) => ({ ok: false, error, raw });
  const { body } = found;
  if (!body) return { ok: true, empty: true, spec: defaultSpec(defaults) };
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
  const spec = defaultSpec(defaults, attrs);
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
function canWriteBare(name) {
  if (!name || typeof name !== "string") return false;
  const parsed = parseChartMacro(`{{plot: ${name} 30d spark}}`);
  if (!parsed.ok || parsed.empty) return false;
  const s = parsed.spec;
  return s.attrs.length === 1 && s.attrs[0] === name && s.range.kind === "days" && s.range.days === 30 && s.kind === "spark" && s.num === 1 && s.avg === null && s.pages === "daily" && s.inPrefix === null && s.stats === false && s.scale === null;
}
function formatAttr(name) {
  return canWriteBare(name) ? name : `[[${name}]]`;
}
function serializeRange(range) {
  const r = resolveDefaultRange(range);
  if (r.kind === "all") return "all";
  return PRESET_DAYS.get(r.days) ?? `${r.days}d`;
}
function serializeSpec(spec) {
  const parts = [];
  if (Array.isArray(spec.attrs) && spec.attrs.length > 0) {
    parts.push(spec.attrs.map(formatAttr).join(", "));
  }
  parts.push(serializeRange(spec.range));
  parts.push(resolveDefaultKind(spec.kind));
  if (spec.num > 1) parts.push(`num ${spec.num}`);
  if (spec.avg != null && spec.avg > 0) parts.push(`avg ${spec.avg}`);
  if (spec.inPrefix) {
    parts.push(`in [[${spec.inPrefix}]]`);
  } else if (spec.pages === "all") {
    parts.push("pages all");
  }
  if (spec.stats) parts.push("stats");
  if (spec.scale === "own" || spec.scale === "shared") parts.push(`scale ${spec.scale}`);
  return parts.join(" ");
}
function replaceMacro(blockString, index, body) {
  if (typeof blockString !== "string" || !Number.isInteger(index) || index < 0) return null;
  const target = findMacros(blockString)[index];
  if (!target) return null;
  const trimmed = String(body ?? "").trim();
  const replacement = trimmed ? `{{plot: ${trimmed}}}` : "{{plot}}";
  return blockString.slice(0, target.start) + replacement + blockString.slice(target.end);
}

// src/extension-tools.js
var EXTENSION_TOOLS_KEY = "roam-attr-charts";
var PLOT_MACRO_DATALOG_RE = "(?i)\\{\\{\\s*(?:\\[\\[plot\\]\\]|plot)\\s*(?::|\\}\\})";
var PLOT_BLOCKS_QUERY = `[:find ?uid ?s ?page-uid ?page-title
 :where
 [(re-pattern "${PLOT_MACRO_DATALOG_RE}") ?re]
 [?b :block/string ?s]
 [(re-find ?re ?s)]
 [?b :block/uid ?uid]
 [?b :block/page ?p]
 [?p :block/uid ?page-uid]
 [?p :node/title ?page-title]]`;
var PLOT_BLOCKS_ON_PAGE_QUERY = `[:find ?uid ?s ?page-uid ?page-title
 :in $ ?page-uid
 :where
 [(re-pattern "${PLOT_MACRO_DATALOG_RE}") ?re]
 [?p :block/uid ?page-uid]
 [?p :node/title ?page-title]
 [?b :block/page ?p]
 [?b :block/string ?s]
 [(re-find ?re ?s)]
 [?b :block/uid ?uid]]`;
function computeSeriesStats(points) {
  if (!Array.isArray(points) || points.length === 0) {
    return { count: 0, min: null, max: null, mean: null, earliest: null, latest: null, delta: null };
  }
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const p of points) {
    if (p.value < min) min = p.value;
    if (p.value > max) max = p.value;
    sum += p.value;
  }
  const first = points[0];
  const last = points[points.length - 1];
  return {
    count: points.length,
    min,
    max,
    mean: Math.round(sum / points.length * 1e3) / 1e3,
    earliest: { date: first.date, value: first.value },
    latest: { date: last.date, value: last.value },
    delta: points.length >= 2 ? Math.round((last.value - first.value) * 1e3) / 1e3 : 0
  };
}
function normalizeSpecInput(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return "";
  if (/^\{\{/.test(trimmed)) return trimmed;
  return `{{plot: ${trimmed}}}`;
}
function clampLimit(raw, fallback = 50, max = 200) {
  if (!Number.isInteger(raw)) return fallback;
  return Math.max(1, Math.min(max, raw));
}
function isValidOrder(order) {
  return order === "first" || order === "last" || Number.isInteger(order) && order >= 0;
}
function pullEntity(roam, pattern, entity) {
  const pull = roam?.data?.pull || roam?.pull;
  if (typeof pull !== "function") return null;
  return pull.call(roam.data || roam, pattern, entity);
}
function createAttrChartsExtensionTools({ roam, q, loader, getDefaults, version = "0.2.1" } = {}) {
  const runQ = q || ((query, ...inputs) => roam?.data?.q?.(query, ...inputs));
  const tools = [
    {
      name: "ac_list_charts",
      readOnly: true,
      description: "List attribute chart macro blocks across the graph or on one page, with parsed specs.",
      parameters: {
        type: "object",
        properties: {
          page_uid: { type: "string", description: "Optional page uid to restrict the search." },
          limit: { type: "integer", minimum: 1, maximum: 200, description: "Max charts to return (default 50)." }
        },
        additionalProperties: false
      },
      async execute({ page_uid, limit } = {}) {
        const cap = clampLimit(limit, 50, 200);
        const rawRows = page_uid ? await runQ(PLOT_BLOCKS_ON_PAGE_QUERY, String(page_uid).trim()) || [] : await runQ(PLOT_BLOCKS_QUERY) || [];
        const matchedRows = rawRows.filter((row) => Array.isArray(row) && findMacros(row[1]).length > 0);
        const defaults = getDefaults?.() || { range: "30d", kind: "spark" };
        const charts = matchedRows.slice(0, cap).map(([uid, str, pageUid, pageTitle]) => {
          const parsed = parseChartMacro(str, defaults);
          return {
            uid,
            pageUid,
            pageTitle,
            raw: str,
            parsedOk: parsed.ok,
            ...parsed.ok ? { empty: Boolean(parsed.empty), spec: parsed.spec } : { error: parsed.error }
          };
        });
        return { charts, count: charts.length, total: matchedRows.length, truncated: matchedRows.length > charts.length };
      }
    },
    {
      name: "ac_query_series",
      readOnly: true,
      description: "Evaluate a plot spec (e.g. 'HRV 90d line') and return numeric series and summary stats.",
      parameters: {
        type: "object",
        required: ["spec"],
        properties: {
          spec: { type: "string", minLength: 1, description: "Plot spec body or full plot macro." },
          include_points: { type: "boolean", description: "Include individual data points (default true, capped by max_points)." },
          max_points: { type: "integer", minimum: 1, maximum: 500, description: "Max recent points per series when include_points is true (default 120)." }
        },
        additionalProperties: false
      },
      async execute({ spec, include_points = true, max_points } = {}) {
        const defaults = getDefaults?.() || { range: "30d", kind: "spark" };
        const parsed = parseChartMacro(normalizeSpecInput(spec), defaults);
        if (!parsed.ok) return { ok: false, error: parsed.error };
        if (parsed.empty) return { ok: false, error: "Chart spec has no attribute name." };
        const loaded = await loader.loadSeries(parsed.spec);
        if (loaded.error) return { ok: false, error: loaded.error };
        const pointCap = clampLimit(max_points, 120, 500);
        return {
          ok: true,
          normalizedMacro: `{{plot: ${serializeSpec(parsed.spec)}}}`,
          start: loaded.start ? dateKey(loaded.start) : null,
          end: loaded.end ? dateKey(loaded.end) : null,
          series: loaded.series.map((s) => {
            const totalPoints = s.points.length;
            const points = totalPoints > pointCap ? s.points.slice(totalPoints - pointCap) : s.points;
            return {
              name: s.name,
              unit: s.unit,
              missingPage: s.missingPage,
              stats: computeSeriesStats(s.points),
              skippedCount: s.skipped.length,
              totalPoints,
              ...include_points !== false ? { points, pointsTruncated: totalPoints > points.length } : {}
            };
          })
        };
      }
    },
    {
      name: "ac_insert_chart",
      description: "Validate a plot spec and create a new chart block under parent_uid, or splice an existing chart block via block_uid.",
      parameters: {
        type: "object",
        required: ["spec"],
        properties: {
          spec: { type: "string", minLength: 1, description: "Plot spec body or full plot macro." },
          parent_uid: { type: "string", description: "Parent block/page uid for creating a new chart block." },
          block_uid: { type: "string", description: "Existing chart (or empty) block uid to update in place." },
          order: { type: ["integer", "string"], description: "Insert order for new block (non-negative integer, 'first', or 'last'; default 'last')." }
        },
        additionalProperties: false
      },
      async execute({ spec, parent_uid, block_uid, order = "last" } = {}, context) {
        const hasParent = typeof parent_uid === "string" && parent_uid.trim() !== "";
        const hasBlock = typeof block_uid === "string" && block_uid.trim() !== "";
        if (!hasParent && !hasBlock) {
          return { ok: false, error: "Either parent_uid or block_uid is required." };
        }
        if (hasParent && hasBlock) {
          return { ok: false, error: "Specify either parent_uid or block_uid, not both." };
        }
        const defaults = getDefaults?.() || { range: "30d", kind: "spark" };
        const parsed = parseChartMacro(normalizeSpecInput(spec), defaults);
        if (!parsed.ok) return { ok: false, error: parsed.error };
        if (parsed.empty) return { ok: false, error: "Chart spec has no attribute name." };
        const body = serializeSpec(parsed.spec);
        const macro = `{{plot: ${body}}}`;
        const userUid = typeof context?.tokenUserUid === "string" && context.tokenUserUid.trim() ? context.tokenUserUid.trim() : void 0;
        if (hasBlock) {
          const targetUid = block_uid.trim();
          const existing = pullEntity(roam, "[:block/uid :block/string :node/title]", [":block/uid", targetUid]);
          if (!existing?.[":block/uid"]) {
            return { ok: false, error: `Block "${targetUid}" not found.` };
          }
          if (existing[":node/title"] != null || typeof existing[":block/string"] !== "string") {
            return { ok: false, error: `Target "${targetUid}" is a page, not a block.` };
          }
          const currentString = existing[":block/string"];
          if (currentString.trimStart().startsWith("BT_attr")) {
            return { ok: false, error: `Refused to overwrite BT_attr block "${targetUid}".` };
          }
          let nextString;
          if (findMacros(currentString).length > 0) {
            nextString = replaceMacro(currentString, 0, body);
          } else if (currentString.trim() === "") {
            nextString = macro;
          } else {
            return {
              ok: false,
              error: `Refused to overwrite non-chart block "${targetUid}". Target an existing plot block, an empty block, or pass parent_uid to create a new block.`
            };
          }
          await roam.data.block.update({
            block: { uid: targetUid, string: nextString, ...userUid ? { "user-uid": userUid } : {} }
          });
          return { ok: true, action: "updated", uid: targetUid, macro, blockString: nextString };
        }
        if (!isValidOrder(order)) {
          return { ok: false, error: `Invalid order "${order}". Use a non-negative integer, "first", or "last".` };
        }
        const targetParent = parent_uid.trim();
        const parentExists = pullEntity(roam, "[:block/uid]", [":block/uid", targetParent]);
        if (!parentExists?.[":block/uid"]) {
          return { ok: false, error: `Parent "${targetParent}" not found.` };
        }
        const newUid = roam.util.generateUID();
        await roam.data.block.create({
          location: { "parent-uid": targetParent, order },
          block: { uid: newUid, string: macro, ...userUid ? { "user-uid": userUid } : {} }
        });
        return { ok: true, action: "created", uid: newUid, parentUid: targetParent, macro };
      }
    }
  ];
  return {
    name: "Attribute Charts",
    version,
    description: "Charts numeric Name:: attribute values from daily pages (weight, HRV, sleep) as {{plot}} blocks, and reads those series with summary stats.",
    group: "Charts",
    guide: "Reads numbers from `Name:: value` blocks on daily pages and draws {{plot: SPEC}} charts. SPEC grammar: `ATTR[, ATTR...] [RANGE] [KIND] [OPTIONS]`. Up to 4 attribute names, case sensitive (weight and Weight differ); write [[Name]] when a name holds digits or an option word. RANGE: Nd, Nw, Nm, Ny or all, optionally after `last` (default 30d). KIND: spark, line, area, bar or dots (default spark). OPTIONS: num N (Nth number in the value), avg N (N-point trailing mean), stats, pages all (non-daily pages too), in [[Prefix]], scale own|shared. Example: `HRV, RHR 90d line avg 7 stats`. Call ac_list_charts to find existing charts, ac_query_series to answer questions with values and stats, ac_insert_chart to create (parent_uid) or update (block_uid) a chart. No tool lists attribute names: search blocks for `Name::` if unsure. Never hand-write {{plot}} blocks; ac_insert_chart validates the spec.",
    keywords: [
      "chart",
      "charts",
      "plot",
      "graph",
      "trend",
      "series",
      "sparkline",
      "attribute",
      "metrics",
      "weight",
      "hrv",
      "sleep",
      "spark",
      "line",
      "area",
      "bar",
      "dots",
      "line chart",
      "bar chart",
      "moving average",
      "stats",
      "daily notes"
    ],
    examples: [
      "show me a chart of my weight attribute",
      "graph my sleep for the past month",
      "how has my HRV trended over the last 3 months",
      "add a line chart of HRV and RHR for 90 days with a 7-day average",
      "what was my average weight over the last 2 weeks",
      "list the charts on this page",
      "change this chart to a bar chart"
    ],
    tools
  };
}
function installAttrChartsExtensionTools(win, registration) {
  if (!win) return () => {
  };
  const registry = win.RoamExtensionTools = win.RoamExtensionTools || {};
  registry[EXTENSION_TOOLS_KEY] = registration;
  return () => {
    if (win.RoamExtensionTools?.[EXTENSION_TOOLS_KEY] === registration) {
      delete win.RoamExtensionTools[EXTENSION_TOOLS_KEY];
    }
  };
}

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

// src/data/attrs.js
var NUMERIC_ATTRS_QUERY = String.raw`[:find ?title (count ?b)
 :where [?b :block/refs ?a] [?a :node/title ?title] [?b :block/string ?s]
        [(str ?title "::") ?pre] [(clojure.string/starts-with? ?s ?pre)]
        [(re-pattern "::\\s*-?\\d") ?re] [(re-find ?re ?s)]]`;
function createAttrIndex({ q, ttlMs = 6e4, now = Date.now }) {
  let cached = null;
  let fetchedAt = 0;
  let inflight = null;
  return {
    list() {
      if (inflight) return inflight;
      if (cached && now() - fetchedAt < ttlMs) return Promise.resolve(cached);
      const req = (async () => {
        const rows = await q(NUMERIC_ATTRS_QUERY) || [];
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
    }
  };
}

// src/data/comments.js
var COMMENTS_QUERY = `[:find ?tuid ?ruid ?rs ?rt
 :in $ [?tuid ...]
 :where [?t :block/uid ?tuid] [?c :block/refs ?t]
        [?c :block/parents ?rc] [?rc :block/string "[[roam/comments]]"]
        [?c :block/children ?r] [?r :block/uid ?ruid] [?r :block/string ?rs]
        [(get-else $ ?r :create/time 0) ?rt]]`;
var CHUNK_SIZE = 400;
function createComments({ q, addComment, ttlMs = 6e4, now = Date.now }) {
  const cache = /* @__PURE__ */ new Map();
  const uidEpochs = /* @__PURE__ */ new Map();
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
    const seen = /* @__PURE__ */ new Set();
    for (const uid of uids || []) {
      if (typeof uid !== "string" || !uid || seen.has(uid)) continue;
      seen.add(uid);
      unique.push(uid);
    }
    const nowMs = now();
    const missing = unique.filter((uid) => !isFresh(uid, nowMs));
    const fetched = /* @__PURE__ */ new Map();
    for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
      const chunk = missing.slice(i, i + CHUNK_SIZE);
      const startEpoch = epoch;
      const startUidEpochs = new Map(chunk.map((u) => [u, uidEpochs.get(u) ?? 0]));
      const rows = await q(COMMENTS_QUERY, chunk) || [];
      const grouped = /* @__PURE__ */ new Map();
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
          time: typeof createTime === "number" && Number.isFinite(createTime) ? createTime : 0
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
    const out = /* @__PURE__ */ new Map();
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

// src/chart/popover.js
var STOP = ["keydown", "keyup", "keypress", "beforeinput", "input", "paste", "copy", "cut"];
var MAX_REPLIES = 3;
var inside = (box, n) => {
  for (; n; n = n.parentNode) if (n === box) return true;
  return false;
};
function createPopover(root, { onOpen, onComment, onClose } = {}) {
  const doc = root.ownerDocument || globalThis.document;
  let el = null;
  let dateEl = null;
  let rowsBox = null;
  let errBox = null;
  let input = null;
  let send = null;
  let view = null;
  let targetKey = null;
  let pending = false;
  let docDown = null;
  const local = /* @__PURE__ */ new Map();
  const make = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.setAttribute("class", cls);
    if (text !== void 0) n.textContent = text;
    return n;
  };
  const button = (cls, label, text) => {
    const b = make("button", cls, text);
    b.setAttribute("type", "button");
    b.setAttribute("title", label);
    b.setAttribute("aria-label", label);
    return b;
  };
  const attrUp = (n, name) => {
    for (; n && n !== el; n = n.parentNode) {
      const v = n.getAttribute && n.getAttribute(name);
      if (v !== null && v !== void 0) return v;
    }
    return null;
  };
  const target = () => view && view.rows.find((r) => r.key === targetKey) || view && view.rows[0] || null;
  function repliesFor(row) {
    const extra = local.get(row.uid);
    const shown = extra && row.replies.length <= extra.base ? row.replies.concat(extra.items) : row.replies;
    if (extra && !(row.replies.length <= extra.base)) local.delete(row.uid);
    return shown;
  }
  function renderRows() {
    while (rowsBox.firstChild) rowsBox.removeChild(rowsBox.firstChild);
    const multi = view.rows.length > 1 && !!onComment;
    for (const r of view.rows) {
      const box = make("div", "rac-pop-item");
      const row = make("div", `rac-pop-row${multi && r === target() ? " rac-pop-target" : ""}`);
      row.appendChild(make("span", `rac-swatch rac-sw${r.key}`));
      const name = make("span", "rac-pop-name", r.name);
      if (multi) name.setAttribute("data-pop-pick", String(r.key));
      row.appendChild(name);
      row.appendChild(make("span", "rac-pop-value", r.value));
      if (onOpen) {
        const open = button("rac-pop-open", `Open ${r.name} block`, "Open");
        open.setAttribute("data-pop-open", r.uid);
        row.appendChild(open);
      }
      box.appendChild(row);
      const replies = repliesFor(r);
      if (replies.length) {
        const list = make("div", "rac-pop-replies");
        replies.slice(-MAX_REPLIES).forEach((t) => list.appendChild(make("div", "rac-pop-reply", t)));
        if (replies.length > MAX_REPLIES) list.appendChild(make("div", "rac-pop-more", `+${replies.length - MAX_REPLIES} more`));
        box.appendChild(list);
      }
      rowsBox.appendChild(box);
    }
  }
  function syncComposer() {
    if (!input) return;
    const t = target();
    if (t) input.setAttribute("placeholder", `Comment on ${t.name}…`);
    input.disabled = pending;
    send.disabled = pending;
  }
  function submit() {
    const t = target();
    const text = input.value.trim();
    if (pending || !t || !text) return;
    const mine = el;
    const focused = doc.activeElement === input;
    pending = true;
    errBox.textContent = "";
    errBox.style.display = "none";
    syncComposer();
    let p;
    try {
      p = Promise.resolve(onComment(t.uid, text));
    } catch (err) {
      p = Promise.reject(err);
    }
    p.then(
      () => {
        if (el !== mine) return;
        pending = false;
        input.value = "";
        const extra = local.get(t.uid) || { base: t.replies.length, items: [] };
        extra.items.push(text);
        local.set(t.uid, extra);
        renderRows();
        syncComposer();
        if (focused && input.focus) input.focus();
      },
      (err) => {
        if (el !== mine) return;
        pending = false;
        errBox.textContent = err && err.message ? err.message : String(err);
        errBox.style.display = "block";
        syncComposer();
        if (focused && input.focus) input.focus();
      }
    );
  }
  function onClick(ev) {
    ev.stopPropagation();
    const act = attrUp(ev.target, "data-pop-act");
    if (act === "close") return close();
    if (act === "send") return submit();
    const uid = attrUp(ev.target, "data-pop-open");
    if (uid !== null) {
      if (onOpen) onOpen(uid, { main: !!ev.shiftKey });
      return;
    }
    const key = attrUp(ev.target, "data-pop-pick");
    if (key !== null) {
      targetKey = Number(key);
      renderRows();
      syncComposer();
    }
  }
  function onKeydown(ev) {
    ev.stopPropagation();
    if (ev.key === "Escape") {
      close();
    } else if (ev.key === "Enter" && ev.target === input && !ev.isComposing) {
      if (ev.preventDefault) ev.preventDefault();
      submit();
    }
  }
  const stop = (ev) => ev.stopPropagation();
  function onDocDown(ev) {
    if (!inside(root, ev.target)) close();
  }
  function build() {
    el = make("div", "rac-pop");
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Point details");
    const head = make("div", "rac-pop-head");
    dateEl = make("span", "rac-pop-date");
    const x = button("rac-pop-close", "Close", "×");
    x.setAttribute("data-pop-act", "close");
    head.appendChild(dateEl);
    head.appendChild(x);
    rowsBox = make("div", "rac-pop-rows");
    el.appendChild(head);
    el.appendChild(rowsBox);
    errBox = make("div", "rac-pop-error");
    errBox.setAttribute("role", "alert");
    errBox.style.display = "none";
    if (onComment) {
      const form = make("div", "rac-pop-form");
      input = make("input", "rac-pop-input");
      input.setAttribute("type", "text");
      input.setAttribute("aria-label", "Comment");
      send = button("rac-pop-send", "Comment", "Comment");
      send.setAttribute("data-pop-act", "send");
      form.appendChild(input);
      form.appendChild(send);
      el.appendChild(errBox);
      el.appendChild(form);
    }
    STOP.filter((t) => t !== "keydown").forEach((t) => el.addEventListener(t, stop));
    el.addEventListener("keydown", onKeydown);
    el.addEventListener("click", onClick);
    root.appendChild(el);
    docDown = onDocDown;
    doc.addEventListener("pointerdown", docDown, true);
  }
  function teardown() {
    if (!el) return false;
    doc.removeEventListener("pointerdown", docDown, true);
    STOP.filter((t) => t !== "keydown").forEach((t) => el.removeEventListener(t, stop));
    el.removeEventListener("keydown", onKeydown);
    el.removeEventListener("click", onClick);
    if (el.parentNode) el.parentNode.removeChild(el);
    el = dateEl = rowsBox = errBox = input = send = view = null;
    docDown = null;
    targetKey = null;
    pending = false;
    local.clear();
    return true;
  }
  function show(next) {
    const fresh = !el;
    if (fresh) build();
    if (view && view.date !== next.date && !pending) {
      if (input) input.value = "";
      errBox.textContent = "";
      errBox.style.display = "none";
    }
    view = next;
    if (!view.rows.some((r) => r.key === targetKey)) targetKey = view.rows[0].key;
    dateEl.textContent = view.date;
    el.style.left = `${Math.round(view.left)}px`;
    el.style.top = `${Math.round(view.top)}px`;
    el.style.width = `${Math.round(view.width)}px`;
    renderRows();
    syncComposer();
  }
  function close() {
    if (teardown() && onClose) onClose();
  }
  return {
    show,
    close,
    destroy: teardown,
    isOpen: () => !!el,
    node: () => el
  };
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
var NOTE_MAX = 80;
var STOPPED = ["mousedown", "mouseup", "pointerdown", "pointerup", "dblclick"];
var ICONS = {
  edit: "M2.5 13.5l.5-3 7-7 2.5 2.5-7 7zM9 5l2.5 2.5",
  text: "M3 4h10M8 4v9",
  refresh: "M13 8a5 5 0 11-1.6-3.7M13 2.5V5h-2.5"
};
var cut = (t) => t.length > NOTE_MAX ? `${t.slice(0, NOTE_MAX - 1)}…` : t;
var rangeLabel = (spec) => spec && spec.range && spec.range.kind === "days" ? ` in last ${spec.range.days}d` : "";
function renderChart(container, model, spec, { theme, onOpen, onEdit, onEditText, onRefresh, onComment, comments } = {}) {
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
  let notes = comments || /* @__PURE__ */ new Map();
  let pinned = null;
  let toolsEl = null;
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
  const repliesOf = (uid) => notes && notes.get && notes.get(uid) || [];
  const clear = () => {
    const keep = pop.node();
    const doomed = [];
    for (let n = root.firstChild; n; n = n.nextSibling) if (n !== keep) doomed.push(n);
    doomed.forEach((n) => root.removeChild(n));
    toolsEl = null;
  };
  const resetCross = () => {
    if (geo) geo.cross.setAttribute("visibility", "hidden");
  };
  const pop = createPopover(root, {
    onOpen,
    onComment,
    onClose: () => {
      pinned = null;
      resetCross();
    }
  });
  function toolButton(act, label, cls) {
    const b = doc.createElement("button");
    b.setAttribute("type", "button");
    b.setAttribute("class", `rac-tool ${cls || ""}`.trim());
    b.setAttribute("data-rac-act", act);
    b.setAttribute("title", label);
    b.setAttribute("aria-label", label);
    const icon = svgEl("svg", { class: "rac-icon", width: 14, height: 14, viewBox: "0 0 16 16", "aria-hidden": "true" }, [
      svgEl("path", { d: ICONS[act === "edit" ? "edit" : act === "text" ? "text" : "refresh"], fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round" })
    ]);
    b.appendChild(icon);
    return b;
  }
  function tools() {
    if (spark || toolsEl || !(onEdit || onEditText || onRefresh)) return;
    toolsEl = htmlEl("rac-tools");
    if (onEdit) toolsEl.appendChild(toolButton("edit", "Edit chart"));
    if (onEditText) toolsEl.appendChild(toolButton("text", "Edit text"));
    if (onRefresh) toolsEl.appendChild(toolButton("refresh", "Refresh"));
    root.appendChild(toolsEl);
  }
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
    pop.close();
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
    tools();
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
      const barBase = own ? bottom : Y(Math.max(ys[i].lo, 0));
      const segs = kind === "line" || kind === "area" ? segmentsByGap(pts) : [];
      if (kind === "area") {
        const base = bottom;
        const d = segs.filter((seg) => seg.length > 1).map((seg) => `${pathFor(seg, X, Y)}L${X(seg[seg.length - 1].t).toFixed(1)} ${base.toFixed(1)}L${X(seg[0].t).toFixed(1)} ${base.toFixed(1)}Z`).join("");
        marks.push(svgEl("path", { class: `rac-area ${cls}${mute}`, d }));
      }
      if (kind === "line" || kind === "area") {
        marks.push(svgEl("path", { class: `rac-line ${cls}${mute}`, d: segs.map((seg) => pathFor(seg, X, Y)).join("") }));
        if (!spark && pts.length <= MAX_DOTS) {
          for (const p of pts) marks.push(titled(svgEl("circle", { class: `rac-dot ${cls}${mute}`, cx: X(p.t), cy: Y(p.value), r: 2.5 }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
        } else {
          for (const seg of segs) {
            if (seg.length !== 1) continue;
            const p = seg[0];
            marks.push(titled(svgEl("circle", { class: `rac-dot ${cls}${mute}`, cx: X(p.t), cy: Y(p.value), r: spark ? 1.5 : 2.5 }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
          }
        }
      } else if (kind === "bar") {
        for (const p of pts) {
          const y = Y(p.value);
          marks.push(titled(svgEl("rect", { class: `rac-bar ${cls}${mute}`, x: X(p.t) - bw * nBar / 2 + i * bw, y: Math.min(y, barBase), width: bw, height: Math.max(1, Math.abs(barBase - y)) }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
        }
      } else if (kind === "dots") {
        for (const p of pts) marks.push(titled(svgEl("circle", { class: `rac-dot ${cls}${mute}`, cx: X(p.t), cy: Y(p.value), r: 3 }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
      }
      if (avg.length) marks.push(svgEl("path", { class: `rac-avg ${cls}`, d: pathSegments(avg, X, Y) }));
      if (!spark) {
        for (const p of pts) {
          if (!repliesOf(p.uid).length) continue;
          marks.push(
            kind === "bar" ? svgEl("circle", { class: `rac-note ${cls}`, cx: X(p.t) - bw * nBar / 2 + i * bw + bw / 2, cy: Math.min(Y(p.value), barBase) - 6, r: 3 }) : svgEl("circle", { class: `rac-note ${cls}`, cx: X(p.t), cy: Y(p.value), r: 5 })
          );
        }
      }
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
      if (onEdit) root.appendChild(toolButton("edit", "Edit chart", "rac-tool-spark"));
    }
    if (!spark) {
      const ro = htmlEl("rac-readout");
      geo.line = htmlEl("rac-readout-line", "");
      geo.note = htmlEl("rac-readout-note", "");
      geo.note.style.display = "none";
      ro.appendChild(geo.line);
      ro.appendChild(geo.note);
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
        pop.close();
        return;
      }
      if (current.error) return showError(current.error);
      const all = current.series || [];
      const real = all.filter((s) => !s.missingPage);
      const names = all.map((s) => s.name).join(", ");
      const missing = all.filter((s) => s.missingPage);
      if (!real.length) {
        textState(missing.map((s) => `plot: no page [[${s.name}]]`).join(" · ") || `${names} · no values${rangeLabel(spec)}`);
        tools();
        return pop.close();
      }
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
      tools();
      syncPop();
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
  function rowsAt(t) {
    const rows = [];
    geo.vis.forEach((s) => {
      const i = nearestIndex(s.points, t);
      if (i >= 0 && s.points[i].t === t) rows.push({ s, p: s.points[i] });
    });
    return rows;
  }
  function placeCross(x) {
    geo.cross.setAttribute("x1", String(x));
    geo.cross.setAttribute("x2", String(x));
    geo.cross.setAttribute("visibility", "visible");
  }
  function moveHover(ev) {
    if (!geo) return;
    const box = pop.node();
    for (let n = ev.target; box && n && n !== root; n = n.parentNode) {
      if (n === box) return leaveHover();
    }
    const t = snap(localX(ev));
    if (t === null) return;
    const rows = rowsAt(t);
    hover = rows;
    const x = geo.X(t);
    placeCross(x);
    geo.line.textContent = [shortDate(t), ...rows.map((r) => `${r.s.name} ${withUnit(r.p.value, r.s.unit, prec(r.s))}`)].join(" · ");
    const newest = rows.flatMap((r) => repliesOf(r.p.uid)).reduce((a, b) => a && (a.time || 0) > (b.time || 0) ? a : b, null);
    geo.note.textContent = newest ? cut(newest.text) : "";
    geo.note.style.display = newest ? "block" : "none";
    geo.readout.style.display = "block";
    const reserve = (geo.readout.offsetWidth || 140) + (toolsEl ? 96 : 0);
    geo.readout.style.left = `${Math.max(0, Math.min(x + 8, geo.W - reserve))}px`;
  }
  function leaveHover() {
    if (!geo) return;
    hover = null;
    if (pinned === null) resetCross();
    else placeCross(geo.X(pinned));
    geo.readout.style.display = "none";
  }
  function syncPop() {
    if (pinned === null) return;
    const rows = geo ? rowsAt(pinned) : [];
    if (!rows.length) return pop.close();
    const x = geo.X(pinned);
    placeCross(x);
    const w = Math.min(260, geo.W - 8);
    const left = x + 10 + w <= geo.W ? x + 10 : x - 10 - w;
    pop.show({
      date: longDate(pinned),
      left: Math.max(0, Math.min(left, geo.W - w)),
      top: geo.top,
      width: w,
      rows: rows.map((r) => ({
        key: current.series.indexOf(r.s),
        name: r.s.name,
        value: withUnit(r.p.value, r.s.unit, prec(r.s)),
        uid: r.p.uid,
        replies: repliesOf(r.p.uid).map((c) => c.text)
      }))
    });
  }
  function actionOf(el) {
    for (; el && el !== root; el = el.parentNode) {
      const v = el.getAttribute && el.getAttribute("data-rac-act");
      if (v) return v;
    }
    return null;
  }
  function onClick(ev) {
    ev.stopPropagation();
    try {
      const act = actionOf(ev.target);
      if (act) {
        const fn = { edit: onEdit, text: onEditText, refresh: onRefresh }[act];
        if (fn) fn();
        return;
      }
      if (spark) return;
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
      const r = geo.svg.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      if (x < geo.x0 || x > geo.x1 || y < geo.top || y > geo.bottom) return pop.close();
      const t = snap(x);
      if (t === null) return;
      pinned = t;
      syncPop();
    } catch (err) {
      showError(err);
    }
  }
  const stop = (ev) => ev.stopPropagation();
  applyTheme();
  container.appendChild(root);
  width = container.clientWidth || 0;
  STOPPED.forEach((t) => root.addEventListener(t, stop));
  root.addEventListener("click", onClick);
  if (!spark) {
    root.addEventListener("pointermove", moveHover, { passive: true });
    root.addEventListener("pointerleave", leaveHover, { passive: true });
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
    setComments(map) {
      if (destroyed) return;
      notes = map || /* @__PURE__ */ new Map();
      draw();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (observer) observer.disconnect();
      pop.destroy();
      root.removeEventListener("pointermove", moveHover);
      root.removeEventListener("pointerleave", leaveHover);
      root.removeEventListener("click", onClick);
      STOPPED.forEach((t) => root.removeEventListener(t, stop));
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

// src/ui/builder.js
var MAX_ATTRS = 4;
var MAX_LIST = 8;
var DEBOUNCE_MS = 150;
var STOPPED2 = [
  "mousedown",
  "mouseup",
  "pointerdown",
  "pointerup",
  "click",
  "dblclick",
  "keydown",
  "keyup",
  "keypress",
  "beforeinput",
  "input",
  "paste",
  "copy",
  "cut"
];
var PRESETS = [["7d", 7], ["30d", 30], ["90d", 90], ["6m", 180], ["1y", 365]];
var KINDS2 = [["spark", "Spark"], ["line", "Line"], ["area", "Area"], ["bar", "Bar"], ["dots", "Dots"]];
var PAGES = [["daily", "Daily pages"], ["all", "All pages"]];
var SCALES = [["", "Auto"], ["shared", "Shared"], ["own", "Own"]];
var AVGS = [["", "Off"], ["7", "7"], ["14", "14"], ["30", "30"]];
var ordinal = (n) => ({ 1: "1st", 2: "2nd", 3: "3rd" })[n] || `${n}th`;
var NUMS = [1, 2, 3].map((n) => [String(n), ordinal(n)]);
function renderBuilder(container, opts) {
  const { theme, listAttrs, loadPreview, renderPreview, serialize, onDone, onCancel } = opts;
  const doc = container.ownerDocument;
  const bound = [];
  let spec = { ...opts.spec, attrs: [...opts.spec.attrs] };
  let destroyed = false;
  let timer = null;
  let token = 0;
  let preview = null;
  let pending = false;
  let query = "";
  let open = false;
  let highlight = 0;
  let loadState = "idle";
  let known = [];
  const el = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.setAttribute("class", cls);
    if (text !== void 0) n.textContent = text;
    return n;
  };
  const on = (n, type, fn) => {
    n.addEventListener(type, fn);
    bound.push([n, type, fn]);
  };
  const clear = (n) => {
    while (n.firstChild) n.removeChild(n.firstChild);
  };
  const button = (cls, text, fn) => {
    const b = el("button", cls, text);
    b.setAttribute("type", "button");
    on(b, "click", (e) => {
      e.stopPropagation();
      fn(e);
    });
    return b;
  };
  const row = (labelText, control, forId) => {
    const r = el("div", "rac-b-row");
    const l = el("label", "rac-b-label", labelText);
    if (forId) l.setAttribute("for", forId);
    r.appendChild(l);
    const c = el("div", "rac-b-control");
    c.appendChild(control);
    r.appendChild(c);
    return { row: r, label: l };
  };
  const set = (patch) => {
    spec = { ...spec, ...patch };
    sync();
    schedulePreview();
  };
  const root = el("div", theme && theme.dark ? "rac-builder rac-dark" : "rac-builder");
  if (theme && root.style && root.style.setProperty) {
    if (theme.accent) root.style.setProperty("--rac-c1", theme.accent[0]);
    if (theme.grid) root.style.setProperty("--rac-grid", theme.grid);
    if (theme.muted) root.style.setProperty("--rac-muted", theme.muted);
  }
  for (const type of STOPPED2) on(root, type, (e) => e.stopPropagation());
  const chips = el("span", "rac-b-chips");
  const input = el("input", "rac-b-input");
  input.setAttribute("type", "text");
  input.setAttribute("id", "rac-b-attr");
  input.setAttribute("placeholder", "Attribute name");
  input.setAttribute("autocomplete", "off");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.value = "";
  const list = el("div", "rac-b-list");
  list.setAttribute("role", "listbox");
  list.hidden = true;
  const plotBox = el("div", "rac-b-plot");
  plotBox.appendChild(chips);
  plotBox.appendChild(input);
  plotBox.appendChild(list);
  root.appendChild(row("Plot", plotBox, "rac-b-attr").row);
  const segment = (label, defs, onPick) => {
    const g = el("div", "rac-b-seg");
    g.setAttribute("role", "group");
    g.setAttribute("aria-label", label);
    const buttons2 = defs.map(([key, text]) => {
      const b = button("rac-b-segbtn", text, () => onPick(key));
      g.appendChild(b);
      return [key, b];
    });
    return { group: g, buttons: buttons2 };
  };
  const mark = (b, on_) => {
    b.setAttribute("aria-pressed", on_ ? "true" : "false");
    if (on_) b.classList.add("rac-on");
    else b.classList.remove("rac-on");
  };
  const rangeDefs = [...PRESETS.map(([t, d]) => [`d${d}`, t]), ["all", "All"]];
  const rangeSeg = segment("Range", rangeDefs, (key) => set({ range: key === "all" ? { kind: "all" } : { kind: "days", days: Number(key.slice(1)) } }));
  const allBtn = rangeSeg.buttons[rangeSeg.buttons.length - 1][1];
  let extraBtn = null;
  root.appendChild(row("Range", rangeSeg.group).row);
  const kindSeg = segment("Type", KINDS2, (kind) => set({ kind }));
  root.appendChild(row("Type", kindSeg.group).row);
  const select = (id, defs, onPick) => {
    const s = el("select", "rac-b-select");
    s.setAttribute("id", id);
    on(s, "change", () => onPick(s.value));
    s._defs = defs;
    return s;
  };
  const fill = (s, value) => {
    clear(s);
    const defs = s._defs.some(([v]) => v === value) ? s._defs : [...s._defs, [value, value]];
    for (const [v, t] of defs) {
      const o = el("option", "", t);
      o.setAttribute("value", v);
      s.appendChild(o);
    }
    s.value = value;
  };
  const field = (id, text, ctl) => {
    const w = el("span", "rac-b-opt");
    const l = el("label", "rac-b-optlabel", text);
    l.setAttribute("for", id);
    w.appendChild(l);
    w.appendChild(ctl);
    return w;
  };
  const avgSel = select("rac-b-avg", AVGS, (v) => set({ avg: v === "" ? null : Number(v) }));
  const numSel = select("rac-b-num", NUMS, (v) => set({ num: Number(v) }));
  const pagesSel = select("rac-b-pages", PAGES, (pages) => set({ pages }));
  const scaleSel = select("rac-b-scale", SCALES, (v) => set({ scale: v === "" ? null : v }));
  const stats2 = el("input", "rac-b-stats");
  stats2.setAttribute("type", "checkbox");
  stats2.setAttribute("id", "rac-b-stats");
  on(stats2, "change", () => set({ stats: !!stats2.checked }));
  const scaleWrap = field("rac-b-scale", "Scale", scaleSel);
  const opts_ = el("div", "rac-b-opts");
  opts_.appendChild(field("rac-b-avg", "Average", avgSel));
  opts_.appendChild(field("rac-b-stats", "Stats", stats2));
  opts_.appendChild(field("rac-b-num", "Number", numSel));
  opts_.appendChild(field("rac-b-pages", "Pages", pagesSel));
  opts_.appendChild(scaleWrap);
  root.appendChild(row("Options", opts_).row);
  const hint = el("div", "rac-b-hint", "Pick an attribute to plot");
  const chartHost = el("div", "rac-b-chart");
  const previewBox = el("div", "rac-b-preview");
  previewBox.appendChild(hint);
  previewBox.appendChild(chartHost);
  root.appendChild(row("Preview", previewBox).row);
  const macro = el("code", "rac-b-macro");
  const error = el("div", "rac-b-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const done = button("rac-b-done", "Done", submit);
  const cancel = button("rac-b-cancel", "Cancel", () => onCancel && onCancel());
  const buttons = el("span", "rac-b-buttons");
  buttons.appendChild(done);
  buttons.appendChild(cancel);
  const footer = el("div", "rac-b-footer");
  footer.appendChild(macro);
  footer.appendChild(buttons);
  root.appendChild(footer);
  root.appendChild(error);
  function matches() {
    const q = query.trim().toLowerCase();
    return known.filter((a) => !spec.attrs.includes(a.name) && a.name.toLowerCase().includes(q)).slice(0, MAX_LIST);
  }
  function addAttr(name) {
    const n = String(name).trim();
    if (!n || spec.attrs.includes(n) || spec.attrs.length >= MAX_ATTRS) return;
    query = "";
    input.value = "";
    highlight = 0;
    open = false;
    set({ attrs: [...spec.attrs, n] });
  }
  function drawChips() {
    clear(chips);
    for (const name of spec.attrs) {
      const c = el("span", "rac-b-chip");
      c.appendChild(el("span", "rac-b-chiptext", name));
      const x = button("rac-b-chipx", "×", () => set({ attrs: spec.attrs.filter((a) => a !== name) }));
      x.setAttribute("aria-label", `Remove ${name}`);
      c.appendChild(x);
      chips.appendChild(c);
    }
  }
  function drawList() {
    clear(list);
    let shown = false;
    if (open && spec.attrs.length < MAX_ATTRS) {
      if (loadState === "loading") {
        list.appendChild(el("div", "rac-b-note", "Loading attributes…"));
        shown = true;
      } else {
        if (loadState === "error") {
          list.appendChild(el("div", "rac-b-note", "Could not list attributes"));
          shown = true;
        }
        const items = loadState === "done" ? matches() : [];
        if (highlight >= items.length) highlight = Math.max(0, items.length - 1);
        items.forEach((a, i) => {
          const o = el("div", i === highlight ? "rac-b-item rac-hl" : "rac-b-item");
          o.setAttribute("role", "option");
          o.setAttribute("aria-selected", i === highlight ? "true" : "false");
          o.appendChild(el("span", "rac-b-itemname", a.name));
          o.appendChild(el("span", "rac-b-itemcount", String(a.count)));
          on(o, "click", () => {
            addAttr(a.name);
            input.focus && input.focus();
          });
          list.appendChild(o);
          shown = true;
        });
      }
    }
    list.hidden = !shown;
    input.setAttribute("aria-expanded", shown ? "true" : "false");
  }
  function sync() {
    drawChips();
    const full = spec.attrs.length >= MAX_ATTRS;
    input.hidden = full;
    const days = spec.range.kind === "days" ? spec.range.days : null;
    const preset = days !== null && PRESETS.some(([, d]) => d === days);
    if (extraBtn) {
      extraBtn.remove();
      extraBtn = null;
    }
    if (days !== null && !preset) {
      extraBtn = button("rac-b-segbtn", `${days}d`, () => {
      });
      rangeSeg.group.insertBefore(extraBtn, allBtn);
      mark(extraBtn, true);
    }
    for (const [key, b] of rangeSeg.buttons) {
      mark(b, key === "all" ? spec.range.kind === "all" : preset && key === `d${days}`);
    }
    for (const [key, b] of kindSeg.buttons) mark(b, key === spec.kind);
    fill(avgSel, spec.avg === null || spec.avg === void 0 ? "" : String(spec.avg));
    fill(numSel, String(spec.num));
    fill(pagesSel, spec.pages);
    fill(scaleSel, spec.scale || "");
    stats2.checked = !!spec.stats;
    pagesSel.disabled = spec.inPrefix !== null && spec.inPrefix !== void 0;
    scaleWrap.hidden = spec.attrs.length < 2;
    const has2 = spec.attrs.length > 0;
    macro.textContent = has2 ? `{{plot: ${serialize(spec)}}}` : "{{plot}}";
    done.disabled = !has2 || pending;
    cancel.disabled = pending;
    hint.hidden = has2;
    drawList();
  }
  function stopPreview() {
    if (preview && preview.destroy) preview.destroy();
    preview = null;
    clear(chartHost);
  }
  function schedulePreview() {
    token += 1;
    clearTimeout(timer);
    timer = null;
    if (spec.attrs.length === 0) {
      stopPreview();
      return;
    }
    const mine = token;
    timer = setTimeout(async () => {
      timer = null;
      const snap = spec;
      let model;
      try {
        model = await loadPreview(snap);
      } catch (err) {
        if (mine !== token || destroyed) return;
        stopPreview();
        chartHost.appendChild(el("div", "rac-b-note", "Could not load preview"));
        return;
      }
      if (mine !== token || destroyed) return;
      stopPreview();
      preview = renderPreview(chartHost, model, snap) || null;
    }, DEBOUNCE_MS);
  }
  async function submit() {
    if (pending || spec.attrs.length === 0) return;
    pending = true;
    error.hidden = true;
    sync();
    try {
      await onDone(spec);
    } catch (err) {
      if (destroyed) return;
      error.textContent = err && err.message || String(err);
      error.hidden = false;
    }
    if (destroyed) return;
    pending = false;
    sync();
  }
  function begin() {
    open = true;
    if (loadState === "idle") {
      loadState = "loading";
      Promise.resolve().then(() => listAttrs()).then((rows) => {
        known = Array.isArray(rows) ? rows : [];
        loadState = "done";
      }).catch(() => {
        loadState = "error";
      }).then(() => {
        if (!destroyed) drawList();
      });
    }
    drawList();
  }
  on(input, "focus", begin);
  on(list, "mousedown", (e) => e.preventDefault());
  on(input, "blur", () => {
    open = false;
    drawList();
  });
  on(input, "input", () => {
    query = input.value;
    highlight = 0;
    begin();
  });
  on(input, "keydown", (e) => {
    const items = open && loadState === "done" ? matches() : [];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) begin();
      else if (items.length) {
        highlight = (highlight + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
        drawList();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items.length && highlight < items.length) addAttr(items[highlight].name);
      else addAttr(input.value);
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        open = false;
        drawList();
      }
    } else if (e.key === "Backspace" && input.value === "" && spec.attrs.length) {
      set({ attrs: spec.attrs.slice(0, -1) });
    }
  });
  container.appendChild(root);
  sync();
  schedulePreview();
  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearTimeout(timer);
      timer = null;
      stopPreview();
      for (const [n, type, fn] of bound) n.removeEventListener(type, fn);
      bound.length = 0;
      if (root.parentNode) root.parentNode.removeChild(root);
    }
  };
}

// src/mount.js
var BUTTON_SELECTOR = "button.rm-xparser-default-plot";
var HIDDEN_CLASS = "rac-hidden-button";
var CONTEXT_LABEL = "Attribute Charts: Insert chart";
var STOPPED3 = ["mousedown", "mouseup", "pointerdown", "pointerup", "click", "dblclick"];
var BLOCK_ID_PREFIX = "block-input-";
function blockHolderFor(button) {
  return button.closest?.("[id^='block-input-']") || button.closest?.(".roam-block[id]");
}
function blockUidFor(button) {
  const id = blockHolderFor(button)?.id;
  if (!id || id.length < 9) return null;
  return id.slice(-9);
}
function windowIdFor(button, uid) {
  const id = blockHolderFor(button)?.id || "";
  if (!id.startsWith(BLOCK_ID_PREFIX) || !id.endsWith(`-${uid}`)) return null;
  return id.slice(BLOCK_ID_PREFIX.length, id.length - uid.length - 1) || null;
}
function buttonIndexInBlock(button) {
  const block = button.closest?.(".roam-block") || button.closest?.("[id^='block-input-']");
  if (!block) return 0;
  const all = block.querySelectorAll(BUTTON_SELECTOR);
  const i = Array.prototype.indexOf.call(all, button);
  return i < 0 ? 0 : i;
}
function startMount({
  doc = globalThis.document,
  api = globalThis.roamAlphaAPI,
  loader,
  attrIndex,
  comments,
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
  function setHostClass(entry, building) {
    const spark = !building && entry.spec?.kind === "spark";
    entry.host.setAttribute(
      "class",
      `rac-host dont-focus-block${spark ? " rac-host-spark" : ""}${building ? " rac-host-building" : ""}`
    );
  }
  function pointUids(model) {
    const uids = [];
    for (const s of model?.series || []) for (const p of s.points || []) if (p.uid) uids.push(p.uid);
    return uids;
  }
  function editText(entry) {
    const windowId = windowIdFor(entry.button, entry.uid);
    if (!windowId) return;
    try {
      const result = api.ui.setBlockFocusAndSelection({ location: { "block-uid": entry.uid, "window-id": windowId } });
      if (result && typeof result.catch === "function") result.catch((error) => console.error("[attr-charts] edit text failed", error));
    } catch (error) {
      console.error("[attr-charts] edit text failed", error);
    }
  }
  function applyComments(entry, map) {
    if (entry.destroyed || !entry.chart) return;
    if (!map.size && !entry.comments.size) return;
    entry.comments = map;
    entry.chart.setComments(map);
  }
  async function loadComments(entry, token) {
    const uids = pointUids(entry.model);
    if (!uids.length) return;
    try {
      const map = await comments.load(uids);
      if (token !== entry.token) return;
      applyComments(entry, map);
    } catch (error) {
      console.error("[attr-charts] comments failed", error);
    }
  }
  async function addComment(entry, uid, text) {
    await comments.add(uid, text);
    try {
      applyComments(entry, await comments.load(pointUids(entry.model)));
    } catch (error) {
      console.error("[attr-charts] comments failed", error);
    }
  }
  function draw(entry, model) {
    entry.chart = renderChart(entry.host, model, entry.spec, {
      theme: resolveTheme(entry.host),
      comments: entry.comments,
      onOpen,
      onEdit: () => openBuilder(entry, entry.spec),
      onEditText: () => editText(entry),
      onRefresh: () => {
        loader.clear();
        comments.clear();
        void load(entry);
      },
      onComment: (uid, text) => addComment(entry, uid, text)
    });
  }
  async function load(entry) {
    if (entry.destroyed || entry.builder || !entry.chart) return;
    entry.wanted = true;
    const token = ++entry.token;
    let model;
    try {
      model = await loader.loadSeries(entry.spec);
    } catch (error) {
      model = { series: [], start: null, end: /* @__PURE__ */ new Date(), error: error?.message || String(error) };
    }
    if (entry.destroyed || token !== entry.token || !entry.chart) return;
    entry.model = model;
    entry.chart.update(model);
    if (entry.spec.kind !== "spark" && !model.error) await loadComments(entry, token);
  }
  function clearView(entry) {
    try {
      entry.chart?.destroy();
    } catch (error) {
      console.error("[attr-charts] destroy failed", error);
    }
    entry.chart = null;
    entry.state?.remove();
    entry.state = null;
  }
  function showState(entry, message, title) {
    clearView(entry);
    const state = doc.createElement("div");
    state.setAttribute("class", "rac-root");
    for (const type of STOPPED3) state.addEventListener(type, (e) => e.stopPropagation());
    const text = doc.createElement("div");
    text.setAttribute("class", "rac-state");
    text.textContent = message;
    if (title) text.setAttribute("title", title);
    state.appendChild(text);
    const edit = doc.createElement("button");
    edit.setAttribute("type", "button");
    edit.setAttribute("class", "rac-state-edit");
    edit.textContent = "Edit chart";
    edit.addEventListener("click", () => openBuilder(entry, parseChartMacro("{{plot}}", getDefaults()).spec));
    state.appendChild(edit);
    entry.host.appendChild(state);
    entry.state = state;
  }
  function closeBuilder(entry) {
    if (!entry.builder) return;
    try {
      entry.builder.destroy();
    } catch (error) {
      console.error("[attr-charts] builder destroy failed", error);
    }
    entry.builder = null;
  }
  function cancelBuilder(entry) {
    if (entry.destroyed) return;
    closeBuilder(entry);
    setHostClass(entry, false);
    if (!entry.spec) {
      showState(entry, "plot: no attribute chosen");
      return;
    }
    draw(entry, entry.model);
    if (!entry.model) void load(entry);
  }
  async function finishBuilder(entry, spec) {
    const pulled = await api.data.pull("[:block/string]", [":block/uid", entry.uid]);
    const string = pulled?.[":block/string"];
    const next = typeof string === "string" ? replaceMacro(string, entry.index, serializeSpec(spec)) : null;
    if (next === null) throw new Error("the block changed; reopen the builder");
    if (next === string) {
      closeBuilder(entry);
      entry.spec = spec;
      setHostClass(entry, false);
      draw(entry, entry.model);
      if (!entry.model) void load(entry);
      return;
    }
    await api.updateBlock({ block: { uid: entry.uid, string: next } });
  }
  function openBuilder(entry, spec) {
    if (entry.destroyed || entry.builder) return;
    entry.token += 1;
    clearView(entry);
    setHostClass(entry, true);
    entry.builder = renderBuilder(entry.host, {
      spec,
      theme: resolveTheme(entry.host),
      listAttrs: () => attrIndex.list(),
      loadPreview: (next) => loader.loadSeries(next),
      renderPreview: (el, model, next) => renderChart(el, model, next, { theme: resolveTheme(entry.host) }),
      serialize: serializeSpec,
      onDone: (next) => finishBuilder(entry, next),
      onCancel: () => cancelBuilder(entry)
    });
  }
  function destroy(entry) {
    if (entry.destroyed) return;
    entry.destroyed = true;
    if (io) io.unobserve(entry.host);
    hostEntries.delete(entry.host);
    closeBuilder(entry);
    clearView(entry);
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
      let parsed;
      if (typeof blockString === "string") {
        const macro = findMacros(blockString)[index];
        parsed = parseChartMacro(macro ? blockString.slice(macro.start, macro.end) : blockString, getDefaults());
      } else {
        parsed = { ok: false, error: "block not found", raw: "" };
      }
      const next = button.nextSibling;
      if (next?.classList?.contains("rac-host")) next.remove();
      const host = doc.createElement("div");
      button.parentNode.insertBefore(host, button.nextSibling);
      button.classList.add(HIDDEN_CLASS);
      const entry = {
        button,
        host,
        uid,
        index,
        spec: parsed.ok && !parsed.empty ? parsed.spec : null,
        chart: null,
        builder: null,
        state: null,
        model: null,
        comments: /* @__PURE__ */ new Map(),
        token: 0,
        destroyed: false,
        wanted: false
      };
      setHostClass(entry, false);
      mounts.set(button, entry);
      hostEntries.set(host, entry);
      if (!parsed.ok) {
        showState(entry, `plot: ${parsed.error}`, parsed.raw);
        return;
      }
      if (parsed.empty) {
        openBuilder(entry, parsed.spec);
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
      if (entry.builder) {
        const root = entry.host.querySelectorAll(".rac-builder")[0];
        if (!root) continue;
        if (resolveTheme(entry.host).dark) root.classList.add("rac-dark");
        else root.classList.remove("rac-dark");
        continue;
      }
      if (!entry.chart || !entry.spec) continue;
      entry.chart.destroy();
      draw(entry, entry.model);
    }
  });
  lifecycle.observer(themeObserver, doc.documentElement, { attributes: true, attributeFilter: ["class"] });
  themeObserver.observe(doc.body, { attributes: true, attributeFilter: ["class"] });
  doc.querySelectorAll(BUTTON_SELECTOR).forEach((b) => void mountButton(b));
  async function insertChart(context) {
    try {
      const uid = context?.["block-uid"];
      if (!uid || context["read-only?"]) return;
      const pulled = await api.data.pull("[:block/string :block/order {:block/_children [:block/uid]}]", [":block/uid", uid]);
      const string = typeof pulled?.[":block/string"] === "string" ? pulled[":block/string"] : context["block-string"];
      if (typeof string === "string" && string.trim() === "") {
        await api.updateBlock({ block: { uid, string: "{{plot}}" } });
        return;
      }
      const parents = pulled?.[":block/_children"];
      const parentUid = (Array.isArray(parents) ? parents[0] : parents)?.[":block/uid"];
      const order = pulled?.[":block/order"];
      if (!parentUid || typeof order !== "number") throw new Error("could not find the parent of the clicked block");
      await api.createBlock({ location: { "parent-uid": parentUid, order: order + 1 }, block: { string: "{{plot}}" } });
    } catch (error) {
      console.error("[attr-charts] insert chart failed", error);
    }
  }
  const ready = api?.ui?.blockContextMenu ? lifecycle.command(api.ui.blockContextMenu, { label: CONTEXT_LABEL, callback: insertChart }).catch((error) => console.error("[attr-charts] context menu failed", error)) : Promise.resolve();
  function refreshAll() {
    loader.clear();
    comments.clear();
    for (const entry of mounts.values()) if (entry.wanted && entry.spec) void load(entry);
  }
  function unmountAll() {
    disposed = true;
    if (io) io.disconnect();
    for (const entry of [...mounts.values()]) destroy(entry);
    hostEntries.clear();
  }
  return { refreshAll, unmountAll, ready };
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
var VERSION = true ? "0.2.1" : "development";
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
    const attrIndex = createAttrIndex({ q });
    const comments = createComments({ q, addComment: (args) => roam.data.block.addComment(args) });
    const mount = startMount({
      api: roam,
      loader,
      attrIndex,
      comments,
      getDefaults: () => getChartDefaults(extensionAPI),
      lifecycle
    });
    lifecycle.add(mount.unmountAll);
    await mount.ready;
    await lifecycle.command(extensionAPI.ui.commandPalette, {
      label: COMMAND_LABEL,
      callback: () => mount.refreshAll()
    });
    if (typeof globalThis.window !== "undefined") {
      const reg = createAttrChartsExtensionTools({
        roam,
        q,
        loader,
        getDefaults: () => getChartDefaults(extensionAPI),
        version: VERSION
      });
      lifecycle.add(installAttrChartsExtensionTools(globalThis.window, reg));
    }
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
