import assert from "node:assert/strict";
import test from "node:test";

import {
  MACRO_START_SOURCE,
  RANGE_PRESETS,
  findChartMacro,
  findMacros,
  parseChartMacro,
  replaceMacro,
  serializeSpec,
} from "../src/data/syntax.js";

test("findChartMacro extracts the first {{plot: ...}} substring", () => {
  assert.equal(findChartMacro("{{plot: HRV}}"), "{{plot: HRV}}");
  assert.equal(
    findChartMacro("Prefix {{plot: [[Bench press]] 1y dots in [[Workout Sessions/]]}} and {{plot: RHR}}"),
    "{{plot: [[Bench press]] 1y dots in [[Workout Sessions/]]}}",
  );
  assert.equal(findChartMacro("no chart here"), null);
  assert.equal(findChartMacro("{{plot: unclosed"), null);
});

test("parseChartMacro parses every example in spec §4", () => {
  const cases = [
    [
      "{{plot: HRV}}",
      {
        attrs: ["HRV"],
        range: { kind: "days", days: 30 },
        kind: "spark",
        num: 1,
        avg: null,
        pages: "daily",
        inPrefix: null,
        stats: false,
        scale: null,
      },
    ],
    [
      "{{plot: HRV 90d}}",
      {
        attrs: ["HRV"],
        range: { kind: "days", days: 90 },
        kind: "spark",
        num: 1,
        avg: null,
        pages: "daily",
        inPrefix: null,
        stats: false,
        scale: null,
      },
    ],
    [
      "{{plot: Sleep 90d num 2 line}}",
      {
        attrs: ["Sleep"],
        range: { kind: "days", days: 90 },
        kind: "line",
        num: 2,
        avg: null,
        pages: "daily",
        inPrefix: null,
        stats: false,
        scale: null,
      },
    ],
    [
      "{{plot: [[Day strain]] 12w bar avg 7}}",
      {
        attrs: ["Day strain"],
        range: { kind: "days", days: 84 },
        kind: "bar",
        num: 1,
        avg: 7,
        pages: "daily",
        inPrefix: null,
        stats: false,
        scale: null,
      },
    ],
    [
      "{{plot: HRV, RHR 90d line}}",
      {
        attrs: ["HRV", "RHR"],
        range: { kind: "days", days: 90 },
        kind: "line",
        num: 1,
        avg: null,
        pages: "daily",
        inPrefix: null,
        stats: false,
        scale: null,
      },
    ],
    [
      "{{plot: Weight all pages all}}",
      {
        attrs: ["Weight"],
        range: { kind: "all" },
        kind: "spark",
        num: 1,
        avg: null,
        pages: "all",
        inPrefix: null,
        stats: false,
        scale: null,
      },
    ],
    [
      "{{plot: [[Bench press]] 1y dots in [[Workout Sessions/]]}}",
      {
        attrs: ["Bench press"],
        range: { kind: "days", days: 365 },
        kind: "dots",
        num: 1,
        avg: null,
        pages: "all",
        inPrefix: "Workout Sessions/",
        stats: false,
        scale: null,
      },
    ],
  ];

  for (const [input, expected] of cases) {
    const res = parseChartMacro(input);
    assert.equal(res.ok, true, `expected ok for ${input}: ${res.error ?? ""}`);
    assert.deepEqual(res.spec, expected, `spec mismatch for ${input}`);
  }
});

test("parseChartMacro honors defaults, multi-name split, trailing ::, case-insensitivity, and option order", () => {
  const customDefault = parseChartMacro("{{plot: HRV}}", { range: "60d", kind: "area" });
  assert.equal(customDefault.ok, true);
  assert.deepEqual(customDefault.spec.range, { kind: "days", days: 60 });
  assert.equal(customDefault.spec.kind, "area");

  const multi = parseChartMacro("{{plot: HRV, RHR, [[Day strain]], HRV::}}");
  assert.equal(multi.ok, true);
  assert.deepEqual(multi.spec.attrs, ["HRV", "RHR", "Day strain", "HRV"]);

  const bareMultiWord = parseChartMacro("{{plot: Day strain 3m STATS SCALE OWN LAST 2m}}");
  assert.equal(bareMultiWord.ok, true);
  assert.deepEqual(bareMultiWord.spec.attrs, ["Day strain"]);
  assert.deepEqual(bareMultiWord.spec.range, { kind: "days", days: 60 });
  assert.equal(bareMultiWord.spec.stats, true);
  assert.equal(bareMultiWord.spec.scale, "own");

  const colonSingle = parseChartMacro("{{plot: HRV:: last 90d scale shared}}");
  assert.equal(colonSingle.ok, true);
  assert.deepEqual(colonSingle.spec.attrs, ["HRV"]);
  assert.deepEqual(colonSingle.spec.range, { kind: "days", days: 90 });
  assert.equal(colonSingle.spec.scale, "shared");
});

