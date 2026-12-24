import { WalletMascot } from "@/components/finance/wallet-mascot";
import { Icon } from "@/components/icon";
import { getTranslations } from "@/lib/i18n/server";
import "./loading.css";

export default async function Loading() {
  const t = await getTranslations();
  return <div role="status" className="workspace-loading">
    <div className="loading-scene" aria-hidden="true">
      <span className="loading-slip"><Icon name="income" /></span>
      <span className="loading-slip"><Icon name="expense" /></span>
      <WalletMascot mood="welcome" />
    </div>
    <p>{t("Memuatkan rekod anda…")}</p>
    <div className="loading-stripe" aria-hidden="true" />
  </div>;
}
