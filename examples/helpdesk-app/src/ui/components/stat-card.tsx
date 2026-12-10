import type { LucideIcon } from "lucide-react";

import { cn } from "#/ui/lib/utils";

type Tone = "neutral" | "blue" | "amber" | "emerald" | "red";

const TONES: Record<Tone, { tile: string; gradient: string }> = {
  neutral: {
    tile: "bg-muted text-foreground",
    gradient: "from-muted/70 via-muted/30",
  },
  blue: {
    tile: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    gradient: "from-blue-500/10 via-sky-500/5",
  },
  amber: {
    tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    gradient: "from-amber-500/10 via-orange-500/5",
  },
  emerald: {
    tile: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    gradient: "from-emerald-500/10 via-green-500/5",
  },
  red: {
    tile: "bg-red-500/10 text-red-600 dark:text-red-400",
    gradient: "from-red-500/10 via-rose-500/5",
  },
};

/** One dashboard metric card, styled after Ticketly's stat tiles. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "neutral",
}: {
  label: string;
  value: number | string;
  hint?: string;
  icon: LucideIcon;
  tone?: Tone;
}) {
  const style = TONES[tone];
  return (
    <div className="rounded-2xl border bg-background p-1.5">
      <div
        className={cn(
          "flex items-center gap-4 rounded-xl border bg-gradient-to-br to-background p-4",
          style.gradient
        )}
      >
        <div
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-lg",
            style.tile
          )}
        >
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-2xl leading-tight font-semibold tabular-nums">
            {value}
          </p>
          {hint === undefined ? null : (
            <p className="truncate text-xs text-muted-foreground">{hint}</p>
          )}
        </div>
      </div>
    </div>
  );
}
