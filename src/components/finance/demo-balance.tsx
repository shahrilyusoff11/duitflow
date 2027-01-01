import { Icon } from "@/components/icon";
import type { getDemoSnapshot } from "@/lib/demo/snapshot";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { getTranslations } from "@/lib/i18n/server";
import "./demo-balance.css";

export async function DemoBalance({
  demo,
  linked = false,
}: {
  demo: ReturnType<typeof getDemoSnapshot>;
  linked?: boolean;
}) {
  const t = await getTranslations();
  const { plan, wallets } = demo;
  const total = wallets.reduce((sum, wallet) => sum.plus(wallet.balance), new Decimal(0));
  return (
    <dl className="demo-balance">
      <div>
        <dt>
          <Icon name="wallet" size={19} />
          {t("Baki dompet")}
          {linked && <Icon name="outward" size={20} />}
        </dt>
        <dd>{formatMyr(total.toFixed(2))}</dd>
      </div>
      <div>
        <dt>{t("Baki bajet fleksibel")}</dt>
        <dd>{formatMyr(plan.flexibleLeft)}</dd>
      </div>
      <div>
        <dt>{t("Cadangan belanja sehari")}</dt>
        <dd>{formatMyr(plan.daily)}</dd>
      </div>
      <div>
        <dt>{t("Baki belum diperuntukkan")}</dt>
        <dd>{formatMyr(plan.safe)}</dd>
      </div>
    </dl>
  );
}
