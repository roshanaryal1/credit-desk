import { readdirSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

import { APP_PREFIXES, isKnownAppPath } from "@/lib/app-routes";

it("lists every top-level app route, so new routes never 404 in the proxy", () => {
  const dirs = readdirSync(path.join(process.cwd(), "app"), {
    withFileTypes: true,
  })
    .filter((d) => d.isDirectory() && !/^[([_@]/.test(d.name))
    .map((d) => `/${d.name}`)
    .sort();
  expect([...APP_PREFIXES].sort()).toEqual(dirs);
});

it("recognises app paths and rejects unknown ones", () => {
  expect(isKnownAppPath("/")).toBe(true);
  expect(isKnownAppPath("/clients/cli_1/activity")).toBe(true);
  expect(isKnownAppPath("/does-not-exist")).toBe(false);
  expect(isKnownAppPath("/queued")).toBe(false);
});
