import { PrivateAmount, AmountInput } from "@/components/finance/privacy";
import { formatMyr } from "@/lib/finance/money";

export function Money({ value }: { value: string }) {
  return <PrivateAmount>{formatMyr(value)}</PrivateAmount>;
}

export function Figures({ items }: { items: [string, string][] }) {
  return <dl className="plan-figures">
    {items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd><Money value={value} /></dd></div>)}
  </dl>;
}

export function Amount({ label, name = "amount", initial, optional = false }: {
  label: string; name?: string; initial?: string; optional?: boolean;
}) {
  return <label>{label}<AmountInput name={name} defaultValue={initial} inputMode="decimal" required={!optional} maxLength={80} placeholder={optional ? "—" : "RM"} /></label>;
}
