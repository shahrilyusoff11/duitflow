import Image from "next/image";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignInButton } from "@/components/auth/auth-buttons";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import "./sign-in.css";
import { userFromHeaders } from "@/lib/auth/session";
import { isAuthConfigured } from "@/lib/config/auth";

export const metadata = { title: "Log masuk — DuitFlow" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await userFromHeaders(await headers())) redirect("/dashboard");
  const available = isAuthConfigured(process.env);
  const { error } = await searchParams;
  return <main className="signin-page">
    <div className="site-header wrap">
      <Brand />
      <div className="header-actions">
        <ThemeToggle />
        <Link className="quiet-button" href="/demo">Teroka demo</Link>
      </div>
    </div>
    <div className="signin-layout wrap">
    <div className="signin-art">
      <Image src="/wallet.png" alt="" width={1452} height={1083} sizes="(max-width: 760px) 180px, 42vw" preload />
    </div>
    <section className="auth-card" aria-labelledby="signin-title">
      <p className="kicker">Ruang peribadi</p>
      <h1 id="signin-title">Log masuk ke<br /><span>DuitFlow.</span></h1>
      <p className="auth-description">Gunakan GitHub untuk log masuk atau cipta akaun DuitFlow anda.</p>
      {error && <p className="notice" role="alert">Log masuk tidak berjaya. Sila cuba lagi.</p>}
      {!available && <p className="notice" role="status">Log masuk belum tersedia. Sila cuba lagi sebentar.</p>}
      <SignInButton available={available} />
      <p className="auth-note">GitHub mengesahkan identiti anda. DuitFlow tidak meminta kata laluan anda.</p>
      <Link className="text-link" href="/">← Kembali ke halaman utama</Link>
    </section>
    </div>
  </main>;
}
