import assert from "node:assert/strict";
import test from "node:test";

import {
  createAttrChartsExtensionTools,
  EXTENSION_TOOLS_KEY,
  installAttrChartsExtensionTools,
} from "../src/extension-tools.js";

test("Attribute Charts extension tools list, query series, validate and write charts safely with attribution", async () => {
  const created = [];
  const updated = [];
  const entities = new Map([
    ["parent-1", { ":block/uid": "parent-1", ":block/string": "Parent" }],
    ["chart-blk", { ":block/uid": "chart-blk", ":block/string": "Morning {{plot: HRV 30d line}} notes" }],
    ["plain-blk", { ":block/uid": "plain-blk", ":block/string": "User prose" }],
    ["bt-blk", { ":block/uid": "bt-blk", ":block/string": "BT_attrDue:: [[November 26th, 2026]]" }],
    ["page-1", { ":block/uid": "page-1", ":node/title": "Daily Page" }],
  ]);
  const roam = {
    util: { generateUID: () => "new-chart-uid" },
    data: {
      pull: (_p, entity) => entities.get(entity[1]) || null,
      block: {
        create: async (arg) => { created.push(arg); },
        update: async (arg) => { updated.push(arg); },
      },
    },
  };
  const q = async () => [
    ["c1", "{{plot: HRV 30d line}}", "p1", "Health"],
    ["c2", "{{[[plot]]: Sleep 90d bar}}", "p1", "Health"],
  ];
  const loader = {
    loadSeries: async () => ({
      start: new Date(2026, 10, 1),
      end: new Date(2026, 10, 26),
      error: null,
      series: [{
        name: "HRV",
        unit: "ms",
        missingPage: false,
        skipped: [],
        points: [
          { t: 1, date: "2026-11-01", value: 60, raw: "60 ms", uid: "u1", pageUid: "p1" },
          { t: 2, date: "2026-11-26", value: 75, raw: "75 ms", uid: "u2", pageUid: "p2" },
        ],
      }],
    }),
  };

  const reg = createAttrChartsExtensionTools({ roam, q, loader, getDefaults: () => ({ range: "30d", kind: "spark" }) });
  const tools = Object.fromEntries(reg.tools.map((t) => [t.name, t]));
  assert.equal(tools.ac_list_charts.readOnly, true);
  assert.equal(tools.ac_query_series.readOnly, true);
  assert.equal(Boolean(tools.ac_insert_chart.readOnly), false);

  const listed = await tools.ac_list_charts.execute({});
  assert.equal(listed.count, 2);
  assert.equal(listed.charts[1].parsedOk, true);

  const queried = await tools.ac_query_series.execute({ spec: "HRV 30d line", max_points: 1 });
  assert.equal(queried.ok, true);
  assert.equal(queried.start, "2026-11-01");
  assert.equal(queried.end, "2026-11-26");
  assert.equal(queried.series[0].stats.delta, 15);
  assert.equal(queried.series[0].points.length, 1);
  assert.equal(queried.series[0].pointsTruncated, true);

  // Refuses invalid spec, both parent & block, page entity, plain block, BT_attr block, and bad order
  assert.equal((await tools.ac_insert_chart.execute({ spec: "30d line", parent_uid: "parent-1" })).ok, false);
  assert.equal((await tools.ac_insert_chart.execute({ spec: "HRV 30d", parent_uid: "parent-1", block_uid: "chart-blk" })).ok, false);
  assert.equal((await tools.ac_insert_chart.execute({ spec: "HRV 30d", block_uid: "page-1" })).ok, false);
  assert.equal((await tools.ac_insert_chart.execute({ spec: "HRV 30d", block_uid: "plain-blk" })).ok, false);
  assert.equal((await tools.ac_insert_chart.execute({ spec: "HRV 30d", block_uid: "bt-blk" })).ok, false);
  assert.equal((await tools.ac_insert_chart.execute({ spec: "HRV 30d", parent_uid: "parent-1", order: -1 })).ok, false);

  // Creates new block with attribution
  const ins = await tools.ac_insert_chart.execute(
    { spec: "HRV 90d line", parent_uid: "parent-1" },
    { tokenUserUid: "ai-uid-1" },
  );
  assert.equal(ins.ok, true);
  assert.equal(ins.uid, "new-chart-uid");
  assert.equal(created[0].block["user-uid"], "ai-uid-1");

  // Splices existing chart block without losing surrounding prose
  const upd = await tools.ac_insert_chart.execute(
    { spec: "HRV 7d bar", block_uid: "chart-blk" },
    { tokenUserUid: "ai-uid-2" },
  );
  assert.equal(upd.ok, true);
  assert.equal(updated[0].block.string, "Morning {{plot: HRV 7d bar}} notes");
  assert.equal(updated[0].block["user-uid"], "ai-uid-2");

  const win = {};
  const remove = installAttrChartsExtensionTools(win, reg);
  assert.equal(win.RoamExtensionTools[EXTENSION_TOOLS_KEY], reg);
  remove();
  assert.equal(win.RoamExtensionTools[EXTENSION_TOOLS_KEY], undefined);
});

