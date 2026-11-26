import assert from "node:assert/strict";
import test from "node:test";

import {
  ALL_PAGES_QUERY,
  DAILY_QUERY,
  PAGE_EXISTS_QUERY,
  createLoader,
} from "../src/data/load.js";
import { parseChartMacro } from "../src/data/syntax.js";

const MONTHS = {
  January: 0, February: 1, March: 2, April: 3, May: 4, June: 5,
  July: 6, August: 7, September: 8, October: 9, November: 10, December: 11,
};

function fakePageTitleToDate(title) {
  const m = /^([A-Z][a-z]+) (\d{1,2})(?:st|nd|rd|th), (\d{4})$/.exec(title);
  if (!m || !(m[1] in MONTHS)) return null;
  return new Date(Number(m[3]), MONTHS[m[1]], Number(m[2]));
}

test("queries use :block/refs and respect daily vs all-pages contract", () => {
  assert.match(DAILY_QUERY, /:block\/refs/);
  assert.match(DAILY_QUERY, /\[\?pg\s+:log\/id\s+_\]/);
  assert.match(ALL_PAGES_QUERY, /:block\/refs/);
  assert.doesNotMatch(ALL_PAGES_QUERY, /\[\?pg\s+:log\/id\s+_\]/);
  assert.doesNotMatch(DAILY_QUERY, /:harc\//);
  assert.doesNotMatch(ALL_PAGES_QUERY, /:harc\//);
});

test("daily loading filters ^\\s*<Name>::, resolves parent daily ref over page date, and keeps latest :edit/time", async () => {
  const now = new Date(2026, 4, 10, 12, 0); // May 10, 2026
  const rowsByAttr = {
    HRV: [
      // Mentions [[HRV]] without HRV:: prefix — must be ignored
      ["u-mention", "Checked [[HRV]] today 99 ms", "05-05-2026", 100, {}],
      // Case-sensitive mismatch — must be ignored
      ["u-lower", "hrv:: 50 ms", "05-05-2026", 100, {}],
      // WHOOP on May 4 page with parent referencing May 3 -> belongs to May 3
      [
        "u-may3",
        "HRV:: 35.3 ms",
        "05-04-2026",
        200,
        { ":block/refs": [{ ":node/title": "WHOOP" }, { ":node/title": "May 3rd, 2026", ":block/uid": "05-03-2026", ":log/id": 1 }] },
      ],
      // Parent references TWO daily pages -> falls back to page date (May 6)
      [
        "u-may6",
        "  HRV:: 41.2 ms",
        "05-06-2026",
        300,
        {
          ":block/refs": [
            { ":node/title": "May 1st, 2026" },
            { ":node/title": "May 2nd, 2026" },
          ],
        },
      ],
      // Duplicate on May 8: latest :edit/time (500) beats earlier (100)
      ["u-may8-am", "HRV:: 28.0 ms", "05-08-2026", 100, {}],
      ["u-may8-pm", "HRV:: 39.5 ms", "05-08-2026", 500, {}],
      // Today (May 10, inclusive)
      ["u-may10", "HRV:: 44 ms", "05-10-2026", 600, {}],
      // Tomorrow (May 11, outside rangeStart..end) -> excluded
      ["u-may11", "HRV:: 99 ms", "05-11-2026", 700, {}],
      // Unparseable tail within window -> counted in skipped
      ["u-skip", "HRV:: pending — WHOOP hasn't synced", "05-09-2026", 400, {}],
      // Older than 10d window (April 20) -> excluded from points and skipped
      ["u-old", "HRV:: pending", "04-20-2026", 50, {}],
    ],
  };

  const loader = createLoader({
    q: (query, name) => (query === PAGE_EXISTS_QUERY ? [[1]] : rowsByAttr[name] ?? []),
    pageTitleToDate: fakePageTitleToDate,
    now: () => now,
  });

  const { spec } = parseChartMacro("{{plot: HRV 10d}}");
  const model = await loader.loadSeries(spec);

  assert.equal(model.error, null);
  assert.equal(model.start.getTime(), new Date(2026, 4, 1).getTime());
  assert.equal(model.end.getTime(), new Date(2026, 4, 10).getTime());
  assert.equal(model.series.length, 1);

  const [hrv] = model.series;
  assert.equal(hrv.name, "HRV");
  assert.equal(hrv.unit, "ms");
  assert.equal(hrv.missingPage, false);
  assert.deepEqual(
    hrv.points.map((p) => ({ date: p.date, value: p.value, uid: p.uid, pageUid: p.pageUid })),
    [
      { date: "2026-05-03", value: 35.3, uid: "u-may3", pageUid: "05-04-2026" },
      { date: "2026-05-06", value: 41.2, uid: "u-may6", pageUid: "05-06-2026" },
      { date: "2026-05-08", value: 39.5, uid: "u-may8-pm", pageUid: "05-08-2026" },
      { date: "2026-05-10", value: 44, uid: "u-may10", pageUid: "05-10-2026" },
    ],
  );
  assert.deepEqual(hrv.skipped, [{ raw: "pending — WHOOP hasn't synced", uid: "u-skip" }]);
});

test("pages all resolves §2a date precedence and filters by inPrefix", async () => {
  const now = new Date(2026, 10, 25, 10, 0); // Nov 25, 2026
  const createTs = new Date(2026, 10, 18, 19, 45).getTime();

  const rows = [
    // Different page prefix — filtered out before parsing
    ["u-other", "Bench press:: 300 lb", "p-other", "Notes/Other", 100, createTs, {}],
    // Case-sensitive prefix mismatch — filtered out
    ["u-case", "Bench press:: 299 lb", "p-case", "workout sessions/A", 100, createTs, {}],
    // Step 1: parent daily ref
    [
      "u-parent",
      "Bench press:: 185 lb",
      "p-1",
      "Workout Sessions/A",
      100,
      createTs,
      { ":block/refs": [{ ":node/title": "November 2nd, 2026" }] },
    ],
    // Step 2: own tail daily ref (stripped before number parsing)
    [
      "u-tail",
      "Bench press:: 200 lb [[November 3rd, 2026]]",
      "p-2",
      "Workout Sessions/B",
      100,
      createTs,
      {},
    ],
    // Step 3: daily page uid beats Date:: sibling and createTime
    [
      "u-daily",
      "Bench press:: 205 lb",
      "11-05-2026",
      "Workout Sessions/Daily",
      100,
      createTs,
      {
        ":block/children": [
          { ":block/uid": "c-d", ":block/string": "Date:: [[November 1st, 2026]]" },
        ],
      },
    ],
    // Step 4: Date:: sibling block
    [
      "u-sib",
      "Bench press:: 215 lb",
      "p-3",
      "Workout Sessions/C",
      100,
      createTs,
      {
        ":block/children": [
          { ":block/uid": "c-date", ":block/string": "Date:: [[November 10th, 2026]]" },
          { ":block/uid": "u-sib", ":block/string": "Bench press:: 215 lb" },
        ],
      },
    ],
    // Step 5: fallback to :create/time at local midnight
    ["u-create", "Bench press:: 225 lb", "p-4", "Workout Sessions/D", 100, createTs, {}],
  ];

  const loader = createLoader({
    q: async (query) => (query === PAGE_EXISTS_QUERY ? [[1]] : rows),
    pageTitleToDate: fakePageTitleToDate,
    now: () => now,
  });

  const { spec } = parseChartMacro("{{plot: [[Bench press]] 1y dots in [[Workout Sessions/]]}}");
  const model = await loader.loadSeries(spec);

  assert.equal(model.error, null);
  const [series] = model.series;
  assert.equal(series.unit, "lb");
  assert.deepEqual(
    series.points.map((p) => ({ date: p.date, value: p.value, uid: p.uid })),
    [
      { date: "2026-11-02", value: 185, uid: "u-parent" },
      { date: "2026-11-03", value: 200, uid: "u-tail" },
      { date: "2026-11-05", value: 205, uid: "u-daily" },
      { date: "2026-11-10", value: 215, uid: "u-sib" },
      { date: "2026-11-18", value: 225, uid: "u-create" },
    ],
  );
  assert.equal(series.points[4].t, new Date(2026, 10, 18).getTime());
});

test("missing attribute page sets missingPage=true without throwing", async () => {
  const loader = createLoader({
    q: async () => [],
    pageTitleToDate: fakePageTitleToDate,
    now: () => new Date(2026, 10, 25),
  });

  const { spec } = parseChartMacro("{{plot: NoSuchAttr}}");
  const model = await loader.loadSeries(spec);

  assert.equal(model.error, null);
  assert.equal(model.series.length, 1);
  assert.equal(model.series[0].missingPage, true);
  assert.deepEqual(model.series[0].points, []);
});

test("existing page with zero blocks sets missingPage=false", async () => {
  const loader = createLoader({
    q: async (query) => (query === PAGE_EXISTS_QUERY ? [[42]] : []),
    pageTitleToDate: fakePageTitleToDate,
    now: () => new Date(2026, 10, 25),
  });

  const { spec } = parseChartMacro("{{plot: EmptyAttr}}");
  const model = await loader.loadSeries(spec);

  assert.equal(model.error, null);
  assert.equal(model.series[0].missingPage, false);
  assert.deepEqual(model.series[0].points, []);
});

test("caches per (attr, pages, inPrefix) for ttlMs, de-dupes in-flight calls, and clears on clear()", async () => {
  let clock = new Date(2026, 10, 25, 12, 0).getTime();
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });

  const loader = createLoader({
    q: async (query, name) => {
      calls += 1;
      if (calls === 1) await gate;
      return [["u1", `${name}:: 55 ms`, "11-24-2026", 100, {}]];
    },
    pageTitleToDate: fakePageTitleToDate,
    now: () => new Date(clock),
    ttlMs: 60000,
  });

  const spec30 = parseChartMacro("{{plot: HRV 30d}}").spec;
  const spec90 = parseChartMacro("{{plot: HRV 90d}}").spec;
  const specAll = parseChartMacro("{{plot: HRV pages all}}").spec;

  // Two concurrent loadSeries for HRV -> one q call
  const p1 = loader.loadSeries(spec30);
  const p2 = loader.loadSeries(spec90);
  assert.equal(calls, 1);
  release();
  const [m1, m2] = await Promise.all([p1, p2]);
  assert.equal(calls, 1);
  assert.equal(m1.series[0].points[0].value, 55);
  assert.equal(m2.series[0].points[0].value, 55);

  // Within TTL -> still cached
  clock += 30000;
  await loader.loadSeries(spec30);
  assert.equal(calls, 1);

  // Different pages mode -> separate cache key
  await loader.loadSeries(specAll);
  assert.equal(calls, 2);

  // Different inPrefix -> separate cache key
  const specPrefixA = parseChartMacro("{{plot: HRV in [[Log A/]]}}").spec;
  const specPrefixB = parseChartMacro("{{plot: HRV in [[Log B/]]}}").spec;
  await loader.loadSeries(specPrefixA);
  await loader.loadSeries(specPrefixB);
  assert.equal(calls, 4);

  // After TTL expires -> re-queries
  clock += 31000;
  await loader.loadSeries(spec30);
  assert.equal(calls, 5);

  // clear() empties cache immediately
  loader.clear();
  await loader.loadSeries(spec30);
  assert.equal(calls, 6);
});

