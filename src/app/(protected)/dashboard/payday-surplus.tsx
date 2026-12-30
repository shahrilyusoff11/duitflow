"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { useTranslations } from "@/components/language";
import { planningHref } from "@/components/finance/planning-links";
import { PrivacyToggle, useAmountsHidden } from "@/components/finance/privacy";
import type { getDashboard } from "@/lib/finance/dal";
import { displayDate, parseDate } from "@/lib/finance/dates";
import { Decimal } from "@/lib/finance/money";
import { monthlyAction } from "../planning/monthly/actions";
import { Dialog, Money } from "../planning/monthly/dialogs";
import "../planning/monthly/monthly.css";

type Pending = NonNullable<Awaited<ReturnType<typeof getDashboard>>["planning"]>["paydaySurplus"];
type Choice = "budget" | "goal" | "wallet";

export function PaydaySurplus({ pending }: { pending: Pending }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  if (!pending) return message ? <div className="payday-saved" role="status">
    {message}
    <button type="button" aria-label={t("Tutup")} onClick={() => setMessage("")}><Icon name="close" /></button>
  </div> : null;
  const period = displayDate(pending.start, t.locale) + " – " + displayDate(pending.end, t.locale);
  return <>
    <section id="payday-surplus" aria-labelledby="surplus-heading">
      <div>
        <h2 id="surplus-heading"><Icon name="wallet" size={18} />{t("Lebihan sebelum gaji")}</h2>
        <strong><Money value={pending.amount} /></strong>
        <small>{period}</small>
      </div>
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {t("Urus lebihan")} <Icon name="arrow" size={17} />
      </button>
    </section>
    {open && <Decision key={pending.revision} data={pending} period={period} close={() => setOpen(false)}
      saved={text => { setOpen(false); setMessage(text); }} />}
  </>;
}

function Decision({ data, period, close, saved }: {
  data: NonNullable<Pending>; period: string; close: () => void; saved: (text: string) => void;
}) {
  const t = useTranslations();
  const hidden = useAmountsHidden();
  const [busy, start] = useTransition();
  const [choice, setChoice] = useState<Choice>();
  const [goalId, setGoalId] = useState("");
  const [error, setError] = useState("");
  const month = t.month.format(parseDate(data.budgetMonth + "-01"));
  const goal = data.goals.find(g => g.id === goalId);
  const over = goal && new Decimal(data.amount).gt(goal.remaining);
  const ready = !hidden && !busy && (choice === "wallet" || (choice === "budget" && !!data.budgetRevision)
    || (choice === "goal" && !!goal && !over));
  const options = [
    ["budget", "calendar", t("Tambah ke bajet {0}", month)],
    ["goal", "sparkle", t("Masuk tabung")],
    ["wallet", "wallet", t("Kekalkan dalam dompet")],
  ] as const;

  function confirm() {
    if (!ready) return;
    setError("");
    start(async () => {
      try {
        const result = await monthlyAction("payday", {
          choice, revision: data.revision, amount: data.amount,
          ...(choice === "budget" && { budgetRevision: data.budgetRevision }),
          ...(choice === "goal" && { goalId, version: goal?.version }),
        });
        if (result.error) setError(result.error);
        else if (result.saved) saved(choice === "budget" ? t("Lebihan ditambah ke bajet {0}.", month)
          : choice === "goal" ? t("Lebihan disimpan dalam tabung {0}.", goal?.name) : t("Lebihan dikekalkan dalam dompet."));
      } catch {
        setError(t("Sambungan terganggu. Sila cuba lagi."));
      }
    });
  }

  return <Dialog title={t("Urus lebihan")} connect={period} icon="sparkle" close={close} busy={busy}>
    <div className="monthly-connect-body"><section className="surplus-form payday-options">
      <div className="surplus-total">
        <div>{t("Lebihan sebelum gaji")}<strong><Money value={data.amount} /></strong></div>
        <PrivacyToggle />
      </div>
      {(data.bills !== "0.00" || data.reserved !== "0.00") && <dl>
        <div className="surplus-room"><dt>{t("Baki pada {0}", displayDate(data.end, t.locale))}</dt><dd><Money value={data.balance} /></dd></div>
        {data.bills !== "0.00" && <div className="surplus-room"><dt>{t("Bil sebelum gaji")}</dt><dd>− <Money value={data.bills} /></dd></div>}
        {data.reserved !== "0.00" && <div className="surplus-room"><dt>{t("Wang diasingkan")}</dt><dd>− <Money value={data.reserved} /></dd></div>}
      </dl>}
      {options.map(([key, icon, label]) => <button key={key} type="button" className="payday-option" disabled={busy}
        aria-pressed={choice === key} onClick={() => { setError(""); setChoice(key); }}>
        <Icon name={icon} size={18} />{label}<span />
      </button>)}
      {choice === "budget" && (data.budgetRevision
        ? <p>{t("Jumlah ini menambah baki dibawa tanpa menambah pendapatan.")}</p>
        : <Link className="inline-link" href={"/budgets?month=" + data.budgetMonth}>
          {t("Sediakan atau buka semula bajet bersepadu {0}.", month)}</Link>)}
      {choice === "wallet" && <p>{t("Baki dompet, bajet dan tabung kekal seperti sekarang.")}</p>}
      {choice === "goal" && <>
        {data.goals.length > 0 && <label>{t("Tabung")}
          <select value={goalId} disabled={busy} onChange={e => { setGoalId(e.target.value); setError(""); }}>
            <option value="">{t("Pilih tabung")}</option>
            {data.goals.map(g => <option value={g.id} key={g.id}>{g.name} · {g.telegram ? "Telegram" : "Web"}</option>)}
          </select>
        </label>}
        {goal && <div className="surplus-room">{t("Baki sasaran")}<b><Money value={goal.remaining} /></b></div>}
        {over && <p role="alert">{t("Amaun melebihi baki sasaran tabung.")}</p>}
        {!data.goals.length && <p>{t("Tiada tabung dengan baki sasaran.")}</p>}
        {(over || !data.goals.length) && <Link className="inline-link" href={planningHref("goals") + "#new-goal"}>{t("Tambah tabung")}</Link>}
      </>}
    </section></div>
    <div className="monthly-connect-actions">
      <p className="surplus-notice">{hidden ? t("Tunjukkan amaun untuk mengesahkan pilihan.")
        : t("Pilihan ini menggunakan seluruh lebihan. Tiada wang dipindahkan.")}</p>
      {error && <p role="alert" className="surplus-notice">{error}</p>}
      <button type="button" className="quiet-button" onClick={close} disabled={busy}>{t("Batal")}</button>
      <button type="button" className="button" onClick={confirm} disabled={!ready}>{t("Sahkan pilihan")}</button>
    </div>
  </Dialog>;
}
