import type { ComponentProps } from "react";
import { Icon } from "@/components/icon";
import "./category-mark.css";

const categoryIcons = new Map<string, ComponentProps<typeof Icon>["name"]>([
  ["Makanan", "food"], ["Makanan & Minuman", "food"], ["Pengangkutan", "car"],
  ["Bil", "receipt"], ["Bil & Utiliti", "receipt"], ["Keperluan Rumah", "home"],
  ["Kesihatan", "health"], ["Hiburan", "ticket"], ["Gaji", "briefcase"],
  ["Pendapatan Sampingan", "wallet"], ["Pendapatan lain", "wallet"],
]);

export function CategoryMark({ name, income = false }: { name: string; income?: boolean }) {
  const icon = categoryIcons.get(name) ?? (income ? "income" : "expense");
  return <span className="category-mark" data-icon={icon}>
    <Icon name={icon} size={18} />
  </span>;
}
