// Reference settings: max-w-7xl, sticky grouped sub-nav, content cards.

import { useState, type ReactNode } from "react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Icon,
  cn,
} from "@kwivajs/ui-kit";

export interface SettingsSection {
  readonly id: string;
  readonly label: string;
  readonly icon?: string;
  readonly group?: string;
  readonly content?: ReactNode;
}

function SettingsNav({
  groups,
  active,
  onSelect,
}: {
  readonly groups: ReadonlyMap<string, SettingsSection[]>;
  readonly active: string;
  readonly onSelect: (id: string) => void;
}): ReactNode {
  return (
    <aside className="w-full shrink-0 lg:sticky lg:top-6 lg:w-64">
      <nav
        aria-label="Settings sections"
        className="w-full overflow-x-auto rounded-xl border p-4"
      >
        <div className="flex flex-row gap-1 border-b pb-2 sm:flex-col sm:gap-6 sm:border-none sm:pb-0">
          {[...groups.entries()].map(([group, list]) => (
            <div
              key={group}
              className="flex flex-row gap-1 sm:flex-col sm:gap-1"
            >
              <p className="hidden px-3 text-[11px] font-semibold tracking-wider text-muted-foreground/80 uppercase sm:block">
                {group}
              </p>
              <div className="flex flex-row gap-1 sm:flex-col sm:gap-0.5">
                {list.map((section) => (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => onSelect(section.id)}
                    aria-current={active === section.id ? "page" : undefined}
                    className={cn(
                      "group relative flex items-center gap-2.5 rounded-lg px-2 py-1 text-left text-xs font-medium transition-all sm:text-sm",
                      "focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none",
                      active === section.id
                        ? "bg-primary/10 text-primary dark:bg-primary/20"
                        : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    )}
                  >
                    <Icon
                      name={section.icon ?? "gear"}
                      className="size-4 shrink-0"
                    />
                    <span className="whitespace-nowrap">{section.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </nav>
    </aside>
  );
}

export function SettingsLayout({
  title,
  sections = [],
  children,
}: {
  readonly title: string;
  readonly sections?: readonly SettingsSection[];
  readonly children?: ReactNode;
}): ReactNode {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const groups = new Map<string, SettingsSection[]>();
  for (const section of sections) {
    const list = groups.get(section.group ?? "General") ?? [];
    list.push(section);
    groups.set(section.group ?? "General", list);
  }
  const current =
    sections.find((section) => section.id === active)?.content ?? children;
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">
          Manage your workspace and account preferences.
        </p>
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <SettingsNav groups={groups} active={active} onSelect={setActive} />
        <main className="min-w-0 flex-1 space-y-4">
          {current ?? (
            <Card>
              <CardHeader>
                <CardTitle>Settings</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                No settings declared.
              </CardContent>
            </Card>
          )}
        </main>
      </div>
    </div>
  );
}
