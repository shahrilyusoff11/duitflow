"use client";

import { Decimal, formatMyr } from "@/lib/finance/money";
import { amountValue } from "@/lib/finance/monthly-draft";
import { PrivateAmount } from "./privacy";
import { useEffect, useRef, useState, createContext, useContext, type ReactNode } from "react";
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
  const name = choices.find((w) => w.id === id)?.name;
  return name ? <> · {name}</> : null;
}

export function WalletSelect({
  initial,
  optional = false,
  filter = false,
  field = "walletId",
  label,
}: {
  initial?: string | null;
  optional?: boolean;
  filter?: boolean;
  field?: string;
  label?: string;
}) {
  const t = useTranslations();
  const { choices, version } = useWallets();
  if (!choices.length) return null;
  const value = initial ?? (optional || filter ? "" : choices[0].id);
  return (
    <>
      {!filter && <input type="hidden" name="walletVersion" value={version} />}
      <label>
        {label ?? t("Dompet")}
        <select name={field} key={version + ":" + value} defaultValue={value} required={!optional && !filter}>
          {(filter || optional) && <option value="">{filter ? t("Semua dompet") : t("Tanpa dompet")}</option>}
          {choices.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function WalletImpact({ included = false, editing = false }: { included?: boolean; editing?: boolean }) {
  const t = useTranslations();
  const { choices } = useWallets();
  const ref = useRef<HTMLDivElement>(null);
  const [fields, setFields] = useState({ wallet: "", amount: "", day: "", type: "", included: false });
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    function sync() {
      const f = new FormData(form!);
      setFields({
        wallet: String(f.get("walletId")),
        amount: String(f.get("amount")),
        day: String(f.get("occurredOn")),
        type: String(f.get("type")),
        included: f.has("inOpening"),
      });
    }
    sync();
    form.addEventListener("input", sync);
    form.addEventListener("change", sync);
    return () => {
      form.removeEventListener("input", sync);
      form.removeEventListener("change", sync);
    };
  }, [choices]);
  if (!choices.length) return null;
  const row = choices.find((c) => c.id === fields.wallet);
  const amount = amountValue(fields.amount);
  const earlier = !!(row?.snapshotOn && fields.day && fields.day < row.snapshotOn);
  const delta = amount && fields.type === "INCOME" ? amount : amount?.negated();
  return (
    <div ref={ref} className="wallet-impact">
      <input type="hidden" name="reviewOpening" value="1" />
      {row &&
        (earlier ? (
          <small>
            {t("Sebelum tarikh baki semasa")} · {t("Hanya laporan berubah.")}
          </small>
        ) : (
          <label>
            <input
              style={{ width: "18px", height: "18px", minHeight: 0, flexShrink: 0, accentColor: "var(--ink)" }}
              key={row.id}
              type="checkbox"
              name="inOpening"
              defaultChecked={included}
            />
            {t("Sudah termasuk dalam baki permulaan")}
          </label>
        ))}
      {row && !editing && delta && (
        <small aria-live="polite">
          {amount?.eq(row.opening) &&
            !fields.included &&
            !earlier &&
            fields.type === "INCOME" &&
            t("Amaun sama dengan baki permulaan. Semak supaya tidak dikira dua kali.")}{" "}
          {row.name} ·{" "}
          <PrivateAmount>
            {formatMyr(row.balance)} →{" "}
            {formatMyr(new Decimal(row.balance).plus(earlier || fields.included ? 0 : delta).toFixed(2))}
          </PrivateAmount>
        </small>
      )}
    </div>
  );
}
