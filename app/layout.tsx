import type { Metadata } from "next";
import { Public_Sans } from "next/font/google";

import { Suspense } from "react";

import { AppFrame } from "@/components/app-frame";
import { MobileMenu } from "@/components/mobile-menu";
import { NavFallback } from "@/components/nav";
import { PersonaNav } from "@/components/persona-nav";
import { SignOut } from "@/components/sign-out";
import { THEME_SCRIPT, ThemeToggle } from "@/components/theme-toggle";
import { DEMO_DATE_NOTICE, DEMO_DATE_SHORT } from "@/lib/demo";

import "./globals.css";

const publicSans = Public_Sans({
  variable: "--font-public-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Credit Desk", template: "%s | Credit Desk" },
  description: "Prototype credit operations desk. All data is synthetic.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-NZ"
      className={`${publicSans.variable} h-full antialiased`}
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
        <div
          role="note"
          className="bg-status-flagged-bg text-status-flagged border-b px-4 py-1 text-center text-xs sm:py-1.5"
        >
          Prototype for discussion. All data is synthetic.
          <span className="hidden sm:inline"> {DEMO_DATE_NOTICE}</span>
        </div>
        <AppFrame
          navigation={
            <aside className="bg-card/60 flex flex-col border-b px-3 py-2 md:w-60 md:shrink-0 md:gap-4 md:border-r md:border-b-0 md:px-4 md:py-7">
              <MobileMenu
                brand={
                  <div className="px-3">
                    <p className="leading-5 font-semibold tracking-tight md:leading-6">
                      Credit Desk
                    </p>
                    <p className="text-muted-foreground hidden text-xs md:block">
                      Invoice finance operations
                    </p>
                    <p className="text-muted-foreground text-xs sm:hidden">
                      {DEMO_DATE_SHORT}
                    </p>
                  </div>
                }
              >
                <Suspense>
                  <SignOut />
                </Suspense>
                <Suspense fallback={<NavFallback />}>
                  <PersonaNav />
                </Suspense>
                <div className="flex flex-wrap items-center md:mt-auto md:flex-col md:items-start">
                  <ThemeToggle />
                </div>
              </MobileMenu>
            </aside>
          }
        >
          {children}
        </AppFrame>
      </body>
    </html>
  );
}