test("parseChartMacro implies pages all when in [[Prefix]] is set", () => {
  const res = parseChartMacro("{{plot: [[Bench press]] pages daily in [[Workout Sessions/]]}}");
  assert.equal(res.ok, true);
  assert.equal(res.spec.inPrefix, "Workout Sessions/");
  assert.equal(res.spec.pages, "all");
});

test("parseChartMacro reports errors for unknown tokens, >4 series, and malformed options", () => {
  const badToken = parseChartMacro("{{plot: HRV 9od}}");
  assert.equal(badToken.ok, false);
  assert.match(badToken.error, /unknown option "9od"/);
  assert.equal(badToken.raw, "{{plot: HRV 9od}}");

  const tooMany = parseChartMacro("{{plot: HRV, RHR, Sleep, Recovery, Weight}}");
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.error, /4/);

  const missingAttr = parseChartMacro("{{plot: 90d}}");
  assert.equal(missingAttr.ok, false);

  const badNum = parseChartMacro("{{plot: HRV num 0}}");
  assert.equal(badNum.ok, false);

  const badScale = parseChartMacro("{{plot: HRV scale auto}}");
  assert.equal(badScale.ok, false);

  const badIn = parseChartMacro("{{plot: HRV 30d in Workout}}");
  assert.equal(badIn.ok, false);
});

test("exports MACRO_START_SOURCE and RANGE_PRESETS", () => {
  assert.equal(MACRO_START_SOURCE, "\\{\\{\\s*(?:\\[\\[plot\\]\\]|plot)\\s*(?::|\\}\\})");
  const re = new RegExp(MACRO_START_SOURCE, "gi");
  assert.equal(re.test("{{plot}}"), true);
  assert.deepEqual(RANGE_PRESETS, ["7d", "30d", "90d", "6m", "1y", "all"]);
});

test("empty macro forms return { ok: true, empty: true, spec } and work with findChartMacro", () => {
  const forms = ["{{plot}}", "{{plot:}}", "{{plot: }}", "{{plot:   }}", "{{[[plot]]}}"];
  const expectedSpec = {
    attrs: [],
    range: { kind: "days", days: 30 },
    kind: "spark",
    num: 1,
    avg: null,
    pages: "daily",
    inPrefix: null,
    stats: false,
    scale: null,
  };

  for (const form of forms) {
    assert.equal(findChartMacro(`lead ${form} tail`), form);
    const res = parseChartMacro(form);
    assert.equal(res.ok, true, `expected ok for ${form}`);
    assert.equal(res.empty, true, `expected empty: true for ${form}`);
    assert.deepEqual(res.spec, expectedSpec);
  }

  const withDefaults = parseChartMacro("{{[[plot]]}}", { range: "90d", kind: "line" });
  assert.equal(withDefaults.ok, true);
  assert.equal(withDefaults.empty, true);
  assert.deepEqual(withDefaults.spec.range, { kind: "days", days: 90 });
  assert.equal(withDefaults.spec.kind, "line");
  assert.deepEqual(withDefaults.spec.attrs, []);

  const nonEmpty = parseChartMacro("{{plot: HRV}}");
  assert.equal(nonEmpty.ok, true);
  assert.notEqual(nonEmpty.empty, true);
});

test("findMacros locates multiple plot macros around text and other {{macros}}", () => {
  const block = "Start {{plot: HRV 30d}} between {{calc: 2 + 2}} and {{[[plot]]}} end";
  const found = findMacros(block);
  assert.deepEqual(found, [
    { start: 6, end: 23, body: "HRV 30d" },
    { start: 52, end: 64, body: "" },
  ]);
  assert.equal(block.slice(found[0].start, found[0].end), "{{plot: HRV 30d}}");
  assert.equal(block.slice(found[1].start, found[1].end), "{{[[plot]]}}");

  const nested = "{{plot: [[Foo {{bar}}]] 90d}} {{plot:}}";
  assert.deepEqual(findMacros(nested), [
    { start: 0, end: 29, body: "[[Foo {{bar}}]] 90d" },
    { start: 30, end: 39, body: "" },
  ]);
});

