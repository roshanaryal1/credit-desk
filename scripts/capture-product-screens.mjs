/**
 * Captures the review screen shown on the public page, in both themes and at
 * two widths, and the preview image for shared links. Run against a local server with the seeded fictional book and
 * one-click demo access enabled. Never point it at a live deployment.
 */
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PACKAGE || "playwright");
const sharp = require("sharp");

const origin = process.env.REVIEW_URL || "http://127.0.0.1:3100";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname))
  throw new Error("Capture product screens from a local server only");
const output = path.join(process.cwd(), "app", "welcome");
const invoice = "INV-40223";
const sizes = {
  desk: { width: 1440, height: 900 },
  phone: { width: 390, height: 640 },
};

const browser = await chromium.launch();
await Promise.all(
  ["light", "dark"].flatMap((colorScheme) =>
    Object.entries(sizes).map(async ([name, viewport]) => {
      const context = await browser.newContext({
        viewport,
        colorScheme,
        deviceScaleFactor: 2,
      });
      const page = await context.newPage();
      await page.goto(`${origin}/login`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Credit analyst/ }).click();
      await page.waitForURL((url) => url.pathname === "/queue");
      await page.goto(`${origin}/batches/bat_0008?invoice=inv_0223`, {
        waitUntil: "networkidle",
      });
      const panel = page.getByRole("complementary", {
        name: `Invoice ${invoice}`,
      });
      await panel.waitFor();
      await page.evaluate(() => document.fonts.ready);
      if (name === "phone")
        await panel.evaluate((node) =>
          window.scrollTo(0, scrollY + node.getBoundingClientRect().top - 72),
        );
      const image = await page.screenshot({ animations: "disabled" });
      const file = `${name}-${colorScheme}.webp`;
      await sharp(image).webp({ quality: 86 }).toFile(path.join(output, file));
      console.log(`captured ${file}`);
      await context.close();
    }),
  ),
);

const preview = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  colorScheme: "light",
});
await preview.goto(`${origin}/welcome`, { waitUntil: "networkidle" });
await preview.evaluate(() => document.fonts.ready);
await preview.screenshot({
  path: path.join(output, "opengraph-image.png"),
  animations: "disabled",
});
console.log("captured opengraph-image.png");
await browser.close();
