// Lightweight meter used by the priority breakdown. `value` is 0-100.
import { cn } from "#/ui/lib/utils";

export function Progress({
  value,
  className,
  barClassName,
  label,
}: {
  value: number;
  className?: string;
  barClassName?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={label}
      data-slot="progress"
      className={cn(
        "relative h-1.5 w-full overflow-hidden rounded-full bg-muted",
        className
      )}
    >
      <div
        data-slot="progress-indicator"
        className={cn("h-full rounded-full bg-primary", barClassName)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
