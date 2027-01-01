"use client";

import { useState } from "react";
import { useTranslations } from "@/components/language";
import { useWallets } from "./wallet-select";
import { formatMyr } from "@/lib/finance/money";
import { useAmountsHidden } from "./privacy";

type Transfer = { id: string; label: string; day: string; amount: string };
export function SavingFields({ initial, transfers = [] }: { initial?: string | null; transfers?: Transfer[] }) {
  const { choices, version } = useWallets();
  const t = useTranslations();
  const hidden = useAmountsHidden();
  const [from, setFrom] = useState(initial && choices.some((w) => w.id === initial) ? initial : "track");
  if (!choices.length) return <p>{t("Jejak sahaja. Tiada perubahan baki dompet.")}</p>;
  return (
    <>
      <input type="hidden" name="savingVersion" value={version} />
      <label>
        {t("Sumber simpanan")}
        <select name="savingFrom" value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="track">{t("Jejak sahaja")}</option>
          {choices.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
          {!!transfers.length && <option value="existing">{t("Pautkan pindahan sedia ada")}</option>}
        </select>
      </label>
      {from === "existing" ? (
        <label>
          {t("Pindahan dengan tarikh dan amaun yang sama")}
          <select name="transferId" required defaultValue="">
            <option value="" disabled>
              {t("Pilih pindahan")}
            </option>
            {transfers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.day} · {m.label} · {hidden ? "••••" : formatMyr(m.amount)}
              </option>
            ))}
          </select>
        </label>
      ) : from === "track" ? (
        <p>{t("Jejak sahaja. Tiada perubahan baki dompet.")}</p>
      ) : (
        <>
          <label>
            {t("Destinasi")}
            <select key={from} name="savingTo">
              <option value="external">{t("Simpanan luar · ASB, Tabung Haji, dll.")}</option>
              {choices
                .filter((w) => w.id !== from)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
            </select>
          </label>
          <p>{t("Baki dompet akan dikemas kini. Tiada belanja atau pindahan bank sebenar.")}</p>
        </>
      )}
    </>
  );
}
