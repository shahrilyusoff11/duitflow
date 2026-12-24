"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "@/components/language";
import { mutateFinance } from "@/app/(protected)/actions";
import { Icon } from "@/components/icon";

type Undo = { token: string; expiresAt: number };

export function UndoDelete({ undo }: { undo: Undo | null }) {
  const t = useTranslations();
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    if (!restored) return;
    const timer = setTimeout(() => setRestored(false), 5000);
    return () => clearTimeout(timer);
  }, [restored]);
  if (undo) return <UndoOffer key={undo.token} {...undo} onRestored={() => setRestored(true)} />;
  return restored ? <div className="undo-delete" role="status">{t("Transaksi dipulihkan.")}</div> : null;
}

function UndoOffer({ token, expiresAt, onRestored }: Undo & { onRestored: () => void }) {
  const t = useTranslations();
  const [seconds, setSeconds] = useState<number>();
  const [error, setError] = useState("");
  const [pending, restore] = useTransition();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const remaining = expiresAt - Date.now();
      setSeconds(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining > 0) timer = setTimeout(tick, Math.min(1000, remaining));
    }
    tick();
    return () => clearTimeout(timer);
  }, [expiresAt]);

  if (seconds === 0 && !pending) return null;
  return <div className="undo-delete">
    <span role="status">{error || t("Transaksi dipadam.")}</span>
    {seconds !== undefined && !pending && <span role="timer">{seconds}s</span>}
    <button type="button" className="quiet-button" disabled={pending} onClick={() => restore(async () => {
      const body = new FormData();
      body.set("operation", "undoTransaction");
      body.set("token", token);
      try {
        const result = await mutateFinance({ message: "", ok: false }, body);
        if (result.ok) onRestored();
        else setError(result.message);
      } catch { setError(t("Sambungan terganggu. Sila cuba lagi.")); }
    })}><Icon name="undo" />{pending ? t("Memulihkan…") : t("Pulihkan")}</button>
  </div>;
}
