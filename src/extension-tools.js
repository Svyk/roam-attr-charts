import { dateKey } from "./data/dates.js";
import { findMacros, parseChartMacro, replaceMacro, serializeSpec } from "./data/syntax.js";

export const EXTENSION_TOOLS_KEY = "roam-attr-charts";

const PLOT_MACRO_DATALOG_RE = "(?i)\\{\\{\\s*(?:\\[\\[plot\\]\\]|plot)\\s*(?::|\\}\\})";

const PLOT_BLOCKS_QUERY = `[:find ?uid ?s ?page-uid ?page-title
 :where
 [(re-pattern "${PLOT_MACRO_DATALOG_RE}") ?re]
 [?b :block/string ?s]
 [(re-find ?re ?s)]
 [?b :block/uid ?uid]
 [?b :block/page ?p]
 [?p :block/uid ?page-uid]
 [?p :node/title ?page-title]]`;

const PLOT_BLOCKS_ON_PAGE_QUERY = `[:find ?uid ?s ?page-uid ?page-title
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
    mean: Math.round((sum / points.length) * 1000) / 1000,
    earliest: { date: first.date, value: first.value },
    latest: { date: last.date, value: last.value },
    delta: points.length >= 2 ? Math.round((last.value - first.value) * 1000) / 1000 : 0,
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
  return order === "first" || order === "last" || (Number.isInteger(order) && order >= 0);
}

function pullEntity(roam, pattern, entity) {
  const pull = roam?.data?.pull || roam?.pull;
  if (typeof pull !== "function") return null;
  return pull.call(roam.data || roam, pattern, entity);
}

export function createAttrChartsExtensionTools({ roam, q, loader, getDefaults, version = "0.2.1" } = {}) {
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
          limit: { type: "integer", minimum: 1, maximum: 200, description: "Max charts to return (default 50)." },
        },
        additionalProperties: false,
      },
      async execute({ page_uid, limit } = {}) {
        const cap = clampLimit(limit, 50, 200);
        const rawRows = page_uid
          ? (await runQ(PLOT_BLOCKS_ON_PAGE_QUERY, String(page_uid).trim())) || []
          : (await runQ(PLOT_BLOCKS_QUERY)) || [];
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
            ...(parsed.ok ? { empty: Boolean(parsed.empty), spec: parsed.spec } : { error: parsed.error }),
          };
        });
        return { charts, count: charts.length, total: matchedRows.length, truncated: matchedRows.length > charts.length };
      },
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
          max_points: { type: "integer", minimum: 1, maximum: 500, description: "Max recent points per series when include_points is true (default 120)." },
        },
        additionalProperties: false,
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
              ...(include_points !== false
                ? { points, pointsTruncated: totalPoints > points.length }
                : {}),
            };
          }),
        };
      },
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
          order: { type: ["integer", "string"], description: "Insert order for new block (non-negative integer, 'first', or 'last'; default 'last')." },
        },
        additionalProperties: false,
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
        const userUid = typeof context?.tokenUserUid === "string" && context.tokenUserUid.trim()
          ? context.tokenUserUid.trim()
          : undefined;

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
              error: `Refused to overwrite non-chart block "${targetUid}". Target an existing plot block, an empty block, or pass parent_uid to create a new block.`,
            };
          }
          await roam.data.block.update({
            block: { uid: targetUid, string: nextString, ...(userUid ? { "user-uid": userUid } : {}) },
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
          block: { uid: newUid, string: macro, ...(userUid ? { "user-uid": userUid } : {}) },
        });
        return { ok: true, action: "created", uid: newUid, parentUid: targetParent, macro };
      },
    },
  ];

  return {
    name: "Attribute Charts",
    version,
    description: "Charts numeric Name:: attribute values from daily pages (weight, HRV, sleep) as {{plot}} blocks, and reads those series with summary stats.",
    group: "Charts",
    guide: "Reads numbers from `Name:: value` blocks on daily pages and draws {{plot: SPEC}} charts. SPEC grammar: `ATTR[, ATTR...] [RANGE] [KIND] [OPTIONS]`. Up to 4 attribute names, case sensitive (weight and Weight differ); write [[Name]] when a name holds digits or an option word. RANGE: Nd, Nw, Nm, Ny or all, optionally after `last` (default 30d). KIND: spark, line, area, bar or dots (default spark). OPTIONS: num N (Nth number in the value), avg N (N-point trailing mean), stats, pages all (non-daily pages too), in [[Prefix]], scale own|shared. Example: `HRV, RHR 90d line avg 7 stats`. Call ac_list_charts to find existing charts, ac_query_series to answer questions with values and stats, ac_insert_chart to create (parent_uid) or update (block_uid) a chart. No tool lists attribute names: search blocks for `Name::` if unsure. Never hand-write {{plot}} blocks; ac_insert_chart validates the spec.",
    keywords: [
      "chart", "charts", "plot", "graph", "trend", "series", "sparkline", "attribute", "metrics", "weight", "hrv", "sleep",
      "spark", "line", "area", "bar", "dots", "line chart", "bar chart", "moving average", "stats", "daily notes",
    ],
    examples: [
      "show me a chart of my weight attribute",
      "graph my sleep for the past month",
      "how has my HRV trended over the last 3 months",
      "add a line chart of HRV and RHR for 90 days with a 7-day average",
      "what was my average weight over the last 2 weeks",
      "list the charts on this page",
      "change this chart to a bar chart",
    ],
    tools,
  };
}

export function installAttrChartsExtensionTools(win, registration) {
  if (!win) return () => {};
  const registry = (win.RoamExtensionTools = win.RoamExtensionTools || {});
  registry[EXTENSION_TOOLS_KEY] = registration;
  return () => {
    if (win.RoamExtensionTools?.[EXTENSION_TOOLS_KEY] === registration) {
      delete win.RoamExtensionTools[EXTENSION_TOOLS_KEY];
    }
  };
}
