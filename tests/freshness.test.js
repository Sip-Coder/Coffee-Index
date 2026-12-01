import assert from "node:assert/strict";
import { test } from "node:test";
import { isMenuStale, isSeriesStale } from "../src/freshness.js";

test("monthly freshness allows the full lag plus one month across a year boundary", () => {
  const january = new Date("2027-01-31T23:59:59Z");
  assert.equal(isSeriesStale("2026-10", 2, january), false);
  assert.equal(isSeriesStale("2026-09", 2, january), true);
  assert.equal(isSeriesStale("2026-11", 1, january), false);
  assert.equal(isSeriesStale("2026-10", 1, january), true);
});

test("menu prices become stale after 120 complete calendar days", () => {
  assert.equal(isMenuStale("2026-11-30", new Date("2027-03-30T23:59:59Z")), false);
  assert.equal(isMenuStale("2026-11-30", new Date("2027-03-31T00:00:00Z")), true);
});
