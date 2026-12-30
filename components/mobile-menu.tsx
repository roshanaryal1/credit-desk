"use client";

import { Menu, X } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils";

const PANEL_ID = "workspace-menu";

const noSubscription = () => () => {};

/**
 * Below the md breakpoint the navigation, theme control and account card sit
 * behind a menu button so page content starts near the top of the screen.
 * From md up the panel is always shown and the button is hidden. It reads no
 * router state, so the shell stays prerenderable; following a link or
 * submitting a form inside the panel closes it instead.
 */
export function MobileMenu({
  brand,
  children,
}: {
  brand: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  // False during SSR and hydration, true once handlers are attached. Review
  // scripts wait for data-hydrated so a click is never dropped or replayed.
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        {brand}
        <button
          ref={toggle}
          type="button"
          aria-expanded={open}
          aria-controls={PANEL_ID}
          data-hydrated={hydrated ? "" : undefined}
          onClick={() => setOpen((value) => !value)}
          className="btn-secondary md:hidden"
        >
          {open ? (
            <X size={16} aria-hidden="true" />
          ) : (
            <Menu size={16} aria-hidden="true" />
          )}
          Menu
        </button>
      </div>
      <div
        id={PANEL_ID}
        onClick={(event) => {
          if (!(event.target as Element).closest("a") || !open) return;
          setOpen(false);
          // The followed link is about to be hidden; keep keyboard position.
          toggle.current?.focus();
        }}
        onSubmit={() => setOpen(false)}
        className={cn(
          "mt-3 min-h-0 flex-col gap-4 overflow-y-auto p-0.5 pb-2 md:mt-5 md:flex md:flex-1 md:pb-0.5",
          open ? "flex" : "hidden",
        )}
      >
        {children}
      </div>
    </>
  );
}
