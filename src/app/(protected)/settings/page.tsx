import { getTranslations } from "@/lib/i18n/server";
import { DashboardControls, DataControls } from "./data-controls";
import { accountReview } from "@/lib/finance/account-data";
import { WalletSwitch } from "../wallets/controls";
import { Icon } from "@/components/icon";
import { InstallApp } from "@/components/install-app";
import { requirePageUser } from "@/lib/auth/session";
import { isTelegramConfigured } from "@/lib/config/telegram";
import { getTelegramSettings } from "@/lib/telegram/dal";
import { TelegramSettingsForm } from "@/components/telegram/settings-form";
import { AiSettingsForm } from "@/components/telegram/ai-settings-form";
import { getAiSettings } from "@/lib/ai/dal";
import { getAiConfig } from "@/lib/config/ai";

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t("Tetapan — DuitFlow"), referrer: "no-referrer" as const };
}

export default async function SettingsPage() {
  const t = await getTranslations();
  const user = await requirePageUser();
  const [connection, ai, review] = await Promise.all([getTelegramSettings(user.id), getAiSettings(user.id), accountReview(user.id)]);
  const botEnabled = user.telegramEnabled && !user.maintenance;
  const aiAvailable = botEnabled && user.aiEnabled && getAiConfig(process.env) !== null;
  const configured = botEnabled && isTelegramConfigured(process.env);
  const linked = connection.telegramUserId !== null;
  return <>
    <header className="workspace-heading"><h1 className="account-title">{t("Tetapan")}</h1></header>
    <div className="settings-layout">
      <div className="settings-index">
        <section className="account-card" aria-labelledby="profile-heading">
          <h2 id="profile-heading">{t("Maklumat akaun")}</h2>
          <dl className="settings-profile">
            <div><dt>{t("Nama")}</dt><dd>{user.name}</dd></div>
            <div><dt>{t("E-mel")}</dt><dd>{user.email}</dd></div>
          </dl>
        </section>
        <nav aria-label={t("Bahagian tetapan")}>
          <a href="#dashboard"><Icon name="settings" />{t("Dashboard")}</a>
          <a href="#multi-wallet"><Icon name="wallet" />Multi-Wallet</a>
          <a href="#telegram"><Icon name="chat" />{t("Sambungan Telegram")}</a>
          <a href="#tafsiran"><Icon name="lock" />{t("Tafsiran mesej")}</a>
          <a href="#perbualan"><Icon name="book" />{t("Mod perbualan")}</a>
          <a href="#sembang"><Icon name="chat" />{t("Sembang bebas")}</a>
          <a href="#data"><Icon name="lock" />{t("Data dan akaun")}</a>
        </nav>
        <InstallApp compact />
      </div>
      <DashboardControls alerts={review.alerts} display={review.display} />
      <WalletSwitch />
      <section id="telegram" className="account-card" aria-label={t("Sambungan Telegram")}>
        <header className="settings-heading">
          <h2><Icon name="chat" size={22} />Telegram</h2>
          <strong data-enabled={linked}>{linked ? t("Disambungkan") : t("Belum disambungkan")}</strong>
        </header>
        {linked && connection.linkedAt && <p>{t("Dipautkan pada")} {new Intl.DateTimeFormat(t.locale, { timeZone: "Asia/Kuala_Lumpur", dateStyle: "medium", timeStyle: "short" }).format(new Date(connection.linkedAt))}.</p>}
        {!botEnabled ? <p>{t("Pentadbir menjeda bot Telegram. Anda masih boleh memutuskan sambungan.")}</p>
          : !configured && <p>{t("Telegram belum dikonfigurasi oleh pemilik aplikasi. Fungsi kewangan web kekal tersedia.")}</p>}
        {!linked && <p>{t("Jana pautan dan buka bot dalam chat peribadi. Tekan")} <strong>{t("Mula")}</strong>{t(", kemudian masukkan kod daripada bot di sini.")}</p>}
        <p><strong>{t("Tetapan bahasa bot")}</strong></p>
        <p>{t("Dalam chat peribadi, taip")} <code>/language en</code> {t("untuk English atau")} <code>/bahasa ms</code> {t("untuk Bahasa Melayu. Sahkan perubahan dalam chat.")}</p>
        <TelegramSettingsForm linked={linked} configured={configured} />
        <details className="settings-guide">
          <summary>{t("Cara menggunakan Telegram")}</summary>
          <p>{t("Hantar")} <code>{t("Makan RM12")}</code> {t("atau")} <code>{t("Gaji RM2500")}</code>{t(". Bot meminta butiran yang kurang dan memaparkan cadangan sebelum menyimpan.")}</p>
          <p>{t("Untuk betulkan draf sebelum disahkan, tekan")} <strong>Edit</strong> {t("atau balas")} <code>{t("Eh silap, RM25 sebenarnya")}</code>{t(". Untuk beberapa item, taip")} <code>Edit 2 RM25</code>{t(". Semak amaran transaksi berganda sebelum tekan")} <strong>{t("Sahkan juga")}</strong>.</p>
          <p>{t("Taip")} <code>{t("/memori")}</code> {t("untuk lihat pilihan perancangan. Cuba")} <code>{t("Gaji aku masuk setiap 25 hari bulan")}</code> {t("dan")} <code>{t("/ramal")}</code> {t("untuk anggaran harian. Memori yang disahkan kekal pada sambungan ini sehingga anda padam atau putuskan sambungan. Taip")} <code>{t("Padam semua memori")}</code> {t("untuk memadam pilihan perancangan.")}</p>
          <p>{t("Taip")} <code>{t("/tabung")}</code> {t("untuk semak sehingga lapan sasaran. Cuba")} <code>{t("Aku nak beli PS5")}</code>{t(", kemudian balas dengan harga. Bot boleh cadangkan tabung berasingan tanpa memindahkan wang.")}</p>
          <p>{t("Taip")} <code>{t("/carta")}</code> {t("untuk graf bulanan. Dengan")} <code>{t("/amaran on")}</code>{t(", bot boleh memaklumkan kenaikan belanja sekurang-kurangnya 50% dan RM50 berbanding tempoh sama bulan lalu, maksimum sekali sebulan. Taip")} <code>{t("/amaran off")}</code> {t("untuk berhenti.")}</p>
          <p>{t("Cuba")} <code>{t("Macam mana kewangan saya?")}</code> {t("untuk semak bulan ini dan bil terdekat. Taip")} <code>{t("Cari transaksi Grab minggu lepas")}</code>{t(", kemudian tanya")} <code>{t("Yang paling mahal?")}</code></p>
          <p>{t("Gunakan nombor dalam senarai terkini. Contohnya")} <code>{t("Ubah tarikh transaksi 1 ke semalam")}</code> {t("atau")} <code>{t("Padam transaksi 1")}</code>{t(". Taip")} <code>{t("/kategori")}</code> {t("untuk semak kategori dan")} <code>/help</code> {t("untuk contoh pengurusan bajet dan bil.")}</p>
          <p>{t("Rujukan nombor rekod sah selama 10 minit. Topik terakhir diingati selama 10 minit atau sehingga 24 jam dalam mod perbualan. Gunakan")} <code>/cancel</code> {t("untuk mengosongkan konteks.")}</p>
          <p>{t("Tekan")} <strong>{t("Sahkan")}</strong> {t("untuk menyimpan atau")} <strong>{t("Batal")}</strong> {t("untuk membuang cadangan. Gunakan")} <code>/cancel</code> {t("untuk membatalkan cadangan semasa.")}</p>
          <p><code>/balance</code> {t("menunjukkan pendapatan tolak perbelanjaan direkodkan bulan ini,")} <code>/budget</code> {t("menunjukkan bajet dan")} <code>/report</code> {t("menunjukkan ringkasan rekod.")}</p>
          <p>{t("Mesej dan balasan melalui Telegram. Gunakan chat peribadi sahaja dan jangan hantar maklumat bank atau rahsia. Peraturan tempatan sentiasa tersedia; penghuraian AI memerlukan persetujuan anda di bawah.")}</p>
        </details>
      </section>
      <section className="ai-settings" aria-label={t("Privasi dan penghuraian AI")}>
        <h2 className="settings-title">{t("Privasi dan AI")}</h2>
        <section className="account-card" id="tafsiran">
          <header className="settings-heading">
            <h3><Icon name="lock" />{t("Tafsiran mesej Telegram oleh DeepSeek")}</h3>
            <strong data-enabled={ai.deepseekChatEnabled}>{ai.deepseekChatEnabled ? t("Dihidupkan") : t("Dimatikan")}</strong>
          </header>
          {user.aiMode === "SUPER_ADMIN_ONLY" && botEnabled
            ? <p>{user.admin ? t("Mod Super Admin sahaja aktif. Semak pautan Telegram dan persetujuan anda di sini.")
              : t("AI Telegram dihadkan kepada Super Admin. Pilihan anda disimpan dan arahan tempatan kekal tersedia.")}</p>
            : (!user.aiEnabled || !botEnabled) && <p>{t("Pentadbir menjeda AI Telegram. Pilihan anda disimpan untuk digunakan apabila AI tersedia semula.")}</p>}
          {botEnabled && <p>AI {aiAvailable ? t("tersedia") : t("belum tersedia; peraturan tempatan digunakan")}.</p>}
          <p><strong>{t("Data yang dikongsi.")}</strong> {t("Jika peraturan tempatan kurang pasti dan anda bersetuju, DeepSeek Flash menerima susunan perkataan BM dan Inggeris yang dikenali dalam mesej semasa serta senarai kategori umum. Amaun, tarikh, nama kategori tersuai dan bahagian lain diganti dengan penanda. Mesej dengan corak rahsia atau maklumat bank diproses secara tempatan.")}</p>
          <p><strong>{t("Data yang kekal di DuitFlow.")}</strong> {t("DuitFlow memadankan penanda dan menyimpan identiti akaun, konteks chat, rekod kewangan serta hasil carian. Persetujuan ini dimatikan secara lalai, termasuk untuk pengguna yang pernah menghidupkan cadangan kategori DeepSeek.")}</p>
          <p>{t("DeepSeek menggunakan cache untuk permintaan API. Mesej dan balasan juga disimpan dalam chat awan Telegram. Elakkan maklumat sensitif, termasuk butiran bank.")}</p>
          <p>{t("AI memilih fungsi yang sepadan dengan mesej anda. DuitFlow mengira jawapan daripada rekod anda dan menunjukkan butiran cadangan sebelum anda tekan Sahkan. Jika AI gagal atau had dicapai, fungsi tempatan seperti Makan RM12, /bills, /balance, /budget dan /report masih tersedia.")}</p>
          <p>{t("Mematikan AI menghentikan penghantaran seterusnya. Permintaan yang sudah dihantar tidak boleh ditarik balik.")}</p>
          <p><a className="text-link" href="https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html" target="_blank" rel="noopener noreferrer">{t("Terma API DeepSeek")}</a> · <a className="text-link" href="https://api-docs.deepseek.com/guides/kv_cache/" target="_blank" rel="noopener noreferrer">{t("Cache API DeepSeek")}</a></p>
          <AiSettingsForm enabled={ai.deepseekChatEnabled} isDemo={ai.isDemo} />
        </section>
        <section className="account-card" id="perbualan">
          <header className="settings-heading">
            <h3><Icon name="book" />{t("Mod perbualan Telegram")}</h3>
            <strong data-enabled={ai.deepseekAssistantEnabled}>{ai.deepseekAssistantEnabled ? t("Dihidupkan") : t("Dimatikan")}</strong>
          </header>
          <p>{t("Cuba “Aku rasa boros bulan ni, kenapa?” atau “Susun bajet ikut tiga bulan lepas”. DuitFlow boleh gabungkan beberapa semakan dan ingat topik terakhir sehingga 24 jam. Taip")} <code>/cancel</code> {t("untuk melupakannya.")}</p>
          <p>{t("Jika dihidupkan, soalan terbuka boleh terus dihantar kepada DeepSeek selepas ditapis, bersama jenis topik terakhir dan petunjuk bulan ini seperti arah perubahan belanja, tanda baki bersih dan amaran bajet. Amaun sebenar dan butiran rekod kekal dalam DuitFlow. Cadangan AI boleh tersilap.")}</p>
          {ai.deepseekChatEnabled
            ? <AiSettingsForm key="assistant" mode="assistant" enabled={ai.deepseekAssistantEnabled} isDemo={ai.isDemo} />
            : <p>{t("Hidupkan tafsiran AI dahulu. Mod perbualan memerlukan persetujuan berasingan.")}</p>}
        </section>
        <section className="account-card" id="sembang">
          <header className="settings-heading">
            <h3><Icon name="chat" />{t("Sembang bebas")}</h3>
            <strong data-enabled={ai.deepseekFreeChatEnabled}>{ai.deepseekFreeChatEnabled ? t("Dihidupkan") : t("Dimatikan")}</strong>
          </header>
          <p>{t("AI membaca sembang biasa dan soalan kewangan dahulu. Cuba “Berapa belanja makan bulan lepas?” kemudian “Kenapa macam tu?”. DuitFlow mengira jawapan daripada rekod anda. AI boleh tersilap dan tiada carian web langsung.")}</p>
          <p><strong>{t("Pilihan ini turut menghidupkan mod perbualan.")}</strong> {t("DeepSeek boleh menerima teks sebenar mesej bebas, termasuk nama atau maklumat yang anda taip, serta sehingga empat pasang soalan dan jawapan umum terakhir. Anda boleh benarkan sehingga lapan pasang dengan mengesahkan")} <code>{t("/konteks 8")}</code> {t("di Telegram. Sahkan")} <code>{t("/konteks 4")}</code> {t("untuk kembali ke tetapan asal dan kosongkan sejarah sementara. Penapis cuba menyekat rahsia dan menyamarkan amaun.")} <strong>{t("Jangan masukkan maklumat peribadi.")}</strong></p>
          <p>{t("DuitFlow menyimpan ingatan sembang secara disulitkan sehingga 24 jam. Taip")} <code>/cancel</code> {t("atau matikan sembang bebas untuk memadam ingatan sembang sementara. Memori perancangan diurus berasingan melalui")} <code>{t("/memori")}</code>{t(". Jika ditetapkan, gaya bahasa turut dihantar kepada DeepSeek. Salinan Telegram dan cache DeepSeek berada di luar kawalan DuitFlow. Mematikan sembang bebas sahaja mengekalkan mod perbualan.")}</p>
          {ai.deepseekChatEnabled
            ? <AiSettingsForm key="free" mode="free" enabled={ai.deepseekFreeChatEnabled} isDemo={ai.isDemo} />
            : <p>{t("Hidupkan tafsiran AI dahulu. Sembang bebas memerlukan persetujuan berasingan.")}</p>}
        </section>
      </section>
      <DataControls review={review} />
    </div>
  </>;
}
