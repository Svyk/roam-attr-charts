import assert from "node:assert/strict";
import test from "node:test";

import { findChartMacro, parseChartMacro } from "../src/data/syntax.js";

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

  const empty = parseChartMacro("{{plot:   }}");
  assert.equal(empty.ok, false);

  const badNum = parseChartMacro("{{plot: HRV num 0}}");
  assert.equal(badNum.ok, false);

  const badScale = parseChartMacro("{{plot: HRV scale auto}}");
  assert.equal(badScale.ok, false);

  const badIn = parseChartMacro("{{plot: HRV 30d in Workout}}");
  assert.equal(badIn.ok, false);
});