test("registration carries Tool Hub v0.5.0 metadata within limits", () => {
  const reg = createAttrChartsExtensionTools({});
  assert.equal(typeof reg.description, "string");
  assert.ok(reg.description.length > 0 && reg.description.length <= 220, `description is ${reg.description.length} chars`);
  assert.equal(typeof reg.guide, "string");
  assert.ok(reg.guide.length > 0 && reg.guide.length <= 900, `guide is ${reg.guide.length} chars`);
  assert.ok(Array.isArray(reg.keywords) && reg.keywords.length > 0 && reg.keywords.length <= 24);
  for (const k of reg.keywords) {
    assert.equal(typeof k, "string");
    assert.ok(k.length > 0 && k.length <= 48, k);
    assert.equal(k, k.toLowerCase(), k);
  }
  assert.equal(new Set(reg.keywords).size, reg.keywords.length);
  assert.ok(Array.isArray(reg.examples) && reg.examples.length > 0 && reg.examples.length <= 12);
  for (const e of reg.examples) {
    assert.equal(typeof e, "string");
    assert.ok(e.length > 0 && e.length <= 120, e);
  }
  for (const tool of reg.tools) assert.ok(reg.guide.includes(tool.name), `guide names ${tool.name}`);
});

test("guide's spec grammar matches the parser", async () => {
  const { parseChartMacro, RANGE_PRESETS } = await import("../src/data/syntax.js");
  const { guide } = createAttrChartsExtensionTools({});
  const example = /Example: `([^`]+)`/.exec(guide)?.[1];
  assert.ok(example, "guide has an example spec");
  const parsed = parseChartMacro(`{{plot: ${example}}}`);
  assert.equal(parsed.ok, true, parsed.error);
  assert.deepEqual(parsed.spec.attrs, ["HRV", "RHR"]);
  assert.equal(parsed.spec.kind, "line");
  assert.equal(parsed.spec.avg, 7);
  assert.equal(parsed.spec.stats, true);
  for (const kind of ["spark", "line", "area", "bar", "dots"]) {
    assert.ok(guide.includes(kind), kind);
    assert.equal(parseChartMacro(`{{plot: HRV ${kind}}}`).spec.kind, kind);
  }
  for (const opt of ["last 90d", "12w", "6m", "1y", "all", "num 2", "avg 7", "stats", "pages all", "in [[Health]]", "scale own", "scale shared"]) {
    assert.equal(parseChartMacro(`{{plot: HRV ${opt}}}`).ok, true, opt);
  }
  assert.ok(RANGE_PRESETS.includes("30d"));
  assert.equal(parseChartMacro("{{plot: [[Day strain]] 12w bar}}").spec.attrs[0], "Day strain");
});
