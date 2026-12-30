import { describe, expect, it } from "vitest";

import {
  DEMO_PERSONA_KEYS,
  demoRouteAllowed,
  type DemoPersona,
} from "@/lib/demo-personas";
import { isActivePath, locationOf, navGroups } from "@/lib/navigation";

const hrefs = (options: Parameters<typeof navGroups>[0]) =>
  navGroups(options).flatMap((group) => group.items.map((item) => item.href));

describe("workspace navigation", () => {
  it.each(DEMO_PERSONA_KEYS as readonly DemoPersona[])(
    "offers %s only routes that persona may open",
    (persona) => {
      const links = hrefs({ persona });
      expect(links.length).toBeGreaterThan(0);
      for (const href of links)
        expect(demoRouteAllowed(persona, href), href).toBe(true);
    },
  );

  it("limits a verified user to the exact allowed routes", () => {
    expect(hrefs({ persona: null, allowed: ["/about"] })).toEqual(["/about"]);
    expect(hrefs({ persona: null, allowed: [] })).toEqual([]);
  });

  it("shows a signed-out visitor only the public page", () => {
    expect(hrefs({ persona: null })).toEqual(["/about"]);
  });

  it("marks nested pages as part of their section, without prefix clashes", () => {
    expect(isActivePath("/clients/cli_1/activity", "/clients")).toBe(true);
    expect(isActivePath("/watchers", "/watch")).toBe(false);
    expect(isActivePath("/queue", "/")).toBe(false);
    expect(locationOf("/queue/sla")).toEqual({
      section: "Work",
      page: "Review queue",
    });
    expect(locationOf("/login")).toBeNull();
  });
});
