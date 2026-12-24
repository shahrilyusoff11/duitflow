import { getTranslations } from "@/lib/i18n/server";
import { Brand } from "@/components/brand";
import { LanguageToggle } from "@/components/language";
import { ThemeToggle } from "@/components/theme-toggle";
import "../finance.css";
import "./workspace.css";
import { SignOutButton } from "@/components/auth/auth-buttons";
import { FinanceNavigation } from "@/components/finance/navigation";
import { requirePageUser } from "@/lib/auth/session";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations();
  const user = await requirePageUser();
  return <div className="workspace">
    <a className="skip-link" href="#kandungan">{t("Langkau ke kandungan")}</a>
    <header className="workspace-header">
      <div className="workspace-bar">
        <Brand href="/dashboard" />
        <FinanceNavigation />
        <div className="account-menu">
          <LanguageToggle />
          <ThemeToggle />
          <div className="account-owner">
            <span aria-hidden="true">{Array.from(user.name.trim())[0]?.toUpperCase()}</span>
            <strong>{user.name}</strong>
          </div>
          <SignOutButton />
        </div>
      </div>
    </header>
    <main id="kandungan" tabIndex={-1} className="account-main workspace-main">{children}</main>
  </div>;
}
