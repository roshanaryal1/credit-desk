/** The fixed "today" for the demo. Business logic never reads the wall clock. */
export const DEMO_TODAY = "2026-10-20";

/** Length of the simulated history ending on DEMO_TODAY. */
export const HISTORY_DAYS = 90;

/** User-facing statement that the demo business date does not advance. */
export const DEMO_DATE_NOTICE = `Business date fixed at ${new Intl.DateTimeFormat(
  "en-NZ",
  { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" },
).format(new Date(`${DEMO_TODAY}T00:00:00Z`))} for the demo.`;

/** One-line form of the prototype banner for narrow screens. */
export const DEMO_BANNER_SHORT = `Synthetic data. Business date fixed: ${new Intl.DateTimeFormat(
  "en-NZ",
  { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
).format(new Date(`${DEMO_TODAY}T00:00:00Z`))}.`;
