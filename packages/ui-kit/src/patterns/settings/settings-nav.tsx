// Reference settings sub-nav: grouped, sticky on desktop, scrollable on mobile.

import type { ReactNode } from "react";

import { Icon } from "../../icons";
import { cn } from "../../utils";

export interface SettingsNavItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: string;
  readonly group?: string;
}

export function SettingsNav({
  items,
  active,
  onSelect,
  className,
}: {
  readonly items: readonly SettingsNavItem[];
  readonly active: string;
  readonly onSelect: (id: string) => void;
  readonly className?: string;
}): ReactNode {
  const groups = new Map<string, SettingsNavItem[]>();
  for (const item of items) {
    const list = groups.get(item.group ?? "General") ?? [];
    list.push(item);
    groups.set(item.group ?? "General", list);
  }
  return (
    <nav
      aria-label="Settings sections"
      className={cn(
        "w-full shrink-0 overflow-x-auto rounded-xl border p-4 sm:w-64 sm:overflow-visible",
        className
      )}
    >
      <div className="flex flex-row gap-1 border-b pb-2 sm:flex-col sm:gap-6 sm:border-none sm:pb-0">
        {[...groups.entries()].map(([group, list]) => (
          <div key={group} className="flex flex-row gap-1 sm:flex-col sm:gap-1">
            <p className="hidden px-3 text-[11px] font-semibold tracking-wider text-muted-foreground/80 uppercase sm:block">
              {group}
            </p>
            <div className="flex flex-row gap-1 sm:flex-col sm:gap-0.5">
              {list.map((item) => {
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "group relative flex items-center gap-2.5 rounded-lg px-2 py-1 text-left text-xs font-medium transition-all sm:text-sm",
                      "focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none",
                      isActive
                        ? "bg-primary/10 text-primary dark:bg-primary/20"
                        : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    )}
                  >
                    <Icon
                      name={item.icon ?? "gear"}
                      className="size-4 shrink-0"
                    />
                    <span className="whitespace-nowrap">{item.label}</span>
                    <Icon
                      name="chevron-right"
                      className={cn(
                        "ml-auto hidden size-3.5 shrink-0 transition-transform sm:block",
                        isActive
                          ? "text-primary opacity-100"
                          : "-translate-x-1 opacity-0 group-hover:opacity-40"
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </nav>
  );
}
