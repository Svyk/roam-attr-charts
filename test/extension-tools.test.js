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
