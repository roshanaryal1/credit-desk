"use client";

import { ChevronRight } from "lucide-react";
import { useActionState } from "react";

import { quickDemoAction, type LoginState } from "@/app/login/actions";
import { Chip } from "@/components/chips";
import {
  DEMO_PERSONA_KEYS,
  DEMO_PERSONAS,
  demoCanWrite,
  type DemoPersona,
} from "@/lib/demo-personas";

// The analyst has the full write workflow, so it leads the list.
export const DEMO_ORDER: DemoPersona[] = [
  "ANALYST",
  ...DEMO_PERSONA_KEYS.filter((key) => key !== "ANALYST"),
];

/** One-click demo roles, shared by the public page and the sign-in page. */
export function RolePicker() {
  const [state, action, pending] = useActionState<LoginState, FormData>(
    quickDemoAction,
    {},
  );
  return (
    <>
      <form
        action={action}
        aria-label="One-click demo accounts"
        className="surface divide-y overflow-hidden"
      >
        {DEMO_ORDER.map((key) => {
          const writes = demoCanWrite(key);
          return (
            <button
              key={key}
              type="submit"
              name="persona"
              value={key}
              disabled={pending}
              className="hover:bg-muted/60 focus-visible:outline-ring group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors focus-visible:relative focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:opacity-60"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="text-sm font-medium">
                    {DEMO_PERSONAS[key].label}
                  </span>
                  <Chip tone={writes ? "clear" : "neutral"}>
                    {writes ? "Full workflow" : "View only"}
                  </Chip>
                </span>
                <span className="text-muted-foreground mt-0.5 block text-xs leading-5">
                  {DEMO_PERSONAS[key].description}
                </span>
              </span>
              <ChevronRight
                size={16}
                className="text-muted-foreground shrink-0 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          );
        })}
      </form>
      {pending && (
        <p role="status" className="text-muted-foreground mt-2 text-xs">
          Opening the demo…
        </p>
      )}
      {state.message && (
        <p role="alert" className="text-destructive mt-2 text-sm">
          {state.message}
        </p>
      )}
    </>
  );
}
