import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Icon } from "@/components/icon";
import { getTranslations } from "@/lib/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { adminAccounts, adminEvents, adminOverview, pageNumber } from "@/lib/admin/dal";
import { dialogueLimits, interpretationLimits } from "@/lib/config/ai";
import { Announcement, CheckWebhook, Control } from "./controls";
import "./admin.css";

type Translate = Awaited<ReturnType<typeof getTranslations>>;
function modeLabels(t: Translate) {
  return { OFF: "OFF", SUPER_ADMIN_ONLY: t("Super Admin sahaja"), ALL_USERS: t("Semua pengguna") };
}
const tabs = { overview: "Ringkasan", users: "Pengguna", audit: "Log audit" } as const;
const href = (tab: keyof typeof tabs, page = 1) => tab === "overview" ? "/admin" : `/admin?tab=${tab}&page=${page}`;
function dateTime(t: Translate, date: Date) {
  return new Intl.DateTimeFormat(t.locale, { timeZone: "Asia/Kuala_Lumpur", dateStyle: "medium", timeStyle: "short" }).format(date);
}

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t("Pentadbir sistem") + " — DuitFlow", robots: { index: false }, referrer: "no-referrer" as const };
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const user = await requirePageUser();
  if (!user.admin) notFound();
  const t = await getTranslations();
  const params = await searchParams;
  const tab = z.enum(["overview", "users", "audit"]).catch("overview").parse(params.tab);
  const page = pageNumber.parse(params.page);
  const props = { t, userId: user.id, page };
  return <div className="admin">
    <header className="workspace-heading">
      <div>
        <span className="admin-role"><Icon name="lock" size={15} />Super Admin</span>
        <h1 className="account-title">{t("Pentadbir sistem")}</h1>
      </div>
      <Link href="/dashboard" className="quiet-button"><Icon name="overview" />Dashboard</Link>
    </header>
    <nav className="admin-tabs" aria-label={t("Pentadbir sistem")}>
      {(["overview", "users", "audit"] as const).map(key =>
        <Link key={key} href={href(key)} prefetch={false} aria-current={tab === key ? "page" : undefined}>{t(tabs[key])}</Link>)}
    </nav>
    {tab === "users" ? <Accounts {...props} /> : tab === "audit" ? <Audit {...props} /> : <Overview {...props} />}
  </div>;
}

type Props = { t: Translate; userId: string; page: number };

