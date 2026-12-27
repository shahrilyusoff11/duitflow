import Link from "next/link";
import { Icon } from "@/components/icon";
import { getTranslations } from "@/lib/i18n/server";
import { displayDate } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";
import type { getDashboard } from "@/lib/finance/dal";
import { PrivateAmount } from "./privacy";
import { planningHref } from "./planning-links";
import "./planning-overview.css";

type Overview = NonNullable<Awaited<ReturnType<typeof getDashboard>>["planning"]>;

function Money({ value }: { value: string }) {
  return <PrivateAmount>{formatMyr(value)}</PrivateAmount>;
}

export async function DailyAllowance({ salary, demo = false }: {
  salary: NonNullable<Overview["salary"]>; demo?: boolean;
}) {
  const t = await getTranslations();
  const content = <>
    <span className="allowance-icon"><Icon name="briefcase" size={22} /></span>
    <span className="allowance-copy">
      <b>{t("Anggaran belanja bebas sehari")}</b>
      <small>{t("Gaji dalam {0} hari", salary.days)} · <time dateTime={salary.end}>{displayDate(salary.end, t.locale)}</time></small>
    </span>
    <strong><Money value={salary.daily} /></strong>
    {!demo && <Icon name="arrow" />}
  </>;
  return demo ? <div className="daily-allowance">{content}</div>
    : <Link className="daily-allowance" href={planningHref("salary")}>{content}</Link>;
}

export async function PaydayLink({ plan }: { plan: Overview["paydayBalance"] }) {
  const t = await getTranslations();
  const short = plan?.remaining.startsWith("-");
  return <Link className="daily-allowance payday-link" href={planningHref("salary") + "&basis=balance"}>
    <span className="allowance-icon"><Icon name="wallet" size={22} /></span>
    {plan ? <>
      <span className="allowance-copy">
        <b className={short ? "payday-short" : undefined}>
          {short ? t("Kekurangan") : t("Baki hingga gaji")} · <Money value={short ? plan.remaining.slice(1) : plan.remaining} />
        </b>
        <small>{t("Gaji dalam {0} hari", plan.days)} · <time dateTime={plan.end}>{displayDate(plan.end, t.locale)}</time></small>
      </span>
      <strong><Money value={plan.daily} /><small>{t("sehari")}</small></strong>
    </> : <span className="allowance-copy">
      <b>{t("Mula dengan baki hari ini")}</b>
      <small>{t("Kira belanja harian hingga gaji seterusnya.")}</small>
    </span>}
    <Icon name="arrow" />
  </Link>;
}

export async function PlanningOverview({ data: { goals, debts }, demo = false }: {
  data: Pick<Overview, "goals" | "debts">; demo?: boolean;
}) {
  if (!goals.length && !debts) return null;
  const t = await getTranslations();
  const Heading = demo ? "h3" : "h2";
  function title(text: string, tab: "goals" | "debts") {
    return <Heading><Icon name={tab === "goals" ? "sparkle" : "net"} size={20} />
      {demo ? text : <Link href={planningHref(tab)}>{text}<Icon name="outward" size={17} /></Link>}
    </Heading>;
  }
  return <div className="planning-overview">
    {goals.length > 0 && <section className="overview-goals">
      {title(t("Tabung simpanan"), "goals")}
      {goals.map(goal => <div className="overview-goal" key={goal.telegram + ":" + goal.name}>
        <div><b>{goal.name}{goal.telegram && <small> · Telegram</small>}</b><strong>{goal.percent}%</strong></div>
        <div className="budget-status" data-status="OK">
          <progress max="100" value={goal.percent} aria-label={goal.name} />
        </div>
        <small><Money value={goal.saved} /> / <Money value={goal.target} /></small>
      </div>)}
    </section>}
    {debts && <section className="overview-debts">
      {title(t("Hutang & piutang"), "debts")}
      <dl>
        <div><dt>{t("Saya berhutang")}</dt><dd><Money value={debts.outgoing} /></dd></div>
        <div><dt>{t("Akan diterima")}</dt><dd><Money value={debts.incoming} /></dd></div>
      </dl>
    </section>}
  </div>;
}
