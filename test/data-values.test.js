import assert from "node:assert/strict";
import test from "node:test";

import { parseValue } from "../src/data/values.js";

test("parseValue handles every row of spec §3 table verbatim", () => {
  const rows = [
    ["28.3 ms", { value: 28.3, unit: "ms" }, null],
    ["75", { value: 75, unit: "" }, null],
    ["71% (yellow)", { value: 71, unit: "%" }, null],
    ["62 bpm", { value: 62, unit: "bpm" }, null],
    ["71% - 8.90h", { value: 71, unit: "%" }, { value: 8.9, unit: "h" }],
    ["71% — 8.90h", { value: 71, unit: "%" }, { value: 8.9, unit: "h" }],
    ["3.9 — Day strain:: 3.9", { value: 3.9, unit: "" }, null],
    ["pending — WHOOP hasn't…", null, null],
    ["unavailable (…)", null, null],
  ];

  for (const [raw, expected1, expected2] of rows) {
    assert.deepEqual(parseValue(raw), expected1, `num 1 for ${JSON.stringify(raw)}`);
    assert.deepEqual(parseValue(raw, 2), expected2, `num 2 for ${JSON.stringify(raw)}`);
  }
});

test("parseValue accepts comma decimal and negative numbers", () => {
  assert.deepEqual(parseValue("8,90h"), { value: 8.9, unit: "h" });
  assert.deepEqual(parseValue("-3.5"), { value: -3.5, unit: "" });
  assert.deepEqual(parseValue("-3,5 °C"), { value: -3.5, unit: "°C" });
});

test("parseValue strips daily page refs before number parsing", () => {
  assert.deepEqual(parseValue("200 lb [[November 3rd, 2026]]"), { value: 200, unit: "lb" });
  assert.equal(parseValue("200 lb [[November 3rd, 2026]]", 2), null);
  assert.deepEqual(parseValue("[[November 3rd, 2026]] 200 lb"), { value: 200, unit: "lb" });
  assert.equal(parseValue("[[Jane]]"), null);
  assert.equal(parseValue("[[November 3rd, 2026]]"), null);
});

test("parseValue stops before a second Name:: and rejects invalid inputs", () => {
  assert.deepEqual(parseValue("71% — 8.90h — Sleep:: 99% — 5.0h", 2), { value: 8.9, unit: "h" });
  assert.equal(parseValue("71% — 8.90h — Sleep:: 99% — 5.0h", 3), null);
  assert.equal(parseValue("Day strain:: 3.9"), null);
  assert.equal(parseValue(""), null);
  assert.equal(parseValue(null), null);
  assert.equal(parseValue("28.3 ms", 0), null);
});