test("multi-series, num 2, and range all work together", async () => {
  const now = new Date(2026, 10, 25, 12, 0);
  const rowsByAttr = {
    Sleep: [
      ["s1", "Sleep:: 71% — 8.90h", "01-01-2025", 100, {}],
      ["s2", "Sleep:: 82% - 7.50h", "11-25-2026", 100, {}],
      ["s3", "Sleep:: 90% - 8.00h", "11-26-2026", 100, {}], // future excluded
    ],
    RHR: [
      ["r1", "RHR:: 52 bpm", "11-24-2026", 100, {}],
    ],
  };

  const loader = createLoader({
    q: (query, name) => (query === PAGE_EXISTS_QUERY ? [[1]] : rowsByAttr[name] ?? []),
    pageTitleToDate: fakePageTitleToDate,
    now: () => now,
  });

  const sleepModel = await loader.loadSeries(parseChartMacro("{{plot: Sleep all num 2}}").spec);
  assert.equal(sleepModel.start, null);
  assert.equal(sleepModel.series[0].unit, "h");
  assert.deepEqual(
    sleepModel.series[0].points.map((p) => [p.date, p.value]),
    [["2025-01-01", 8.9], ["2026-11-25", 7.5]],
  );

  const multiModel = await loader.loadSeries(parseChartMacro("{{plot: Sleep, RHR 30d}}").spec);
  assert.equal(multiModel.series.length, 2);
  assert.equal(multiModel.series[0].name, "Sleep");
  assert.equal(multiModel.series[0].unit, "%");
  assert.equal(multiModel.series[1].name, "RHR");
  assert.equal(multiModel.series[1].unit, "bpm");
});

test("query failure returns model.error without throwing and does not poison cache", async () => {
  let attempt = 0;
  const loader = createLoader({
    q: async () => {
      attempt += 1;
      if (attempt === 1) throw new Error("boom");
      return [["u1", "HRV:: 42 ms", "11-24-2026", 100, {}]];
    },
    pageTitleToDate: fakePageTitleToDate,
    now: () => new Date(2026, 10, 25),
  });

  const { spec } = parseChartMacro("{{plot: HRV}}");
  const failed = await loader.loadSeries(spec);
  assert.equal(failed.error, "boom");
  assert.deepEqual(failed.series, []);

  const recovered = await loader.loadSeries(spec);
  assert.equal(recovered.error, null);
  assert.equal(recovered.series[0].points[0].value, 42);
});
