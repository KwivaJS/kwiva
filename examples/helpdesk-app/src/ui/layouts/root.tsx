import { ClientProvider } from "@kwivajs/client";
import type { ClientProviderProps } from "@kwivajs/client";
import { Link } from "@kwivajs/ui";
import type { LayoutProps } from "@kwivajs/ui";
import { LifeBuoy } from "lucide-react";

import { Nav } from "#/ui/components/nav";
import { ThemeToggle } from "#/ui/components/theme-toggle";

// RootLayout — wraps every page. The document shell comes from the renderer;
// this layout supplies the public chrome (the `/w/**` subtree brings its own
// sidebar shell) and the shared typed-client provider so page components may
// use `@kwivajs/client` hooks on both sides of the wire.
export default function RootLayout({
  children,
  session,
  url,
  queryClient,
  queryState,
}: LayoutProps) {
  const inWorkspace = url === "/w" || url.startsWith("/w/");
  const isAuth = url.startsWith("/login") || url.startsWith("/register");

  return (
    <ClientProvider
      client={queryClient as ClientProviderProps["client"]}
      dehydratedState={queryState as ClientProviderProps["dehydratedState"]}
    >
      {inWorkspace ? (
        children
      ) : (
        <div className="flex min-h-svh flex-col">
          <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
            <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4">
              <Link
                to="/"
                className="flex items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <LifeBuoy className="size-4" />
                </span>
                <span className="font-semibold tracking-tight">Help Desk</span>
              </Link>
              <div className="ml-auto flex items-center gap-1.5">
                {isAuth ? null : <Nav session={session} url={url} />}
                <ThemeToggle />
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
            {children}
          </main>
          {isAuth ? null : (
            <footer className="border-t">
              <div className="mx-auto w-full max-w-6xl px-4 py-4 text-xs text-muted-foreground">
                helpdesk-app — SSR, soft navigation and the typed client
              </div>
            </footer>
          )}
        </div>
      )}
    </ClientProvider>
  );
}
