"use client";

import { useActionState } from "react";

import { quickDemoAction, type LoginState } from "@/app/login/actions";
import { DEMO_PATH } from "@/lib/landing/story";

/** Opens the demo as an analyst, on an invoice the page has not decided for them. */
export function OpenDemo({ children }: { children: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(
    quickDemoAction,
    {},
  );
  return (
    <form action={action}>
      <input type="hidden" name="persona" value="ANALYST" />
      <input type="hidden" name="next" value={DEMO_PATH} />
      <button disabled={pending} className="btn-primary px-5 py-2.5 text-base">
        {pending ? "Opening the demo…" : children}
      </button>
      {state.message ? (
        <p role="alert" className="text-destructive mt-2 text-sm">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
