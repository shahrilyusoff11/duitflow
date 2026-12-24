"use client";

import { createContext, useContext, useState, type ComponentProps, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useTranslations } from "@/components/language";

const Hidden = createContext(false);
const Toggle = createContext(() => {});

export function PrivacyProvider({ initial, children }: { initial: boolean; children: ReactNode }) {
  const [hidden, setHidden] = useState(initial);
  function toggle() {
    setHidden(!hidden);
    document.cookie = `duitflow-private=${hidden ? "0" : "1"}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  }
  return <Hidden.Provider value={hidden}><Toggle.Provider value={toggle}>{children}</Toggle.Provider></Hidden.Provider>;
}

export function useAmountsHidden() {
  return useContext(Hidden);
}

export function PrivacyToggle() {
  const t = useTranslations();
  const hidden = useAmountsHidden();
  const toggle = useContext(Toggle);
  const label = hidden ? t("Tunjuk amaun") : t("Sembunyi amaun");
  return <button type="button" className="privacy-toggle" title={label} aria-label={label} onClick={toggle}>
    <Icon name={hidden ? "eyeOff" : "eye"} size={20} /><span>{label}</span>
  </button>;
}

export function PrivateAmount({ children }: { children: ReactNode }) {
  const t = useTranslations();
  return useAmountsHidden() ? <span className="amount-mask" role="img" aria-label={t("Amaun disembunyikan")}>••••</span> : children;
}

export function AmountInput(props: ComponentProps<"input">) {
  const hidden = useAmountsHidden();
  return <input {...props} autoComplete="off" type={hidden ? "password" : "text"} placeholder={hidden ? "••••" : props.placeholder} />;
}
