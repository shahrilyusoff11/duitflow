"use client";

import { useTranslations } from "@/components/language";
import { useActionState, useId } from "react";
import { mutateAiConsent } from "@/app/(protected)/settings/actions";

function useModes() {
  const t = useTranslations();
  return {
    chat: {
      on: "enable", off: "disable", consent: "deepseek-chat",
      label: t("Saya bersetuju menghantar mesej Telegram yang telah ditapis kepada DeepSeek untuk memilih fungsi DuitFlow."),
      activate: t("Hidupkan AI dengan persetujuan"), deactivate: t("Matikan AI"),
    },
    assistant: {
      on: "assistant-on", off: "assistant-off", consent: "assistant-signals",
      label: t("Saya setuju berkongsi mesej ditapis, jenis topik dan petunjuk kewangan di atas dengan DeepSeek untuk mod perbualan."),
      activate: t("Hidupkan mod perbualan"), deactivate: t("Matikan mod perbualan"),
    },
    free: {
      on: "free-on", off: "free-off", consent: "deepseek-dialogue-v1",
      label: t("Saya setuju menghidupkan mod perbualan dan berkongsi teks mesej serta sejarah sembang umum yang diterangkan di atas dengan DeepSeek."),
      activate: t("Hidupkan sembang bebas"), deactivate: t("Matikan sembang bebas"),
    },
  };
}

export function AiSettingsForm({ enabled, isDemo, mode = "chat" }: { enabled: boolean; isDemo: boolean; mode?: keyof ReturnType<typeof useModes> }) {
  const t = useTranslations();
  const settings = useModes()[mode];
  const [state, action, pending] = useActionState(mutateAiConsent, { ok: false, message: "" });
  const feedbackId = useId();
  return <form action={action} className="finance-form" aria-busy={pending} aria-describedby={state.message ? feedbackId : undefined}>
    <input type="hidden" name="operation" value={enabled ? settings.off : settings.on} />
    <fieldset disabled={pending || isDemo}>
      {!enabled && <label className="consent-label"><input type="checkbox" name="consent" value={settings.consent} required /> <span>{settings.label}</span></label>}
      <button className="button" type="submit">{pending ? t("Menyimpan…") : enabled ? settings.deactivate : settings.activate}</button>
    </fieldset>
    {isDemo && <p>{t("Akaun demo tidak boleh menggunakan AI.")}</p>}
    {state.message && <p id={feedbackId} role={state.ok ? "status" : "alert"} className={state.ok ? "form-success" : "form-error"}>{state.message}</p>}
  </form>;
}
