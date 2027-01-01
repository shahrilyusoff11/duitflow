import { PrivateAmount } from "@/components/finance/privacy";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { Icon } from "@/components/icon";
import { displayDate } from "@/lib/finance/dates";
import { Decimal, formatMyr } from "@/lib/finance/money";
import type { IntegratedReport } from "@/lib/finance/monthly-read";
import { planningHref } from "@/components/finance/planning-links";
import Link from "next/link";
import { getTranslations } from "@/lib/i18n/server";

function Money({ value }: { value: string }) {
  return <PrivateAmount>{formatMyr(value)}</PrivateAmount>;
}

function Calculation({ rows, label, total }: { rows: [string, string, ("+" | "−")?][]; label: string; total: string }) {
  return (
    <dl>
      {rows.map(([name, value, sign]) =>
        sign && value === "0.00" ? null : (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <PrivateAmount>
                {sign} {formatMyr(value)}
              </PrivateAmount>
            </dd>
          </div>
        ),
      )}
      <div>
        <dt>{label}</dt>
        <dd>
          <Money value={total} />
        </dd>
      </div>
    </dl>
  );
}

type SpendingWallets = {
  balance: string;
  rows: { id: string; name: string; balance: string }[];
};

export async function WalletBalance({ wallet }: { wallet: SpendingWallets }) {
  const t = await getTranslations();
  return (
    <section className="overview-wallets" aria-label={t("Dompet")}>
      <details>
        <summary className="balance-main">
          <span className="balance-label">
            <Icon name="wallet" size={19} />
            {t("Baki dompet")}
            <Icon name="chevron" size={15} />
          </span>
          <strong data-long={wallet.balance.length > 8}>
            <Money value={wallet.balance} />
          </strong>
        </summary>
        <div className="wallet-accounts">
          {wallet.rows.map((row) => (
            <Link key={row.id} href={"/transactions?walletId=" + encodeURIComponent(row.id)} prefetch={false}>
              <span>{row.name}</span>
              <b>
                <Money value={row.balance} />
              </b>
              <Icon name="outward" size={15} />
            </Link>
          ))}
          <small>{t("Hanya dompet belanja dikira. Dompet simpanan dikecualikan.")}</small>
        </div>
      </details>
      <Link className="balance-wallet-link" href="/wallets" aria-label={t("Urus dompet")} title={t("Urus dompet")}>
        <WalletMascot mood="planning" />
        <Icon name="outward" size={18} />
      </Link>
    </section>
  );
}

type Payday = { daily: string; days: number; end: string; remaining: string };

