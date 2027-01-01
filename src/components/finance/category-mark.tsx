import { Icon } from "@/components/icon";
import { categoryIcons, categoryColours, suggestedIcon } from "@/lib/finance/category-style";
import "./category-mark.css";

export function CategoryMark({
  name,
  income = false,
  style,
}: {
  name: string;
  income?: boolean;
  style?: { icon?: string | null; colour?: string | null };
}) {
  const icon = categoryIcons.find((k) => k === style?.icon) ?? suggestedIcon(name, income);
  const colour = categoryColours.find((k) => k === style?.colour);
  return (
    <span
      className="category-mark"
      data-icon={icon}
      style={colour ? { background: "var(--" + colour + ")" } : undefined}
    >
      <Icon name={icon} size={18} />
    </span>
  );
}
