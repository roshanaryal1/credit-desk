// Top-level application routes. Anything else is an unknown URL and must reach
// the branded not-found page with HTTP 404, not a persona home redirect (U2).
export const APP_PREFIXES = [
  "/about",
  "/admin",
  "/api",
  "/audit",
  "/auth",
  "/batches",
  "/borrowing-base",
  "/clients",
  "/credit-memos",
  "/demo",
  "/login",
  "/operations",
  "/portfolio",
  "/queue",
  "/trust",
  "/watch",
  "/welcome",
];

/** Whether a path belongs to a top-level application route. */
export function isKnownAppPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    APP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  );
}
