// Page header and section primitives shared by every page.

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <h1 className="text-[1.75rem] leading-9 font-semibold tracking-[-0.025em] text-balance">
          {title}
        </h1>
        {description ? (
          <p className="text-muted-foreground mt-1.5 text-[0.9375rem] leading-6">
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </header>
  );
}

export function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-lg font-semibold tracking-[-0.015em]">{title}</h2>
          {description ? (
            <p className="text-muted-foreground mt-0.5 text-sm">
              {description}
            </p>
          ) : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Placeholder in the shape of a page: metrics, then rows. */
export function Loading({ label }: { label: string }) {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="surface flex flex-col gap-3 p-5">
            <div className="skeleton h-3 w-20" />
            <div className="skeleton h-6 w-28 max-w-full" />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="surface flex flex-col gap-5 p-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex justify-between gap-6">
            <div className="skeleton h-4 w-2/5" />
            <div className="skeleton h-4 w-1/5" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Compact placeholder for a side panel. */
export function PanelLoading({ label }: { label: string }) {
  return (
    <div role="status" className="surface flex flex-col gap-4 p-5">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-col gap-4">
        <div className="skeleton h-5 w-2/5" />
        <div className="skeleton h-3 w-3/5" />
        <div className="skeleton h-16 w-full" />
        <div className="skeleton h-24 w-full" />
      </div>
    </div>
  );
}
