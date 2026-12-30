import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

it("presents Credit Desk as a product on every page", () => {
  const files = ["app", "components"].flatMap((root) =>
    readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => join(root, file)),
  );
  expect(files.length).toBeGreaterThan(0);
  const offending = files.filter((file) =>
    /prototype|runway/i.test(readFileSync(file, "utf8")),
  );
  expect(offending).toEqual([]);
});
