import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { expect, it } from "vitest";

async function sourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return sourceFiles(full);
      return entry.name.endsWith(".tsx") ? [full] : [];
    }),
  );
  return nested.flat();
}

// Exports are audited (lib/audit/export.ts). next/link prefetches its href.
// The export routes refuse router requests (tests/audit/export-audit.test.ts),
// so this is only an early warning: it sees literal <Link> tags, not aliased
// imports or computed hrefs.
it("links to audited export routes with plain anchors, never next/link", async () => {
  const offenders: string[] = [];
  for (const file of [
    ...(await sourceFiles("app")),
    ...(await sourceFiles("components")),
  ]) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(/<Link\b[^>]*?href=\{?[^>]*?>/g)) {
      if (/\/export\b/.test(match[0])) offenders.push(file);
    }
  }
  expect(offenders).toEqual([]);
});
