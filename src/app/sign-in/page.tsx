import { getTranslations } from "@/lib/i18n/server";
import Image from "next/image";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignInButton } from "@/components/auth/auth-buttons";
import { Brand } from "@/components/brand";
import { LanguageToggle } from "@/components/language";
import { ThemeToggle } from "@/components/theme-toggle";
import "./sign-in.css";
import { signInPolicy, userFromHeaders } from "@/lib/auth/session";
import { isAuthConfigured } from "@/lib/config/auth";

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t("Log masuk — DuitFlow") };
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const t = await getTranslations();
  if (await userFromHeaders(await headers())) redirect("/dashboard");
  const available = isAuthConfigured(process.env);
  const policy = await signInPolicy();
  const { error } = await searchParams;
  return <main className="signin-page">
    <div className="site-header wrap">
      <Brand />
      <div className="header-actions">
        <LanguageToggle />
        <ThemeToggle />
        <Link className="quiet-button" href="/demo" aria-label={t("Teroka demo")}>
          <span className="demo-link-full">{t("Teroka demo")}</span><span className="demo-link-short">Demo</span>
        </Link>
      </div>
    </div>
    <div className="signin-layout wrap">
    <div className="signin-art">
      <Image src="/wallet.png" alt="" width={1452} height={1083} sizes="(max-width: 760px) 180px, 42vw" preload />
    </div>
    <section className="auth-card" aria-labelledby="signin-title">
      <p className="kicker">{t("Ruang peribadi")}</p>
      <h1 id="signin-title">{t("Log masuk ke")}<br /><span>DuitFlow.</span></h1>
      <p className="auth-description">{policy?.maintenance
        ? t("DuitFlow sedang diselenggara. Hanya pentadbir boleh masuk buat sementara waktu.")
        : policy?.signupEnabled === false ? t("Pendaftaran baharu ditutup. Akaun sedia ada boleh log masuk melalui GitHub.")
        : t("Gunakan GitHub untuk log masuk atau cipta akaun DuitFlow anda.")}</p>
      {error && <p className="notice" role="alert">{t("Log masuk tidak berjaya. Sila cuba lagi.")}</p>}
      {!available && <p className="notice" role="status">{t("Log masuk belum tersedia. Sila cuba lagi sebentar.")}</p>}
      <SignInButton available={available} />
      <p className="auth-note">{t("GitHub mengesahkan identiti anda. DuitFlow tidak meminta kata laluan anda.")}</p>
      <Link className="text-link" href="/">{t("← Kembali ke halaman utama")}</Link>
    </section>
    </div>
  </main>;
}