async function Overview({ t, userId }: Props) {
  const data = await adminOverview(userId);
  const { settings: s, aiConfigured, telegramConfigured } = data;
  const bot = s.telegramEnabled && !s.maintenance && telegramConfigured;
  const metered = bot && aiConfigured && s.aiMode !== "OFF";
  const modes = modeLabels(t);
  const audience = {
    OFF: t("AI dimatikan untuk semua, termasuk anda. Arahan tempatan masih boleh digunakan apabila bot aktif."),
    SUPER_ADMIN_ONLY: t("Hanya akaun Telegram yang dipautkan kepada anda boleh menggunakan AI dengan persetujuan anda. Pengguna lain masih boleh menggunakan arahan tempatan."),
    ALL_USERS: t("Semua pengguna yang memautkan Telegram dan memberi persetujuan boleh menggunakan AI."),
  };
  const costNotice = t("Apabila bot dan DeepSeek tersedia, penggunaan oleh pengguna yang bersetuju boleh dikenakan caj.");
  const controls = [
    ["TELEGRAM", t("Bot Telegram"), s.telegramEnabled,
      t("Mengawal mesej, pautan baharu dan peringatan."),
      t("Mesej semasa jeda akan diabaikan. Sambungan sedia ada dikekalkan.") + (!s.telegramEnabled && s.aiMode !== "OFF" ? " " + costNotice : "")],
    ["SIGNUP", t("Pendaftaran baharu"), s.signupEnabled,
      t("Akaun sedia ada masih boleh log masuk."),
      t("Perubahan ini hanya mempengaruhi pendaftaran kali pertama melalui GitHub.")],
    ["MAINTENANCE", t("Mod penyelenggaraan"), s.maintenance,
      t("Hadkan akses web kepada anda dan jeda bot."),
      t("Semasa penyelenggaraan, hanya anda boleh menggunakan ruang peribadi. Bot dan pendaftaran dijeda.") + (s.maintenance && s.aiMode !== "OFF" ? " " + costNotice : "")],
  ] as const;
  return <>
    <div className="admin-time">
      <span>{dateTime(t, data.now)} MYT</span>
      <a href="/admin"><Icon name="undo" size={16} />{t("Muat semula")}</a>
    </div>
    <dl className="admin-metrics">
      {([
        ["overview", t("Jumlah pengguna"), data.users],
        ["health", t("Dengan sesi aktif"), data.active],
        ["plus", t("Daftar hari ini"), data.joined],
        ["chat", t("Telegram dipautkan"), data.linked],
      ] as const).map(([icon, label, value]) => <div key={label}>
        <dt><Icon name={icon} />{label}</dt><dd>{value.toLocaleString(t.locale)}</dd>
      </div>)}
    </dl>
    <div className="admin-grid">
      <div>
        <section className="account-card admin-ai">
          <h2 id="ai-heading"><Icon name="sparkle" size={23} />{t("AI Telegram")}</h2>
          <p>{metered ? t("DeepSeek Flash boleh menerima permintaan berbayar.") : t("Tiada permintaan baharu ke DeepSeek.")}</p>
          <div className="admin-modes" role="group" aria-labelledby="ai-heading" key={s.aiMode}>
            {(["OFF", "SUPER_ADMIN_ONLY", "ALL_USERS"] as const).map(mode =>
              <Control key={mode} label={modes[mode]} selected={s.aiMode === mode}
                change={{ operation: "AI", mode, version: s.version }}
                detail={mode === "OFF" ? t("Semua mod AI akan dijeda. Permintaan yang sudah bermula mungkin masih dikenakan caj.")
                  : audience[mode] + " " + costNotice} />)}
          </div>
          <p role="status">{audience[s.aiMode]}</p>
          {s.aiMode !== "OFF" && <Link className="text-link" href="/settings#tafsiran">{t("Semak persetujuan AI saya")}</Link>}
          <dl className="admin-usage">
            <div><dt>{t("Permintaan hari ini")}</dt><dd>{data.aiToday}</dd></div>
            <div><dt>{t("Kegagalan · 24 jam")}</dt><dd>{data.failures}</dd></div>
          </dl>
          <h3>{t("Kuota projek · 24 jam terakhir")}</h3>
          {([[t("Tafsiran dan perbualan"), data.parse, interpretationLimits.projectDay], [t("Sembang bebas"), data.dialogue, dialogueLimits.projectDay]] as const)
            .map(([label, value, limit]) => <div key={label} className="admin-quota">
              <label>{label}<span>{value} / {limit}</span><progress max={limit} value={value} /></label>
            </div>)}
          <p>{t("Kiraan berdasarkan tempahan kuota. Caj sebenar bergantung pada penggunaan token.")}</p>
        </section>
        <section className="account-card">
          <h2><Icon name="settings" size={22} />{t("Kawalan sistem")}</h2>
          {controls.map(([operation, label, enabled, description, detail]) =>
            <div className="admin-row" key={operation}>
              <div><h3>{label}</h3><p>{description}</p></div>
              <Control label={label} detail={detail} change={{ operation, enabled: !enabled, version: s.version }} />
            </div>)}
        </section>
      </div>
      <div>
        <section className="account-card">
          <h2><Icon name="health" size={22} />{t("Status sistem")}</h2>
          <dl className="admin-health">
            {([
              [t("Aplikasi web"), !s.maintenance, s.maintenance ? t("Penyelenggaraan") : t("Dalam talian")],
              [t("Pangkalan data"), true, t("Disambungkan")],
              [t("Bot Telegram"), bot, !telegramConfigured ? t("Belum dikonfigurasi") : bot ? t("Aktif") : t("Dijeda")],
              ["DeepSeek Flash", metered, !aiConfigured ? t("Belum dikonfigurasi") : metered ? t("Dikonfigurasi") : t("Dijeda")],
            ] as const).map(([name, ok, status]) => <div key={name}>
              <dt>{name}</dt><dd data-ok={ok}>{status}</dd>
            </div>)}
          </dl>
          <h3>{t("Webhook Telegram")}</h3>
          <dl className="admin-health">
            <div><dt>{t("Kemas kini · 24 jam")}</dt><dd>{data.updates}</dd></div>
            <div><dt>{t("Masih gagal · 24 jam")}</dt><dd>{data.failed}</dd></div>
            <div><dt>{t("Kemas kini terakhir")}</dt><dd>{data.lastUpdate ? dateTime(t, data.lastUpdate) : t("Tiada rekod")}</dd></div>
          </dl>
          {telegramConfigured && <CheckWebhook />}
          <p>{t("Status penyedia berdasarkan konfigurasi. Paparan ini tidak memanggil AI.")}</p>
        </section>
        <Announcement key={s.announcement} current={s.announcement} version={s.version} />
      </div>
    </div>
  </>;
}