export async function DashboardBalance({
  plan,
  wallet,
  payday,
}: {
  wallet?: SpendingWallets;
  plan: IntegratedReport;
  payday?: Payday | null;
}) {
  const t = await getTranslations();
  const closed = plan.closeAmount !== null;
  const activePayday = wallet && payday;
  const shortfall = activePayday?.remaining.startsWith("-");
  const daily = closed || !plan.days || (payday && !wallet) ? null : (activePayday?.daily ?? plan.daily);
  const flexible = plan.flexible !== "0.00";
  const primaryLabel = closed
    ? t("Baki akhir bulan")
    : flexible
      ? t("Baki bajet fleksibel")
      : t("Baki belum diperuntukkan");
  const primary = plan.closeAmount ?? (flexible ? plan.flexibleLeft : plan.safe);
  const cashLimited = new Decimal(plan.liquid).lt(plan.projected);
  // A saving earmarked at the previous close increases the target, without
  // using this month's salary or cash a second time.
  const fromSalary = new Decimal(plan.allocated).minus(plan.reserve).toFixed(2);
  const toSave = new Decimal(plan.savingsLeft).minus(plan.reserve).toFixed(2);
  const carried = new Decimal(plan.carry).minus(plan.paydaySurplus).toFixed(2);
  return (
    <section className="safe-panel" aria-label={wallet ? t("Baki dompet") : primaryLabel}>
      <div className="balance-head" data-wallet={!!wallet}>
        {wallet ? (
          <WalletBalance wallet={wallet} />
        ) : (
          <div className="balance-main">
            <div>
              <h2>{primaryLabel}</h2>
              <strong>
                <Money value={primary} />
              </strong>
            </div>
            <WalletMascot mood="planning" />
          </div>
        )}
        {!closed && (
          <div className="balance-estimates">
            <dl>
              {wallet && (
                <div>
                  <dt>{t("Baki bajet fleksibel")}</dt>
                  <dd>
                    <Money value={plan.flexibleLeft} />
                  </dd>
                </div>
              )}
              {daily && (
                <div>
                  <dt>{t("Cadangan belanja sehari")}</dt>
                  <dd>
                    <Money value={daily} />
                  </dd>
                  <dd>
                    <small>
                      {activePayday ? (
                        shortfall ? (
                          <>
                            {t("Kekurangan")} · <Money value={activePayday.remaining.slice(1)} />
                          </>
                        ) : (
                          t("Gaji dalam {0} hari", activePayday.days)
                        )
                      ) : (
                        t("{0} hari berbaki", plan.days)
                      )}
                    </small>
                  </dd>
                </div>
              )}
              {(wallet || flexible) && (
                <div>
                  <dt>{t("Baki belum diperuntukkan")}</dt>
                  <dd>
                    <Money value={plan.safe} />
                  </dd>
                </div>
              )}
            </dl>
            {plan.income === "0.00" && plan.salary !== "0.00" && !activePayday && (
              <p>{t("Pendapatan belum diterima")}</p>
            )}
          </div>
        )}
      </div>
      <details className="balance-explanation">
        <summary>
          <Icon name="chevron" size={16} />
          {closed ? t("Bagaimana bulan ini ditutup?") : t("Pecahan baki")}
        </summary>
        {closed ? (
          <>
            <p>
              {t(
                "Baki ini direkod semasa bulan ditutup. Baki fleksibel yang belum digunakan dilepaskan pada waktu itu.",
              )}
            </p>
            {plan.surplusSaved !== "0.00" && (
              <p>
                {t("Simpanan daripada lebihan")}{" "}
                <b>
                  <Money value={plan.surplusSaved} />
                </b>
              </p>
            )}
            {plan.closeAmount !== plan.closable && <p>{t("Rekod berubah. Semak semula baki penutup.")}</p>}
          </>
        ) : (
          <>
            {daily &&
              (activePayday ? (
                <>
                  <p>
                    <Link href={planningHref("salary") + "&basis=balance"} className="inline-link">
                      {t("Baki hingga gaji")} <Icon name="outward" size={16} />
                    </Link>{" "}
                    · {t("Gaji pada {0}", displayDate(activePayday.end, t.locale))}
                  </p>
                  <p className="daily-calculation">
                    {shortfall ? (
                      <>
                        {t("Kekurangan")} · <Money value={activePayday.remaining.slice(1)} />
                      </>
                    ) : (
                      <>
                        <Money value={activePayday.remaining} /> ÷ {t("{0} hari berbaki", activePayday.days)} ={" "}
                        <Money value={daily} /> {t("sehari")}
                      </>
                    )}
                  </p>
                </>
              ) : (
                <>
                  <p>
                    {flexible
                      ? t(
                          "Cadangan harian menggunakan baki bajet fleksibel, terhad kepada wang yang ada selepas bil dan simpanan.",
                        )
                      : t(
                          "Tanpa bajet fleksibel, cadangan harian menggunakan baki belum diperuntukkan selepas mengambil kira bil yang belum dipautkan.",
                        )}
                  </p>
                  <p className="daily-calculation">
                    <Money value={plan.everyday} /> ÷ {t("{0} hari berbaki", plan.days)} = <Money value={daily} />{" "}
                    {plan.cycle ? t("sehari hingga akhir kitaran") : t("sehari hingga akhir bulan")}
                  </p>
                </>
              ))}
            {plan.unlinked !== "0.00" && (
              <p>
                {t("Bil belum dipautkan")} · <Money value={plan.unlinked} />{" "}
                <Link className="inline-link" href={"/budgets?month=" + plan.month}>
                  {t("Semak bajet")}
                </Link>
              </p>
            )}
            <div className="balance-math">
              <Calculation
                label={t("Baki bebas dijangka")}
                total={plan.projected}
                rows={[
                  [t("Gaji dirancang"), plan.salary],
                  [t("Baki dibawa"), carried, "+"],
                  [t("Lebihan sebelum gaji"), plan.paydaySurplus, "+"],
                  [t("Peruntukan bulan ini"), fromSalary, "−"],
                  [t("Penjimatan bil"), plan.released, "+"],
                  [t("Lebihan belanja"), plan.over, "−"],
                  [t("Luar bajet"), plan.outside, "−"],
                  [t("Bil melebihi peruntukan"), plan.upcomingExcess, "−"],
                  [t("Simpanan daripada lebihan"), plan.surplusSaved, "−"],
                ]}
              />
              <Calculation
                label={t("Baki selepas komitmen")}
                total={plan.liquid}
                rows={[
                  [t("Pendapatan direkod"), plan.income],
                  [t("Baki dibawa"), carried, "+"],
                  [t("Lebihan sebelum gaji"), plan.paydaySurplus, "+"],
                  [t("Pendapatan yang sudah dikira dalam lebihan"), plan.paydayIncome, "−"],
                  [t("Perbelanjaan"), plan.ledger, "−"],
                  [t("Bayaran hutang"), plan.repayments, "−"],
                  [t("Caruman tabung"), plan.deposits, "−"],
                  [t("Komitmen belum dibayar"), plan.unpaid, "−"],
                  [t("Baki fleksibel"), plan.flexibleLeft, "−"],
                  [t("Peruntukan bil ditahan"), plan.held, "−"],
                  [t("Ditanda sahaja"), plan.marked, "−"],
                  [t("Simpanan belum dibuat"), toSave, "−"],
                ]}
              />
            </div>
            {cashLimited && plan.income === "0.00" && new Decimal(plan.salary).gt(0) && (
              <p>{t("Gaji sudah dirancang tetapi pendapatan bulan ini belum direkod.")}</p>
            )}
            <p>
              {t(
                "Baki belum diperuntukkan ialah jumlah yang lebih rendah antara dua baki di atas. Nilai negatif dipaparkan sebagai sifar.",
              )}
            </p>
            {daily && !activePayday && (
              <p>{t("Anggaran harian untuk {0} hari termasuk hari ini, dibundarkan ke bawah.", plan.days)}</p>
            )}
          </>
        )}
      </details>
    </section>
  );
}
