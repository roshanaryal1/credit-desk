"use client";

import { useState } from "react";

import { addDays, daysBetween } from "@/lib/dates";
import { businessDate } from "@/lib/format";
import {
  WATCH_CLIENTS,
  WATCH_END,
  WATCH_INCIDENTS,
  WATCH_START,
} from "@/lib/landing/story";
import { cn } from "@/lib/utils";
import { WATCH_LABELS } from "@/lib/watch/config";

const DAYS = daysBetween(WATCH_START, WATCH_END);
const at = (day: number) => `${(day / DAYS) * 100}%`;

/** Ninety days of a funded book. Dragging the date replays what was found. */
export function WatchHistory() {
  const [day, setDay] = useState(38);
  const date = addDays(WATCH_START, day);
  const found = WATCH_INCIDENTS.filter((i) => i.date <= date);
  const latest = found.at(-1);
  const count = `${found.length} ${found.length === 1 ? "problem" : "problems"} found`;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <p className="num text-[clamp(2.25rem,5vw,4rem)] leading-none font-semibold tracking-[-0.045em]">
          {businessDate(date)}
        </p>
        <div className="min-h-12 text-sm sm:text-right">
          <p className="num font-medium">{count}</p>
          {latest ? (
            <p className="text-muted-foreground mt-1">
              Latest: {WATCH_LABELS[latest.rule].toLowerCase()}, {latest.debtor}
            </p>
          ) : null}
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={DAYS}
        value={day}
        onChange={(event) => setDay(Number(event.target.value))}
        aria-label="Date in the watch history"
        aria-valuetext={`${businessDate(date)}, ${count}`}
        className="scrubber focus-visible:ring-ring mt-8 rounded-full focus-visible:ring-2 focus-visible:outline-none"
        style={{ "--progress": at(day) } as React.CSSProperties}
      />
      <ul aria-hidden="true" className="mt-6 flex flex-col gap-5">
        {WATCH_CLIENTS.map((name, client) => (
          <li key={name}>
            <span className="text-muted-foreground text-sm">{name}</span>
            <div className="relative mx-[11px] mt-1 h-7">
              <span className="absolute inset-x-0 top-1/2 border-t" />
              <span
                className="bg-primary/60 absolute inset-y-0 w-px"
                style={{ left: at(day) }}
              />
              {WATCH_INCIDENTS.filter((i) => i.client === client).map((i) => (
                <span
                  key={`${i.date}${i.rule}${i.debtor}`}
                  className={cn(
                    "ring-background absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 transition duration-200 ease-out",
                    i.severity === "HIGH"
                      ? "bg-severity-high"
                      : "bg-severity-medium",
                    i.date > date && "scale-0 opacity-0",
                  )}
                  style={{ left: at(daysBetween(WATCH_START, i.date)) }}
                />
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p
        aria-hidden="true"
        className="text-muted-foreground mt-6 flex flex-wrap gap-x-6 gap-y-1 text-sm"
      >
        <span className="flex items-center gap-2">
          <span className="bg-severity-high size-2 rounded-full" />
          High severity
        </span>
        <span className="flex items-center gap-2">
          <span className="bg-severity-medium size-2 rounded-full" />
          Medium severity
        </span>
      </p>
    </div>
  );
}