function Pagination({ t, page, more, tab }: { t: Translate; page: number; more: boolean; tab: "users" | "audit" }) {
  return <div className="admin-buttons">
    {page > 1 && <Link className="admin-button" href={href(tab, page - 1)}>{t("Sebelumnya")}</Link>}
    <span>{t("Halaman {0}", page)}</span>
    {more && <Link className="admin-button" href={href(tab, page + 1)}>{t("Seterusnya")}</Link>}
  </div>;
}

async function Accounts({ t, userId, page }: Props) {
  const { rows, more } = await adminAccounts(userId, page);
  return <section className="account-card admin-list">
    <h2>{t("Pengurusan pengguna")}</h2>
    <p>{t("Penggantungan menyekat akses web dan Telegram serta membatalkan sesi dan cadangan tertunda. Rekod kewangan kekal peribadi.")}</p>
    {rows.map(row => <div key={row.id} className="admin-row">
      <div><h3>{row.name} {row.self && <span className="admin-role">Super Admin</span>}</h3>
        <span>{row.email}</span>
        <p>{dateTime(t, row.createdAt)} · {row.suspended ? t("Digantung") : t("Sesi aktif {0}", row.sessions)}</p>
      </div>
      {!row.self && <div className="admin-buttons">
        {!!row.sessions && !row.suspended && <Control label={t("Tamatkan sesi")}
          detail={t("Semua sesi web untuk {0} akan ditamatkan. Pengguna boleh log masuk semula.", row.email)}
          change={{ operation: "REVOKE", target: row.id, version: row.version }} />}
        <Control label={row.suspended ? t("Aktifkan semula") : t("Gantung akaun")}
          detail={row.suspended ? t("Pulihkan akses web dan Telegram untuk {0}.", row.email) : t("Sekat akses web dan Telegram untuk {0} sehingga anda mengaktifkannya semula.", row.email)}
          change={{ operation: row.suspended ? "RESTORE" : "SUSPEND", target: row.id, version: row.version }} />
      </div>}
    </div>)}
    {!rows.length && <p>{t("Tiada rekod")}</p>}
    <Pagination {...{ t, page, more }} tab="users" />
  </section>;
}

async function Audit({ t, userId, page }: Props) {
  const { rows, more } = await adminEvents(userId, page);
  const modes = modeLabels(t);
  const labels = {
    AI: t("AI Telegram"), TELEGRAM: t("Bot Telegram"), MAINTENANCE: t("Mod penyelenggaraan"),
    SIGNUP: t("Pendaftaran baharu"), ANNOUNCEMENT: t("Pengumuman"), SUSPEND: t("Akaun digantung"),
    RESTORE: t("Akaun diaktifkan semula"), REVOKE: t("Sesi ditamatkan"), AUTH_FAILED: t("Ralat pengesahan"),
    AI_TIMEOUT: t("AI melebihi had masa"), AI_UNAVAILABLE: t("AI tidak tersedia"), AI_INVALID: t("Respons AI tidak sah"),
    WEBHOOK_FAILED: t("Pemprosesan webhook gagal"), DELIVERY_FAILED: t("Penghantaran Telegram gagal"),
  };
  return <section className="account-card admin-list">
    <h2>{t("Log audit")}</h2>
    <p>{t("Tindakan pentadbir dan ralat perkhidmatan dalam waktu Malaysia.")}</p>
    {rows.map(row => <div className="admin-row" key={row.id}>
      <div>
        <h3>{labels[row.kind]}{row.aiMode ? " · " + modes[row.aiMode]
          : row.enabled !== null && " · " + (row.enabled ? t("Dihidupkan") : t("Dimatikan"))}</h3>
        <p>{row.byAdmin ? "Super Admin" : t("Sistem")}{row.target && " · " + row.target}</p>
      </div>
      <time dateTime={row.createdAt.toISOString()}>{dateTime(t, row.createdAt)}</time>
    </div>)}
    {!rows.length && <p>{t("Tiada rekod")}</p>}
    <Pagination {...{ t, page, more }} tab="audit" />
  </section>;
}
