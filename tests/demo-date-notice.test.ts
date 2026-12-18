import { expect, it } from "vitest";

import { DEMO_DATE_SHORT, DEMO_DATE_NOTICE, DEMO_TODAY } from "@/lib/demo";

it("states the fixed demo business date", () => {
  expect(DEMO_TODAY).toBe("2026-10-20");
  expect(DEMO_DATE_NOTICE).toBe(
    "Business date fixed at 20 October 2026 for the demo.",
  );
});

it("states the fixed date in the narrow-screen top bar", () => {
  expect(DEMO_DATE_SHORT).toBe("Business date fixed: 20 Oct 2026.");
});
