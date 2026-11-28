import type { LayoutProps } from "@kwiva/ui";

import { WorkspaceNav } from "../components/workspace-nav";

// WorkspaceLayout — the implementation of the `/w/**` chrome. Mirroring the
// route requires the file `w.tsx`; this named file is the canonical home of the
// component and `w.tsx` re-exports it for discovery (see layouts/index.ts).
export function WorkspaceLayout({ children, params, url }: LayoutProps) {
  const slug = params.slug ?? "";
  return (
    <section className="workspace" data-workspace={slug}>
      <WorkspaceNav slug={slug} url={url} />
      <div className="workspace__body">{children}</div>
    </section>
  );
}

export default WorkspaceLayout;
