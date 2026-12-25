import { getTranslations } from "@/lib/i18n/server";
import { WalletProvider } from "@/components/finance/wallet-select";
import { getWalletOptions } from "@/lib/finance/wallets";
import { Brand } from "@/components/brand";
import { LanguageToggle } from "@/components/language";
import { ThemeToggle } from "@/components/theme-toggle";
import "../finance.css";
import "./workspace.css";
import { cookies } from "next/headers";
import { PrivacyProvider, PrivacyToggle } from "@/components/finance/privacy";
import { FinanceNavigation, ProfileMenu } from "@/components/finance/navigation";
import { requirePageUser } from "@/lib/auth/session";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations();
  const user = await requirePageUser();
  const hidden = (await cookies()).get("duitflow-private")?.value === "1";
  return <PrivacyProvider initial={hidden}><WalletProvider value={await getWalletOptions(user.id)}><div className="workspace">
    <a className="skip-link" href="#kandungan">{t("Langkau ke kandungan")}</a>
    <header className="workspace-header">
      <div className="workspace-bar">
        <Brand href="/dashboard" />
        <FinanceNavigation />
        <div className="account-menu">
          <PrivacyToggle />
          <LanguageToggle />
          <ThemeToggle />
          <ProfileMenu name={user.name} />
        </div>
      </div>
    </header>
    <main id="kandungan" tabIndex={-1} className="account-main workspace-main">{children}</main>
  </div></WalletProvider></PrivacyProvider>;
}
