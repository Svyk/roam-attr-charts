import assert from "node:assert/strict";
import test from "node:test";

import { niceTicks, nearestIndex, nearestPoint, segmentsByGap, decimals, stats, trailingMean, xScale } from "../src/chart/scale.js";

const pts = (vals) => vals.map((value, i) => ({ t: i * 10, value }));

test("niceTicks rounds to a clean step and covers the data", () => {
  const t = niceTicks(21.3, 48.9, 5);
  assert.deepEqual(t.ticks, [20, 30, 40, 50]);
  assert.equal(t.lo, 20);
  assert.equal(t.hi, 50);
});

test("niceTicks handles flat and non-finite input", () => {
  const flat = niceTicks(5, 5);
  assert.ok(flat.lo < 5 && flat.hi > 5);
  assert.deepEqual(niceTicks(NaN, 1).ticks, [0, 1]);
  assert.deepEqual(niceTicks(0, 1, 3).ticks, [0, 0.5, 1]);
});

test("xScale maps time linearly and centers a zero span", () => {
  assert.equal(xScale(50, 0, 100, 10, 110), 60);
  assert.equal(xScale(0, 0, 100, 10, 110), 10);
  assert.equal(xScale(7, 7, 7, 0, 100), 50);
});

test("nearestIndex picks the closest point, ties go earlier", () => {
  const p = pts([1, 2, 3]);
  assert.equal(nearestIndex(p, -5), 0);
  assert.equal(nearestIndex(p, 4), 0);
  assert.equal(nearestIndex(p, 6), 1);
  assert.equal(nearestIndex(p, 5), 0);
  assert.equal(nearestIndex(p, 99), 2);
  assert.equal(nearestIndex([], 3), -1);
  assert.equal(nearestPoint(p, 19).value, 3);
  assert.equal(nearestPoint([], 1), null);
});

test("trailingMean emits full windows only", () => {
  assert.deepEqual(trailingMean(pts([2, 4, 6, 8]), 2), [
    { t: 10, value: 3 },
    { t: 20, value: 5 },
    { t: 30, value: 7 },
  ]);
  assert.equal(trailingMean(pts([1, 2]), 3).length, 0);
  assert.equal(trailingMean(pts([1, 2]), 1).length, 0);
});

test("stats returns min avg max n", () => {
  assert.deepEqual(stats(pts([2, 4, 9])), { min: 2, avg: 5, max: 9, n: 3 });
  assert.equal(stats([]), null);
});

test("segmentsByGap splits where the gap exceeds max(3x median, 2 days)", () => {
  const D = 86400000;
  const p = (days) => days.map((d) => ({ t: d * D, value: d }));
  assert.deepEqual(segmentsByGap([]), []);
  assert.equal(segmentsByGap(p([0])).length, 1);
  assert.equal(segmentsByGap(p([0, 1, 2, 3])).length, 1);
  assert.equal(segmentsByGap(p([0, 1, 2, 4])).length, 1);
  const split = segmentsByGap(p([0, 1, 2, 3, 7, 8]));
  assert.deepEqual(split.map((s) => s.length), [4, 2]);
  const weekly = segmentsByGap(p([0, 7, 14, 21, 49]));
  assert.deepEqual(weekly.map((s) => s.length), [4, 1]);
});

test("decimals counts max decimals capped at 2", () => {
  assert.equal(decimals([1, 2, 3]), 0);
  assert.equal(decimals([1, 2.5]), 1);
  assert.equal(decimals([1.234, 2]), 2);
});
