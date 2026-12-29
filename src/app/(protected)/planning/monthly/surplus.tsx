"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "@/components/language";
import { planningHref } from "@/components/finance/planning-links";
import { AmountInput, PrivacyToggle, useAmountsHidden } from "@/components/finance/privacy";
import { monthRange } from "@/lib/finance/dates";
import { Decimal } from "@/lib/finance/money";
import { amountValue } from "@/lib/finance/monthly-draft";
import type { Target } from "@/lib/finance/monthly-projection";
import { Dialog, Money } from "./dialogs";

export type SurplusDecision = {
  choice: "free" | "carry";
  deposit: { goalId: string; version: number; amount: string };
};

export function SurplusDialog({ month, total, goals, busy, error, close, submit }: {
  month: string; total: string; goals: Target[]; busy: boolean; error: string;
  close: () => void; submit: (decision: SurplusDecision) => void;
}) {
  const t = useTranslations();
  const hidden = useAmountsHidden();
  const [goalId, setGoalId] = useState("");
  const [input, setInput] = useState("");
  const [carry, setCarry] = useState(false);
  const options = goals.filter(g => g.kind === "goal" && g.available && g.available !== "0.00");
  const selected = options.find(g => g.id === goalId);
  const amount = amountValue(input);
  const surplus = new Decimal(total);
  const problem = !amount ? (input ? t("Masukkan amaun yang sah.") : "")
    : amount.gt(surplus) ? t("Amaun melebihi lebihan bulan ini.")
    : selected?.available && amount.gt(selected.available) ? t("Amaun melebihi baki sasaran tabung.") : "";
  const left = problem ? null : surplus.minus(amount ?? 0).toFixed(2);
  const canSubmit = !busy && !hidden && selected && amount && !problem;
  function confirm() {
    if (!canSubmit) return;
    submit({ choice: carry && left !== "0.00" ? "carry" : "free",
      deposit: { goalId: selected.id, version: selected.version, amount: amount.toFixed(2) } });
  }

  return <Dialog title={t("Simpan lebihan")} icon="sparkle" connect={t.month.format(monthRange(month).start)} busy={busy} close={close}>
    <div className="monthly-connect-body"><section className="surplus-form">
      <div className="surplus-total">
        <div>{t("Boleh diperuntukkan")}<strong><Money value={total} /></strong>
          <small>{t("Termasuk baki fleksibel yang dilepaskan.")}</small></div>
        <PrivacyToggle />
      </div>
      {!options.length ? <>
        <p>{t("Tiada tabung dengan baki sasaran.")}</p>
        <Link className="inline-link" href={planningHref("goals") + "#new-goal"}>{t("Tambah tabung")}</Link>
      </> : <>
        <label>{t("Tabung")}
          <select disabled={busy} value={goalId} onChange={e => setGoalId(e.target.value)}>
            <option value="">{t("Pilih tabung")}</option>
            {options.map(g => <option key={g.id} value={g.id}>{g.name} · {g.telegram ? "Telegram" : "Web"}</option>)}
          </select>
        </label>
        {selected?.available && <div className="surplus-room">
          <span>{t("Baki sasaran")} <b><Money value={selected.available} /></b></span>
          {surplus.gt(selected.available) && <button className="inline-link" type="button" disabled={busy}
            onClick={() => setInput(selected.available!)}>{t("Penuhi sasaran")}</button>}
        </div>}
        <label>{t("Amaun simpanan")}
          <AmountInput inputMode="decimal" placeholder="RM 0.00" disabled={busy} value={input}
            aria-invalid={!!problem} onChange={e => setInput(e.target.value)} />
        </label>
        <div className="surplus-picks">
          {[25, 50, 75, 100].map(percent => {
            const value = surplus.mul(percent).div(100).toFixed(2);
            return <button type="button" key={percent} disabled={busy || value === "0.00"}
              aria-pressed={amount?.eq(value) ?? false} onClick={() => setInput(value)}>
              {percent === 100 ? t("Semua") : percent + "%"}
            </button>;
          })}
        </div>
        {problem && <p role="alert">{problem}</p>}
        <div>
          <div className="surplus-room" aria-live="polite">{t("Baki selepas simpanan")}<strong><Money value={left} /></strong></div>
          {left !== "0.00" && <select aria-label={t("Gunakan baki")} disabled={busy} value={carry ? "carry" : "free"}
            onChange={e => setCarry(e.target.value === "carry")}>
            <option value="free">{t("Kekalkan sebagai baki bebas")}</option>
            <option value="carry">{t("Bawa ke bulan hadapan")}</option>
          </select>}
        </div>
      </>}
    </section></div>
    <div className="monthly-connect-actions">
      {!!options.length && <p className="surplus-notice">{hidden ? t("Tunjukkan amaun untuk mengesahkan simpanan.")
        : t("Pengesahan merekod caruman dan menutup bulan ini. Tiada wang dipindahkan.")}</p>}
      {error && <p className="surplus-notice" role="alert">{error}</p>}
      <button type="button" className="quiet-button" disabled={busy} onClick={close}>{t("Batal")}</button>
      {!!options.length && <button type="button" className="button" disabled={!canSubmit} onClick={confirm}>{t("Sahkan simpanan")}</button>}
    </div>
  </Dialog>;
}
