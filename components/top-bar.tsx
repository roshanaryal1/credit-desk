"use client";

import { usePathname } from "next/navigation";

import { locationOf } from "@/lib/navigation";

/** Where the viewer is in the workspace. */
export function Location() {
  const here = locationOf(usePathname());
  if (!here) return null;
  return (
    <p className="text-sm">
      <span className="text-muted-foreground">{here.section}</span>
      <span className="text-muted-foreground mx-2" aria-hidden="true">
        /
      </span>
      <span className="font-medium">{here.page}</span>
    </p>
  );
}
