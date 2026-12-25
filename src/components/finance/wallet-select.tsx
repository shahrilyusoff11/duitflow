"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { getWalletOptions } from "@/lib/finance/wallets";
import { useTranslations } from "@/components/language";

type Options = Awaited<ReturnType<typeof getWalletOptions>>;
const Wallets = createContext<Options>({ enabled: false, version: 0, choices: [] });
export function WalletProvider({ value, children }: { value: Options; children: ReactNode }) {
  return <Wallets.Provider value={value}>{children}</Wallets.Provider>;
}
export const useWallets = () => useContext(Wallets);

export function WalletName({ id }: { id?: string | null }) {
  const { choices } = useWallets();
  const name = choices.find(w => w.id === id)?.name;
  return name ? <> · {name}</> : null;
}

export function WalletSelect({ initial, optional = false, filter = false, field = "walletId", label }: {
  initial?: string | null; optional?: boolean; filter?: boolean; field?: string; label?: string;
}) {
  const t = useTranslations();
  const { choices, version } = useWallets();
  if (!choices.length) return null;
  const value = initial ?? (optional || filter ? "" : choices[0].id);
  return <>
    {!filter && <input type="hidden" name="walletVersion" value={version} />}
    <label>{label ?? t("Dompet")}
      <select name={field} key={version + ":" + value} defaultValue={value} required={!optional && !filter}>
        {(filter || optional) && <option value="">{filter ? t("Semua dompet") : t("Tanpa dompet")}</option>}
        {choices.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    </label>
  </>;
}
