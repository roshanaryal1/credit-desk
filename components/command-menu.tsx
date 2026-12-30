"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import type { NavGroup } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * Keyboard-first jump menu. It receives only the destinations the server has
 * already allowed for this viewer, so it can never reveal another route.
 */
export function CommandMenu({ groups }: { groups: NavGroup[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listId = useId();

  const needle = query.trim().toLowerCase();
  const results = groups.flatMap((group) =>
    group.items
      .filter((item) =>
        `${item.label} ${group.heading}`.toLowerCase().includes(needle),
      )
      .map((item) => ({ ...item, group: group.heading })),
  );

  const show = () => {
    if (dialog.current?.open) return;
    setQuery("");
    setIndex(0);
    dialog.current?.showModal();
  };
  const go = (href: string | undefined) => {
    if (!href) return;
    dialog.current?.close();
    router.push(href);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey))
        return;
      event.preventDefault();
      if (dialog.current?.open) dialog.current.close();
      else show();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-haspopup="dialog"
        className="border-border bg-card text-muted-foreground hover:text-foreground focus-visible:ring-ring flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        <Search size={15} aria-hidden="true" />
        <span className="flex-1 text-left">Search</span>
        <kbd className="hidden font-sans text-xs md:inline">⌘K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Search pages and clients"
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
        className="bg-popover text-popover-foreground border-border mx-auto mt-[14vh] w-[min(36rem,calc(100vw-2rem))] rounded-2xl border p-0 shadow-2xl transition duration-150 ease-out backdrop:bg-black/35 backdrop:backdrop-blur-[2px] starting:open:scale-[0.98] starting:open:opacity-0"
      >
        <div className="flex items-center gap-3 border-b px-4">
          <Search
            size={18}
            aria-hidden="true"
            className="text-muted-foreground"
          />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={
              results[index] ? `${listId}-${index}` : undefined
            }
            aria-label="Search pages and clients"
            placeholder="Go to a page or client"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIndex(0);
            }}
            onKeyDown={(event) => {
              const step =
                event.key === "ArrowDown"
                  ? 1
                  : event.key === "ArrowUp"
                    ? -1
                    : 0;
              if (step && results.length) {
                event.preventDefault();
                setIndex(
                  (current) =>
                    (current + step + results.length) % results.length,
                );
              } else if (event.key === "Enter") {
                event.preventDefault();
                go(results[index]?.href);
              }
            }}
            className="placeholder:text-muted-foreground w-full bg-transparent py-3.5 text-base outline-none"
          />
        </div>
        <ul
          id={listId}
          role="listbox"
          aria-label="Results"
          className="max-h-80 overflow-y-auto p-2"
        >
          {results.map((item, i) => (
            <li
              key={item.href}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === index}
              ref={
                i === index
                  ? (node) => node?.scrollIntoView({ block: "nearest" })
                  : undefined
              }
              onPointerMove={() => setIndex(i)}
              onClick={() => go(item.href)}
              className={cn(
                "flex cursor-pointer items-center justify-between gap-4 rounded-md px-3 py-2 text-sm",
                i === index && "bg-accent",
              )}
            >
              <span className="truncate font-medium">{item.label}</span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {item.group}
              </span>
            </li>
          ))}
        </ul>
        {results.length === 0 ? (
          <p className="text-muted-foreground px-5 pb-6 text-sm">
            No page or client matches “{query}”.
          </p>
        ) : null}
      </dialog>
    </>
  );
}
