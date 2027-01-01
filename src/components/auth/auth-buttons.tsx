"use client";

import { useTranslations } from "@/components/language";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { authClient } from "@/lib/auth/client";

export function SignInButton({ available,callbackURL="/dashboard" }: { available: boolean; callbackURL?:string }) {
  const t = useTranslations();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signIn() {
    setError("");
    setPending(true);
    try {
      const result = await authClient.signIn.social({
        provider: "github", callbackURL, errorCallbackURL: "/sign-in?error=oauth",
      });
      if (result.error) { setError(t("Log masuk tidak berjaya. Sila cuba lagi sebentar.")); setPending(false); }
    } catch {
      setError(t("Sambungan terganggu. Sila cuba lagi."));
      setPending(false);
    }
  }

  return <>
    <button className="button button-dark auth-button" type="button" disabled={!available || pending} onClick={signIn}>
      <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 .5a11.8 11.8 0 0 0-3.73 23c.59.11.8-.25.8-.57v-2.2c-3.28.72-3.97-1.39-3.97-1.39-.54-1.37-1.31-1.74-1.31-1.74-1.07-.73.08-.72.08-.72 1.19.08 1.81 1.22 1.81 1.22 1.05 1.8 2.76 1.28 3.43.98.11-.76.42-1.28.75-1.57-2.62-.3-5.38-1.31-5.38-5.84 0-1.29.46-2.34 1.22-3.16-.12-.3-.53-1.5.12-3.12 0 0 .99-.32 3.25 1.21a11.2 11.2 0 0 1 5.91 0c2.25-1.53 3.24-1.21 3.24-1.21.65 1.62.24 2.82.12 3.12.76.82 1.22 1.87 1.22 3.16 0 4.54-2.77 5.54-5.4 5.83.43.37.8 1.09.8 2.2v3.25c0 .32.21.69.81.57A11.8 11.8 0 0 0 12 .5Z" />
      </svg>
      {pending ? t("Menyambung ke GitHub…") : t("Teruskan dengan GitHub")}
    </button>
    <p className="form-feedback" role="status" aria-live="polite">{error}</p>
  </>;
}

export function SignOutButton() {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    setPending(true);
    setError("");
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setError(t("Log keluar tidak berjaya. Sila cuba lagi."));
        setPending(false);
        return;
      }
      router.replace("/sign-in");
      router.refresh();
    } catch {
      setError(t("Sambungan terganggu. Sila cuba lagi."));
      setPending(false);
    }
  }

  return <div className="signout-control">
    <button className="quiet-button" type="button" disabled={pending} onClick={signOut}><Icon name="exit" size={17} />{pending ? t("Sedang log keluar…") : t("Log keluar")}</button>
    <p className="form-feedback" role="status" aria-live="polite">{error}</p>
  </div>;
}
