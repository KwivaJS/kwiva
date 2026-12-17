// Master-detail split view.

import type { ReactNode } from "react";

import { cn } from "../utils";

export function Split({
  list,
  detail,
  className,
}: {
  readonly list: ReactNode;
  readonly detail: ReactNode;
  readonly className?: string;
}): ReactNode {
  return (
    <div
      className={cn(
        "grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(18rem,24rem)_1fr]",
        className
      )}
    >
      <div className="min-h-0 overflow-y-auto rounded-xl border bg-card">
        {list}
      </div>
      <div className="min-h-0 overflow-y-auto rounded-xl border bg-card">
        {detail}
      </div>
    </div>
  );
}
