"use client";

import { useActionState } from "react";

import { DEMO_ORDER, RolePicker } from "@/components/role-picker";
import { DEMO_PERSONAS } from "@/lib/demo-personas";

import { loginAction, type LoginState } from "./actions";

const label = "mb-1.5 block text-sm font-medium";

export function LoginForm({
  next,
  quickEnabled,
}: {
  next: string;
  quickEnabled: boolean;
}) {
  const [state, action, pending] = useActionState<LoginState, FormData>(
    loginAction,
    {},
  );

  return (
    <div className="space-y-8">
      <section aria-labelledby="quick-demo-title">
        <div className="flex items-baseline justify-between gap-4">
          <h3 id="quick-demo-title" className="text-sm font-semibold">
            Explore the demo
          </h3>
          <p className="text-muted-foreground text-xs">
            No password · 1 hour session
          </p>
        </div>
        {quickEnabled ? (
          <div className="mt-3">
            <RolePicker />
          </div>
        ) : (
          <p role="status" className="bg-muted mt-3 rounded-xl p-3 text-sm">
            Instant demo accounts are not enabled on this deployment. Use
            reviewer access below.
          </p>
        )}
      </section>

      <section aria-labelledby="reviewer-title">
        <h3 id="reviewer-title" className="text-sm font-semibold">
          Reviewer access
        </h3>
        <p className="text-muted-foreground mt-1 text-xs leading-5">
          Your name is shown on the decisions you record.
        </p>
        <form
          action={action}
          className="mt-4 space-y-4"
          aria-label="Reviewer sign in"
        >
          <input type="hidden" name="next" value={next} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className={label}>
                Your name
              </label>
              <input
                id="name"
                name="name"
                required
                minLength={2}
                maxLength={60}
                autoComplete="name"
                className="field"
              />
            </div>
            <div>
              <label htmlFor="password" className={label}>
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                className="field"
              />
            </div>
          </div>
          <div>
            <label htmlFor="persona" className={label}>
              Role
            </label>
            <select
              id="persona"
              name="persona"
              defaultValue="ANALYST"
              required
              className="field"
            >
              {DEMO_ORDER.map((key) => (
                <option key={key} value={key}>
                  {DEMO_PERSONAS[key].label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={pending}
            className="btn-primary w-full py-2.5"
          >
            {pending ? "Signing in…" : "Sign in"}
          </button>
          {state.message && (
            <p role="alert" className="text-destructive text-sm">
              {state.message}
            </p>
          )}
        </form>
      </section>

      <p className="text-muted-foreground text-xs leading-5">
        Roles here are for exploring the product. They are not verified
        identities.
      </p>
    </div>
  );
}
