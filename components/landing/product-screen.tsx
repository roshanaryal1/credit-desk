import Image from "next/image";

import deskDark from "@/app/welcome/desk-dark.webp";
import deskLight from "@/app/welcome/desk-light.webp";
import phoneDark from "@/app/welcome/phone-dark.webp";
import phoneLight from "@/app/welcome/phone-light.webp";
import { cn } from "@/lib/utils";

const alt =
  "The review screen for the Northgate Workforce Partners batch: 32 invoices listed riskiest first, with INV-40223 open beside them and two checks that fired.";

const SCREENS = [
  { src: deskLight, show: "hidden sm:block dark:hidden", sizes: "76rem" },
  { src: deskDark, show: "hidden dark:sm:block", sizes: "76rem" },
  { src: phoneLight, show: "sm:hidden dark:hidden", sizes: "24rem" },
  { src: phoneDark, show: "hidden dark:max-sm:block", sizes: "24rem" },
];

/**
 * The real review screen, from scripts/capture-product-screens.mjs. One image
 * shows for the current theme and width; the browser skips the hidden ones.
 */
export function ProductScreen() {
  return SCREENS.map(({ src, show, sizes }) => (
    <Image
      key={src.src}
      src={src}
      alt={alt}
      sizes={sizes}
      className={cn("h-auto w-full rounded-2xl border shadow-2xl", show)}
    />
  ));
}
