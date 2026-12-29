"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import { useTranslations } from "@/components/language";

export function BreakdownToggle() {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return <button type="button" className="breakdown-toggle" aria-expanded={open} aria-controls="dashboard-breakdown"
    onClick={() => setOpen(!open)}>
    {open ? t("Tutup pecahan bajet") : t("Lihat pecahan bajet")}<Icon name="chevron" size={16} />
  </button>;
}
