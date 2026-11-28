import test from "node:test";
import assert from "node:assert/strict";
import { buildMonthlySeries } from "./chartData.js";

test("builds a date-positioned line series from daily reading averages", () => {
  const points = buildMonthlySeries([
    { date: "2026-10-15", value: 180 },
    { date: "2026-10-01", value: 100 },
    { date: "2026-10-01", value: 120 },
  ], "2026-10-01", "2026-10-31");

  assert.equal(points.length, 2);
  assert.deepEqual(points[0], {
    id: "2026-10-01",
    label: "1",
    title: "Oct 1",
    value: 110,
    x: 0,
    y: 87.5,
  });
  assert.equal(points[1].id, "2026-10-15");
  assert.equal(points[1].x, (14 / 30) * 100);
});

test("centers a single-day series and returns no points for an empty period", () => {
  assert.equal(buildMonthlySeries(
    [{ date: "2026-10-15", value: 600 }],
    "2026-10-15",
    "2026-10-15",
  )[0].x, 50);
  assert.deepEqual(buildMonthlySeries([], "2026-10-01", "2026-10-31"), []);
});
