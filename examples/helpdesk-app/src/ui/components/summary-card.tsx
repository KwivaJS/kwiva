// SummaryCard — one dashboard metric. Values arrive as strings so both SSR
// and soft navigation render exactly the same markup.
export function SummaryCard({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="summary-card">
      <dt className="summary-card__label">{label}</dt>
      <dd className="summary-card__value">{value}</dd>
    </div>
  );
}
