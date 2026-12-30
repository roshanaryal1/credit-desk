"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { addDays, daysBetween } from "@/lib/dates";
import { businessDate } from "@/lib/format";

/** Drag through the watch history. The date updates live; the book follows. */
export function DateScrubber({
  start,
  end,
  asOf,
  incident,
}: {
  start: string;
  end: string;
  asOf: string;
  incident: string | null;
}) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [day, setDay] = useState(() => daysBetween(start, asOf));
  const days = daysBetween(start, end);
  const date = addDays(start, day);

  const commit = () => {
    if (date === asOf) return;
    const query = new URLSearchParams({ asOf: date });
    if (incident) query.set("incident", incident);
    begin(() => router.replace(`/watch?${query}`, { scroll: false }));
  };

  return (
    <input
      type="range"
      min={0}
      max={days}
      value={day}
      aria-label="Scrub the business date"
      aria-valuetext={businessDate(date)}
      aria-busy={pending}
      title={businessDate(date)}
      onChange={(event) => setDay(Number(event.target.value))}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
      className="scrubber focus-visible:ring-ring rounded-full focus-visible:ring-2 focus-visible:outline-none"
      style={{ "--progress": `${(day / days) * 100}%` } as React.CSSProperties}
    />
  );
}
