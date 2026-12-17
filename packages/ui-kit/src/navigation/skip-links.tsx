// Keyboard-first skip links.

import type { ReactNode } from "react";

export function SkipLinks({
  targets = [{ href: "#main", label: "Skip to content" }],
}: {
  readonly targets?: ReadonlyArray<{ href: string; label: string }>;
}): ReactNode {
  return (
    <div className="sr-only focus-within:not-sr-only focus-within:fixed focus-within:top-2 focus-within:left-2 focus-within:z-[100] focus-within:flex focus-within:gap-2">
      {targets.map((target) => (
        <a
          key={target.href}
          href={target.href}
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
        >
          {target.label}
        </a>
      ))}
    </div>
  );
}
