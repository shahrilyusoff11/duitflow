"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import type { accountReview } from "@/lib/finance/account-data";
import { useTranslations } from "@/components/language";
import { SignInButton } from "@/components/auth/auth-buttons";
import { changeAlerts, finishAccount } from "./data-actions";

export function AccountSessionSync() {
  useEffect(() => {
    function ended(event: StorageEvent) {
      if (event.key === "duitflow-ended") location.replace("/sign-in");
    }
    window.addEventListener("storage", ended);
    return () => window.removeEventListener("storage", ended);
  }, []);
  return null;
}

type Review = Awaited<ReturnType<typeof accountReview>>;

export function DashboardControls({ alerts, display }: Pick<Review, "alerts" | "display">) {
  const t = useTranslations();
  const [saved, setSaved] = useState(false);
  return (
    <section id="dashboard" className="account-card df-settings" aria-labelledby="dashboard-settings">
      <h2 id="dashboard-settings">{t("Dashboard")}</h2>
      <form
        className="finance-form"
        onChange={() => setSaved(false)}
        action={async (form) => {
          await changeAlerts(form);
          setSaved(true);
        }}
      >
        <label>
          {t("Paparan had kategori")}
          <select name="display" defaultValue={display}>
            <option value="expanded">{t("Paparkan senarai penuh")}</option>
            <option value="collapsed">{t("Lipat senarai")}</option>
            <option value="hidden">{t("Sembunyikan")}</option>
          </select>
        </label>
        <label>
          {t("Amaran had kategori di Dashboard")}
          <select name="alerts" defaultValue={alerts}>
            <option value="all">{t("Semua amaran")}</option>
            <option value="exceeded">{t("Apabila mencapai had sahaja")}</option>
            <option value="hidden">{t("Sembunyikan")}</option>
          </select>
        </label>
        <button className="quiet-button">{t("Simpan")}</button>
        {saved && <p role="status">{t("Perubahan disimpan.")}</p>}
      </form>
    </section>
  );
}

export function DataControls({ review }: { review: Review }) {
  const t = useTranslations();
  const [kind, choose] = useState<"RESET" | "DELETE">();
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const c = review.counts;
  return (
    <section id="data" className="account-card df-settings" aria-labelledby="account-settings">
      <h2 id="account-settings">{t("Data dan akaun")}</h2>
      <details>
        <summary>{t("Urus data atau padam akaun")}</summary>
        <p>
          {t("Eksport CSV hanya merangkumi transaksi dan tag.")}{" "}
          <Link className="text-link" href="/planning?tab=files">
            {t("Import & eksport")}
          </Link>
        </p>
        <div className="df-row">
          <button type="button" disabled={busy} className="quiet-button" onClick={() => choose("RESET")}>
            {t("Tetapkan semula data saya")}
          </button>
          <button type="button" disabled={busy || review.blocked} className="danger" onClick={() => choose("DELETE")}>
            {t("Padam akaun saya")}
          </button>
        </div>
        {review.blocked && <p>{t("Buka pendaftaran dan tamatkan penyelenggaraan sebelum memadam akaun pentadbir.")}</p>}
        {kind && (
          <form
            className="finance-form"
            key={kind}
            method="post"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              start(async () => {
                try {
                  const result = await finishAccount(form);
                  if (result.done) {
                    try {
                      localStorage.removeItem("duitflow-theme");
                      localStorage.setItem("duitflow-ended", String(Date.now()));
                    } catch {}
                    location.replace(result.done === "DELETE" ? "/" : "/sign-in");
                  } else setError(result.error);
                } catch {
                  setError(t("Semak sambungan dan muat semula untuk mengesahkan perubahan."));
                }
              });
            }}
          >
            <h3>{kind === "RESET" ? t("Tetapkan semula data saya") : t("Padam akaun saya")}</h3>
            <p>
              {t(
                "{0} transaksi · {1} bil · {2} tabung web · {3} hutang · {4} dompet · {5} bajet · {6} kategori",
                c.transactions,
                c.bills,
                c.goals,
                c.debts,
                c.wallets,
                c.plans + c.limits,
                c.categories,
              )}
            </p>
            <p>{t("{0} caruman · {1} sambungan Telegram", c.contributions, c.linked)}</p>
            <p>
              {t(
                "Semua rekod kewangan, tetapan peribadi, sejarah simpanan, akses AI dan sambungan Telegram dalam DuitFlow akan dipadam. Semua sesi ditamatkan. Tindakan ini kekal.",
              )}
            </p>
            <strong>
              {kind === "RESET"
                ? t("Akaun anda kekal. Kategori asal akan dipulihkan.")
                : t("Akaun DuitFlow turut dipadam. Akaun GitHub anda kekal.")}
            </strong>
            {!review.fresh ? (
              <>
                <p>{t("Log masuk semula melalui GitHub untuk mengesahkan identiti dalam masa lima minit.")}</p>
                <SignInButton available callbackURL="/settings#data" />
              </>
            ) : (
              <>
                <input type="hidden" name="kind" value={kind} />
                <input type="hidden" name="token" value={review.token} />
                <label>
                  {t("Taip {0} untuk mengesahkan", kind)}
                  <input name="confirmation" autoComplete="off" pattern={kind} required />
                </label>
                <button type="submit" disabled={busy} className="danger">
                  {kind === "DELETE" ? t("Sahkan padam akaun") : t("Sahkan tetapan semula")}
                </button>
              </>
            )}
            <button
              className="quiet-button"
              type="button"
              disabled={busy}
              onClick={() => {
                choose(undefined);
                setError("");
              }}
            >
              {t("Batal")}
            </button>
            {error && <p role="alert">{error}</p>}
          </form>
        )}
      </details>
    </section>
  );
}
