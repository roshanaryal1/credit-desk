import { describe, expect, it } from "vitest";

import { words } from "@/lib/format";
import { watchLabel } from "@/lib/watch/config";

describe("stored codes as words", () => {
  it("writes a code as a sentence-case phrase", () => {
    expect(words("CHECKER_REVIEW")).toBe("Checker review");
    expect(words("wholesale")).toBe("Wholesale");
    expect(words("")).toBe("");
  });

  it("names a watch rule and falls back for an unknown one", () => {
    expect(watchLabel("OVERDUE_FUNDED")).toBe("Funded invoice overdue");
    expect(watchLabel("SOME_NEW_RULE")).toBe("Some new rule");
  });
});
