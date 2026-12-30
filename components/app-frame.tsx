import type { ReactNode } from "react";

/**
 * Keep the workspace shell server-rendered. CSS scopes the full-bleed login
 * based on its own landmark, without client-side router hooks on static routes.
 */
export function AppFrame({
  navigation,
  topBar,
  children,
}: {
  navigation: ReactNode;
  topBar: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="credit-desk-frame flex flex-1 flex-col md:flex-row">
      {navigation}
      <div className="flex min-w-0 flex-1 flex-col">
        {topBar}
        <main
          id="main"
          tabIndex={-1}
          className="credit-desk-content min-w-0 flex-1 px-4 pt-6 pb-10 outline-none md:px-8 md:pt-8 md:pb-14"
        >
          <div className="credit-desk-content-inner mx-auto flex max-w-7xl flex-col gap-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
