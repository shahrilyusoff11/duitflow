import Link from "next/link";
import { PrivateAmount } from "@/components/finance/privacy";
import { Icon } from "@/components/icon";
import type { getDashboard } from "@/lib/finance/dal";
import { monthRange, shiftMonth } from "@/lib/finance/dates";
import { categoryHref } from "@/lib/finance/ledger-links";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { getTranslations } from "@/lib/i18n/server";

type Data = Pick<Awaited<ReturnType<typeof getDashboard>>, "comparison" | "change" | "breakdown" | "expense">;

export async function SpendingInsights({ dashboard, period }: { dashboard: Data; period: string }) {
  const { comparison, change, breakdown, expense } = dashboard;
  if (!breakdown.length) return null;
  const t = await getTranslations();
  const top = breakdown[0]; // categoryExpenses orders the aggregated spend highest first.
  const share = new Decimal(top.amount).mul(100).div(expense).toFixed(1).replace(/\.0$/, "");
  const moved = breakdown.find(row => row.categoryId === change?.categoryId);
  const difference = new Decimal(comparison?.difference ?? 0);
  return <div className="spending-notes">
    {comparison && <div className="spending-comparison">
      <h3>{t("Perbandingan belanja")}</h3>
      <dl>
        <div><dt>{t.month.format(monthRange(shiftMonth(period, -1)).start)}</dt>
          <dd><PrivateAmount>{formatMyr(comparison.previous)}</PrivateAmount></dd></div>
        <div><dt>{t.month.format(monthRange(period).start)}</dt>
          <dd><PrivateAmount>{formatMyr(comparison.current)}</PrivateAmount></dd></div>
      </dl>
      <p><PrivateAmount>
        {difference.isZero() ? t("Jumlah belanja sama.") :
          t(difference.gt(0) ? "Belanja naik {0}" : "Belanja turun {0}", formatMyr(difference.abs().toFixed(2)))}
        {comparison.percent !== "0.0" && " (" + comparison.percent.replace(/\.0$/, "") + "%)"}
      </PrivateAmount></p>
      <small>{comparison.days ? t("Perbandingan hingga hari ke-{0} bagi kedua-dua bulan.", comparison.days) :
        t("Perbandingan dua bulan penuh.")}</small>
      {change && moved && <p><PrivateAmount>
        {t(change.increased ? "Belanja {0} naik {1}% berbanding bulan lalu." : "Belanja {0} turun {1}% berbanding bulan lalu.",
          t.category(moved.name, moved.categoryId), change.percent.replace(/\.0$/, ""))}
      </PrivateAmount></p>}
    </div>}
    <div className="spending-insight">
      <Icon name="sparkle" />
      <p><Link href={categoryHref(period, top.categoryId)} prefetch={false}>
        {t.category(top.name, top.categoryId)}<Icon name="outward" size={14} />
      </Link> <PrivateAmount>{t("merangkumi {0}% daripada belanja {1}.", share, t.month.format(monthRange(period).start))}</PrivateAmount></p>
    </div>
  </div>;
}
