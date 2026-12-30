import { businessDate } from "@/lib/format";
import type { WeekOfIncidents } from "@/lib/watch/weekly-activity";

/**
 * Weekly incident columns, stacked by severity. Server-rendered; the tooltip is
 * CSS only and the same figures are in the table for assistive technology.
 */
export function IncidentActivity({ weeks }: { weeks: WeekOfIncidents[] }) {
  const peak = Math.max(...weeks.map((w) => w.high + w.other), 1);
  const top = peak % 2 === 0 ? peak : peak + 1;
  const height = (n: number) => `${(n / top) * 100}%`;
  return (
    <figure className="flex flex-col gap-4">
      <figcaption className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 text-xs">
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="bg-severity-high size-2 rounded-[2px]"
          />
          High severity
        </span>
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="bg-severity-medium size-2 rounded-[2px]"
          />
          Medium or low
        </span>
      </figcaption>
      <div aria-hidden="true" className="flex gap-3">
        <div className="text-muted-foreground num flex h-40 flex-col justify-between text-right text-xs leading-none">
          <span>{top}</span>
          <span>{top / 2}</span>
          <span>0</span>
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="absolute inset-x-0 top-0 flex h-40 flex-col justify-between">
            {[0, 1, 2].map((line) => (
              <span key={line} className="border-t" />
            ))}
          </div>
          <div className="relative flex h-40">
            {weeks.map((week, i) => (
              <div
                key={week.to}
                className="group hover:bg-muted/60 relative flex flex-1 flex-col items-center justify-end rounded-t-md"
              >
                {week.other > 0 ? (
                  <span
                    className="bg-severity-medium w-3/5 max-w-6 rounded-t-[4px]"
                    style={{ height: height(week.other) }}
                  />
                ) : null}
                {week.high > 0 ? (
                  <span
                    className={
                      week.other > 0
                        ? "bg-severity-high border-card w-3/5 max-w-6 border-t-2"
                        : "bg-severity-high w-3/5 max-w-6 rounded-t-[4px]"
                    }
                    style={{ height: height(week.high) }}
                  />
                ) : null}
                <span
                  className={`bg-foreground text-background pointer-events-none absolute bottom-full z-10 mb-1 rounded-md px-2.5 py-1.5 text-xs whitespace-nowrap opacity-0 transition-opacity group-hover:opacity-100 ${
                    i < 3 ? "left-0" : i > weeks.length - 4 ? "right-0" : ""
                  }`}
                >
                  <span className="block font-medium">
                    {businessDate(week.from)} to {businessDate(week.to)}
                  </span>
                  {week.high} high, {week.other} medium or low
                </span>
              </div>
            ))}
          </div>
          <div className="text-muted-foreground mt-2 flex justify-between text-xs">
            <span>{businessDate(weeks[0]!.from)}</span>
            <span>{businessDate(weeks.at(-1)!.to)}</span>
          </div>
        </div>
      </div>
      <div className="sr-only">
        <table>
          <caption>Incidents first detected, by week</caption>
          <thead>
            <tr>
              <th scope="col">Week</th>
              <th scope="col">High</th>
              <th scope="col">Medium or low</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.to}>
                <th scope="row">
                  {businessDate(week.from)} to {businessDate(week.to)}
                </th>
                <td>{week.high}</td>
                <td>{week.other}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
