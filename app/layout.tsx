import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { Suspense } from "react";

import { AppFrame } from "@/components/app-frame";
import { Logo } from "@/components/logo";
import { MobileMenu } from "@/components/mobile-menu";
import { NavFallback } from "@/components/nav";
import { PersonaNav } from "@/components/persona-nav";
import { SignOut } from "@/components/sign-out";
import { THEME_SCRIPT, ThemeToggle } from "@/components/theme-toggle";
import { Location } from "@/components/top-bar";
import { DEMO_TODAY } from "@/lib/demo";
import { businessDate } from "@/lib/format";

import "./globals.css";

const sans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Credit Desk", template: "%s | Credit Desk" },
  description:
    "Invoice finance operations: funding checks, portfolio monitoring and decision assurance, with the evidence behind every decision.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-NZ"
      className={`${sans.variable} ${mono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="bg-background text-foreground flex min-h-full flex-col font-sans">
        <a
          href="#main"
          className="focus:bg-background sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <AppFrame
          navigation={
            <aside
              aria-label="Workspace"
              className="credit-desk-sidebar chrome sticky top-0 z-30 flex max-h-dvh flex-col border-b px-4 py-2.5 md:h-dvh md:w-62 md:shrink-0 md:border-r md:border-b-0 md:px-3 md:py-5"
            >
              <MobileMenu
                brand={
                  <div className="flex items-center gap-2.5 md:px-2">
                    <Logo />
                    <span className="text-[0.9375rem] font-semibold tracking-[-0.01em]">
                      Credit Desk
                    </span>
                  </div>
                }
              >
                <Suspense fallback={<NavFallback />}>
                  <PersonaNav />
                </Suspense>
                <div className="flex flex-col gap-2 md:mt-auto">
                  <ThemeToggle />
                  <Suspense>
                    <SignOut />
                  </Suspense>
                </div>
              </MobileMenu>
            </aside>
          }
          topBar={
            <div className="credit-desk-topbar chrome sticky top-0 z-20 hidden h-13 items-center justify-between gap-4 border-b px-8 md:flex">
              <Suspense fallback={<span />}>
                <Location />
              </Suspense>
              <p className="text-muted-foreground num text-sm">
                As of{" "}
                <span className="text-foreground font-medium">
                  {businessDate(DEMO_TODAY)}
                </span>
              </p>
            </div>
          }
        >
          {children}
        </AppFrame>
      </body>
    </html>
  );
}
