import { expect, it } from "vitest";

import { DEMO_BANNER_SHORT, DEMO_DATE_NOTICE, DEMO_TODAY } from "@/lib/demo";

it("states the fixed demo business date", () => {
  expect(DEMO_TODAY).toBe("2026-10-20");
  expect(DEMO_DATE_NOTICE).toBe(
    "Business date fixed at 20 October 2026 for the demo.",
  );
});

it("keeps the narrow-screen banner to the synthetic notice and the date", () => {
  expect(DEMO_BANNER_SHORT).toBe(
    "Synthetic data. Business date fixed: 20 Oct 2026.",
  );
});
