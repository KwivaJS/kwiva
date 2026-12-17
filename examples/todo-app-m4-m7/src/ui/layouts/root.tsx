import { Nav } from "../components/nav";
import type { LayoutProps } from "@kwivajs/ui";

// RootLayout — wraps every page (`src/ui/layouts/root.tsx`). The renderer
// injects `children`, `session`, `url`, and `params` (never each page). The
// document shell (`<html>`, `<div id="root">`) comes from the renderer; a
// layout supplies the app chrome inside it.
export default function RootLayout({ children, session, url }: LayoutProps) {
  return (
    <div className="shell">
      <header className="shell__header">
        <h1 className="shell__brand">Kwiva Todos</h1>
        <Nav session={session} url={url} />
      </header>
      <main className="shell__main">{children}</main>
      <footer className="shell__footer">
        <small>todo-app-m4-m7 — M4 pages, M5 auth, M6 jobs, M7 events</small>
      </footer>
    </div>
  );
}
