import { describe, expect, it } from "vitest";

import { weeklyIncidentActivity } from "@/lib/watch/weekly-activity";

const asOf = "2026-10-20";
const on = (firstDetectedDate: string, severity = "MEDIUM") => ({
  firstDetectedDate,
  severity,
});

describe("weekly incident activity", () => {
  it("covers consecutive full weeks ending on the as-of date", () => {
    const weeks = weeklyIncidentActivity([], asOf, 3);
    expect(weeks.map((w) => [w.from, w.to])).toEqual([
      ["2026-09-30", "2026-10-06"],
      ["2026-10-07", "2026-10-13"],
      ["2026-10-14", "2026-10-20"],
    ]);
    expect(weeks.every((w) => w.high + w.other === 0)).toBe(true);
  });

  it("places both edges of a week in that week and splits severity", () => {
    const weeks = weeklyIncidentActivity(
      [on("2026-10-14", "HIGH"), on("2026-10-20"), on("2026-10-13", "LOW")],
      asOf,
      2,
    );
    expect(weeks[1]).toMatchObject({ high: 1, other: 1 });
    expect(weeks[0]).toMatchObject({ high: 0, other: 1 });
  });

  it("ignores incidents after the as-of date or before the window", () => {
    const weeks = weeklyIncidentActivity(
      [on("2026-10-21", "HIGH"), on("2026-10-06", "HIGH")],
      asOf,
      2,
    );
    expect(weeks.reduce((sum, w) => sum + w.high + w.other, 0)).toBe(0);
  });
});
