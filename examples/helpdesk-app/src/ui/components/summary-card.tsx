// SummaryCard — one dashboard metric. Values arrive as strings so both SSR
// and soft navigation render exactly the same markup.
import { cn } from "../lib/utils";
import { Card } from "./ui/card";

export function SummaryCard({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <Card className="summary-card">
      <dt
        className={cn(
          "summary-card__label",
          "text-xs uppercase tracking-wide text-muted"
        )}
      >
        {label}
      </dt>
      <dd
        className={cn(
          "summary-card__value",
          "mt-1 text-2xl font-semibold tabular-nums"
        )}
      >
        {value}
      </dd>
    </Card>
  );
}
