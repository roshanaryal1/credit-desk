"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Keeps an invoice that opened by default in the address bar, so saving a
 * decision does not move the analyst to a different invoice.
 */
export function PinInvoice({ href }: { href: string }) {
  useEffect(() => {
    window.history.replaceState(null, "", href);
  }, [href]);
  return null;
}

/**
 * J and K move through the batch while focus is inside the review area. They
 * do nothing elsewhere or while typing, so no page-wide key is taken over.
 */
export function InvoiceKeys({
  selected,
  previous,
  next,
  children,
}: {
  selected: string | null;
  previous: string | null;
  next: string | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = area.current;
    if (!node) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if ((event.target as Element).closest("input, textarea, select")) return;
      const href =
        event.key === "j" ? next : event.key === "k" ? previous : null;
      if (href) router.push(href, { scroll: false });
    };
    node.addEventListener("keydown", onKeyDown);
    return () => node.removeEventListener("keydown", onKeyDown);
  }, [router, previous, next]);
  // Below the two-column width the panel sits above the list, so bring it into
  // view when another invoice is chosen further down.
  const shown = useRef(selected);
  useEffect(() => {
    if (shown.current === selected) return;
    shown.current = selected;
    if (!window.matchMedia("(min-width: 80rem)").matches)
      area.current?.scrollIntoView();
  }, [selected]);
  return (
    <div ref={area} className="scroll-mt-16">
      {children}
    </div>
  );
}
