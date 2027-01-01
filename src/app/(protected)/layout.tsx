import { getTranslations } from "@/lib/i18n/server";
import { listEntryCategories } from "@/lib/finance/dal";
import { todayInMalaysia } from "@/lib/finance/dates";
import { BillQueue } from "@/components/finance/bill-queue";
import { WalletProvider } from "@/components/finance/wallet-select";
import { AccountSessionSync } from "./settings/data-controls";
import { getWalletOptions } from "@/lib/finance/wallets";
import { Brand } from "@/components/brand";
import { LanguageToggle } from "@/components/language";
import { ThemeToggle } from "@/components/theme-toggle";
import "../finance.css";
import "./workspace.css";
import "./flow.css";
import { cookies } from "next/headers";
import { PrivacyProvider, PrivacyToggle } from "@/components/finance/privacy";
import { FinanceNavigation, ProfileMenu } from "@/components/finance/navigation";
import { requirePageUser } from "@/lib/auth/session";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations();
  const user = await requirePageUser();
  const hidden = (await cookies()).get("duitflow-private")?.value === "1";
  const [wallets, categories] = await Promise.all([getWalletOptions(user.id), listEntryCategories(user.id)]);
  return <PrivacyProvider initial={hidden}><WalletProvider value={wallets}>
    <div className="workspace">
      <a className="skip-link" href="#kandungan">{t("Langkau ke kandungan")}</a>
      <header className="workspace-header">
        <div className="workspace-bar">
          <Brand href="/dashboard" />
          <FinanceNavigation entryCategories={categories} today={todayInMalaysia()} />
          <div className="account-menu">
            <PrivacyToggle />
            <LanguageToggle />
            <ThemeToggle />
            <ProfileMenu name={user.name} admin={user.admin} />
          </div>
        </div>
      </header>
      <main id="kandungan" tabIndex={-1} className="account-main workspace-main">
        {user.maintenance && <p className="system-banner">{t("Mod penyelenggaraan aktif. Hanya anda boleh masuk.")}</p>}
        {user.announcement && <aside className="system-banner"><strong>{t("Pengumuman")}</strong>{user.announcement}</aside>}
        {children}
        <AccountSessionSync/>
        <BillQueue/>
      </main>
    </div>
  </WalletProvider></PrivacyProvider>;
}
