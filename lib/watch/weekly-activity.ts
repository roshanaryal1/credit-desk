import { addDays, daysBetween } from "@/lib/dates";

export interface WeekOfIncidents {
  /** First and last business date the bar covers, inclusive. */
  from: string;
  to: string;
  high: number;
  other: number;
}

/**
 * Incidents by the week they were first detected, oldest week first. Weeks are
 * counted back from the as-of date so the last bar is always a full week.
 * Records detected after the as-of date are ignored (no look-ahead).
 */
export function weeklyIncidentActivity(
  incidents: { firstDetectedDate: string; severity: string }[],
  asOf: string,
  weeks: number,
): WeekOfIncidents[] {
  const out = Array.from({ length: weeks }, (_, i): WeekOfIncidents => {
    const to = addDays(asOf, -7 * (weeks - 1 - i));
    return { from: addDays(to, -6), to, high: 0, other: 0 };
  });
  for (const incident of incidents) {
    const age = daysBetween(incident.firstDetectedDate, asOf);
    const week = out[weeks - 1 - Math.floor(age / 7)];
    if (age < 0 || !week) continue;
    if (incident.severity === "HIGH") week.high++;
    else week.other++;
  }
  return out;
}