test("serializeSpec round-trips every valid spec shape and brackets only when needed", () => {
  const base = {
    attrs: ["HRV"],
    range: { kind: "days", days: 30 },
    kind: "spark",
    num: 1,
    avg: null,
    pages: "daily",
    inPrefix: null,
    stats: false,
    scale: null,
  };

  const specs = [
    base,
    { ...base, attrs: ["HRV", "RHR", "Sleep", "Recovery"] },
    { ...base, attrs: ["Day strain"] },
    { ...base, attrs: ["Vitamin D3"] },
    { ...base, attrs: ["stats"] },
    { ...base, attrs: ["last"] },
    { ...base, attrs: ["Day last"] },
    { ...base, num: 2 },
    { ...base, avg: 7 },
    { ...base, pages: "all" },
    { ...base, pages: "all", inPrefix: "Workout Sessions/" },
    { ...base, stats: true },
    { ...base, scale: "own" },
    { ...base, scale: "shared" },
    { ...base, range: { kind: "all" } },
    { ...base, range: { kind: "days", days: 7 } },
    { ...base, range: { kind: "days", days: 45 } },
    { ...base, range: { kind: "days", days: 90 } },
    { ...base, range: { kind: "days", days: 180 } },
    { ...base, range: { kind: "days", days: 365 } },
    { ...base, kind: "spark" },
    { ...base, kind: "line" },
    { ...base, kind: "area" },
    { ...base, kind: "bar" },
    { ...base, kind: "dots" },
    {
      attrs: ["Day strain", "Vitamin D3", "stats", "HRV"],
      range: { kind: "days", days: 180 },
      kind: "line",
      num: 2,
      avg: 7,
      pages: "all",
      inPrefix: "Workout Sessions/",
      stats: true,
      scale: "own",
    },
  ];

  for (const spec of specs) {
    const body = serializeSpec(spec);
    const parsed = parseChartMacro(`{{plot: ${body}}}`);
    assert.equal(parsed.ok, true, `failed to parse "${body}": ${parsed.error ?? ""}`);
    assert.deepEqual(parsed.spec, spec, `round-trip mismatch for "${body}"`);
  }

  assert.equal(serializeSpec({ ...base, attrs: ["Day strain"] }), "Day strain 30d spark");
  assert.equal(serializeSpec({ ...base, attrs: ["Vitamin D3"] }), "[[Vitamin D3]] 30d spark");
  assert.equal(serializeSpec({ ...base, attrs: ["stats"] }), "[[stats]] 30d spark");
  assert.equal(serializeSpec({ ...base, range: { kind: "days", days: 7 } }), "HRV 7d spark");
  assert.equal(serializeSpec({ ...base, range: { kind: "days", days: 90 } }), "HRV 90d spark");
  assert.equal(serializeSpec({ ...base, range: { kind: "days", days: 180 } }), "HRV 6m spark");
  assert.equal(serializeSpec({ ...base, range: { kind: "days", days: 365 } }), "HRV 1y spark");
  assert.equal(serializeSpec({ ...base, range: { kind: "days", days: 45 } }), "HRV 45d spark");
  assert.equal(serializeSpec({ ...base, range: { kind: "all" } }), "HRV all spark");
  assert.equal(
    serializeSpec({ ...base, pages: "all", inPrefix: "Workout Sessions/" }),
    "HRV 30d spark in [[Workout Sessions/]]",
  );
});

test("replaceMacro replaces only the target macro and leaves surrounding text byte-identical", () => {
  const before = "Lead — 😀 ";
  const middle = " {{TODO}} mid\n";
  const after = " tail [[ref]]";
  const block = `${before}{{plot}}${middle}{{plot: RHR 30d}}${after}`;

  assert.equal(
    replaceMacro(block, 0, "HRV 90d line"),
    `${before}{{plot: HRV 90d line}}${middle}{{plot: RHR 30d}}${after}`,
  );
  assert.equal(
    replaceMacro(block, 1, "Sleep 1y bar"),
    `${before}{{plot}}${middle}{{plot: Sleep 1y bar}}${after}`,
  );
  assert.equal(replaceMacro(block, 2, "HRV 30d spark"), null);
  assert.equal(replaceMacro(block, -1, "HRV 30d spark"), null);
  assert.equal(replaceMacro("no macro", 0, "HRV 30d spark"), null);
});
