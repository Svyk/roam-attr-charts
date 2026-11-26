import assert from "node:assert/strict";
import test from "node:test";

import { dailyUidToDate, dateKey, rangeStart } from "../src/data/dates.js";

test("dailyUidToDate parses MM-DD-YYYY at local midnight", () => {
  const d = dailyUidToDate("11-25-2026");
  assert.ok(d instanceof Date);
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 10);
  assert.equal(d.getDate(), 25);
  assert.equal(d.getHours(), 0);
  assert.equal(d.getMinutes(), 0);
  assert.equal(d.getSeconds(), 0);
  assert.equal(d.getMilliseconds(), 0);
  assert.equal(dateKey(d), "2026-11-25");
});

test("dailyUidToDate rejects non-daily and invalid calendar dates", () => {
  assert.equal(dailyUidToDate("abc123def"), null);
  assert.equal(dailyUidToDate("2026-11-25"), null);
  assert.equal(dailyUidToDate("02-29-2025"), null);
  assert.equal(dailyUidToDate("02-30-2026"), null);
  assert.equal(dailyUidToDate("13-01-2026"), null);
  assert.equal(dailyUidToDate("00-10-2026"), null);
  assert.equal(dailyUidToDate(null), null);
  assert.notEqual(dailyUidToDate("02-29-2024"), null);
});

test("dateKey formats local YYYY-MM-DD with zero padding", () => {
  assert.equal(dateKey(new Date(2026, 0, 5, 23, 59, 59)), "2026-01-05");
  assert.equal(dateKey(new Date(2026, 11, 31, 0, 0, 0)), "2026-12-31");
});

test("rangeStart returns null for all and local midnight for inclusive N-day windows", () => {
  const now = new Date(2026, 10, 25, 18, 30);
  assert.equal(rangeStart({ kind: "all" }, now), null);

  const oneDay = rangeStart({ kind: "days", days: 1 }, now);
  assert.equal(dateKey(oneDay), "2026-11-25");
  assert.equal(oneDay.getHours(), 0);

  const thirtyDays = rangeStart({ kind: "days", days: 30 }, now);
  assert.equal(dateKey(thirtyDays), "2026-10-27");
  assert.equal(thirtyDays.getHours(), 0);
});

test("rangeStart crosses month ends, leap years, and year boundaries cleanly", () => {
  assert.equal(dateKey(rangeStart({ kind: "days", days: 2 }, new Date(2026, 2, 1, 14, 0))), "2026-02-28");
  assert.equal(dateKey(rangeStart({ kind: "days", days: 2 }, new Date(2024, 2, 1, 14, 0))), "2024-02-29");
  assert.equal(dateKey(rangeStart({ kind: "days", days: 31 }, new Date(2026, 2, 31, 9, 0))), "2026-03-01");
  assert.equal(dateKey(rangeStart({ kind: "days", days: 32 }, new Date(2026, 2, 31, 9, 0))), "2026-02-28");
  assert.equal(dateKey(rangeStart({ kind: "days", days: 10 }, new Date(2026, 0, 5, 22, 15))), "2025-12-27");
});

test("rangeStart stays at local midnight across US DST change days (2026-03-08, 2026-11-01)", () => {
  // Spring forward: 2026-03-08
  const afterSpring = new Date(2026, 2, 9, 12, 0);
  const springStart = rangeStart({ kind: "days", days: 2 }, afterSpring);
  assert.equal(dateKey(springStart), "2026-03-08");
  assert.equal(springStart.getHours(), 0);
  assert.equal(springStart.getMinutes(), 0);

  const acrossSpring = rangeStart({ kind: "days", days: 7 }, afterSpring);
  assert.equal(dateKey(acrossSpring), "2026-03-03");
  assert.equal(acrossSpring.getHours(), 0);

  // Fall back: 2026-11-01
  const afterFall = new Date(2026, 10, 2, 12, 0);
  const fallStart = rangeStart({ kind: "days", days: 2 }, afterFall);
  assert.equal(dateKey(fallStart), "2026-11-01");
  assert.equal(fallStart.getHours(), 0);
  assert.equal(fallStart.getMinutes(), 0);

  const acrossFall = rangeStart({ kind: "days", days: 7 }, afterFall);
  assert.equal(dateKey(acrossFall), "2026-10-27");
  assert.equal(acrossFall.getHours(), 0);
});
