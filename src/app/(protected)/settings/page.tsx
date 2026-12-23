import { Icon } from "@/components/icon";
import { requirePageUser } from "@/lib/auth/session";
import { isTelegramConfigured } from "@/lib/config/telegram";
import { getTelegramSettings } from "@/lib/telegram/dal";
import { TelegramSettingsForm } from "@/components/telegram/settings-form";
import { AiSettingsForm } from "@/components/telegram/ai-settings-form";
import { getAiSettings } from "@/lib/ai/dal";
import { getAiConfig } from "@/lib/config/ai";

export const metadata = { title: "Tetapan — DuitFlow", referrer: "no-referrer" };

export default async function SettingsPage() {
  const user = await requirePageUser();
  const [connection, ai] = await Promise.all([getTelegramSettings(user.id), getAiSettings(user.id)]);
  const aiAvailable = getAiConfig(process.env) !== null;
  const configured = isTelegramConfigured(process.env);
  const linked = connection.telegramUserId !== null;
  return <>
    <header className="workspace-heading"><h1 className="account-title">Tetapan</h1></header>
    <div className="settings-layout">
      <div className="settings-index">
        <section className="account-card" aria-labelledby="profile-heading">
          <h2 id="profile-heading">Maklumat akaun</h2>
          <dl className="settings-profile">
            <div><dt>Nama</dt><dd>{user.name}</dd></div>
            <div><dt>E-mel</dt><dd>{user.email}</dd></div>
          </dl>
        </section>
        <nav aria-label="Bahagian tetapan">
          <a href="#telegram"><Icon name="chat" />Sambungan Telegram</a>
          <a href="#tafsiran"><Icon name="lock" />Tafsiran mesej</a>
          <a href="#perbualan"><Icon name="book" />Mod perbualan</a>
          <a href="#sembang"><Icon name="chat" />Sembang bebas</a>
        </nav>
      </div>
      <section id="telegram" className="account-card" aria-label="Sambungan Telegram">
        <header className="settings-heading">
          <h2><Icon name="chat" size={22} />Telegram</h2>
          <strong data-enabled={linked}>{linked ? "Disambungkan" : "Belum disambungkan"}</strong>
        </header>
        {linked && connection.linkedAt && <p>Dipautkan pada {new Intl.DateTimeFormat("ms-MY", { timeZone: "Asia/Kuala_Lumpur", dateStyle: "medium", timeStyle: "short" }).format(new Date(connection.linkedAt))}.</p>}
        {!configured && <p>Telegram belum dikonfigurasi oleh pemilik aplikasi. Fungsi kewangan web kekal tersedia.</p>}
        {!linked && <p>Jana pautan dan buka bot dalam chat peribadi. Tekan <strong>Mula</strong>, kemudian masukkan kod daripada bot di sini.</p>}
        <TelegramSettingsForm linked={linked} configured={configured} />
        <details className="settings-guide">
          <summary>Cara menggunakan Telegram</summary>
          <p>Hantar <code>Makan RM12</code> atau <code>Gaji RM2500</code>. Bot meminta butiran yang kurang dan memaparkan cadangan sebelum menyimpan.</p>
          <p>Untuk betulkan draf sebelum disahkan, tekan <strong>Edit</strong> atau balas <code>Eh silap, RM25 sebenarnya</code>. Untuk beberapa item, taip <code>Edit 2 RM25</code>. Semak amaran transaksi berganda sebelum tekan <strong>Sahkan juga</strong>.</p>
          <p>Taip <code>/memori</code> untuk lihat pilihan perancangan. Cuba <code>Gaji aku masuk setiap 25 hari bulan</code> dan <code>/ramal</code> untuk anggaran harian. Memori yang disahkan kekal pada sambungan ini sehingga anda padam atau putuskan sambungan. Taip <code>Padam semua memori</code> untuk memadam pilihan perancangan.</p>
          <p>Taip <code>/tabung</code> untuk semak sehingga lapan sasaran. Cuba <code>Aku nak beli PS5</code>, kemudian balas dengan harga. Bot boleh cadangkan tabung berasingan tanpa memindahkan wang.</p>
          <p>Taip <code>/carta</code> untuk graf bulanan. Dengan <code>/amaran on</code>, bot boleh memaklumkan kenaikan belanja sekurang-kurangnya 50% dan RM50 berbanding tempoh sama bulan lalu, maksimum sekali sebulan. Taip <code>/amaran off</code> untuk berhenti.</p>
          <p>Cuba <code>Macam mana kewangan saya?</code> untuk semak bulan ini dan bil terdekat. Taip <code>Cari transaksi Grab minggu lepas</code>, kemudian tanya <code>Yang paling mahal?</code></p>
          <p>Gunakan nombor dalam senarai terkini. Contohnya <code>Ubah tarikh transaksi 1 ke semalam</code> atau <code>Padam transaksi 1</code>. Taip <code>/kategori</code> untuk semak kategori dan <code>/help</code> untuk contoh pengurusan bajet dan bil.</p>
          <p>Rujukan nombor rekod sah selama 10 minit. Topik terakhir diingati selama 10 minit atau sehingga 24 jam dalam mod perbualan. Gunakan <code>/cancel</code> untuk mengosongkan konteks.</p>
          <p>Tekan <strong>Sahkan</strong> untuk menyimpan atau <strong>Batal</strong> untuk membuang cadangan. Gunakan <code>/cancel</code> untuk membatalkan cadangan semasa.</p>
          <p><code>/balance</code> menunjukkan pendapatan tolak perbelanjaan direkodkan bulan ini, <code>/budget</code> menunjukkan bajet dan <code>/report</code> menunjukkan ringkasan rekod.</p>
          <p>Mesej dan balasan melalui Telegram. Gunakan chat peribadi sahaja dan jangan hantar maklumat bank atau rahsia. Peraturan tempatan sentiasa tersedia; penghuraian AI memerlukan persetujuan anda di bawah.</p>
        </details>
      </section>
      <section className="ai-settings" aria-label="Privasi dan penghuraian AI">
        <h2 className="settings-title">Privasi dan AI</h2>
        <section className="account-card" id="tafsiran">
          <header className="settings-heading">
            <h3><Icon name="lock" />Tafsiran mesej Telegram oleh DeepSeek</h3>
            <strong data-enabled={ai.deepseekChatEnabled}>{ai.deepseekChatEnabled ? "Dihidupkan" : "Dimatikan"}</strong>
          </header>
          <p>AI {aiAvailable ? "tersedia" : "belum tersedia; peraturan tempatan digunakan"}.</p>
          <p><strong>Data yang dikongsi.</strong> Jika peraturan tempatan kurang pasti dan anda bersetuju, DeepSeek Flash menerima susunan perkataan BM dan Inggeris yang dikenali dalam mesej semasa serta senarai kategori umum. Amaun, tarikh, nama kategori tersuai dan bahagian lain diganti dengan penanda. Mesej dengan corak rahsia atau maklumat bank diproses secara tempatan.</p>
          <p><strong>Data yang kekal di DuitFlow.</strong> DuitFlow memadankan penanda dan menyimpan identiti akaun, konteks chat, rekod kewangan serta hasil carian. Persetujuan ini dimatikan secara lalai, termasuk untuk pengguna yang pernah menghidupkan cadangan kategori DeepSeek.</p>
          <p>DeepSeek menggunakan cache untuk permintaan API. Mesej dan balasan juga disimpan dalam chat awan Telegram. Elakkan maklumat sensitif, termasuk butiran bank.</p>
          <p>AI memilih fungsi yang sepadan dengan mesej anda. DuitFlow mengira jawapan daripada rekod anda dan menunjukkan butiran cadangan sebelum anda tekan Sahkan. Jika AI gagal atau had dicapai, fungsi tempatan seperti Makan RM12, /bills, /balance, /budget dan /report masih tersedia.</p>
          <p>Mematikan AI menghentikan penghantaran seterusnya. Permintaan yang sudah dihantar tidak boleh ditarik balik.</p>
          <p><a className="text-link" href="https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html" target="_blank" rel="noopener noreferrer">Terma API DeepSeek</a> · <a className="text-link" href="https://api-docs.deepseek.com/guides/kv_cache/" target="_blank" rel="noopener noreferrer">Cache API DeepSeek</a></p>
          <AiSettingsForm enabled={ai.deepseekChatEnabled} isDemo={ai.isDemo} />
        </section>
        <section className="account-card" id="perbualan">
          <header className="settings-heading">
            <h3><Icon name="book" />Mod perbualan Telegram</h3>
            <strong data-enabled={ai.deepseekAssistantEnabled}>{ai.deepseekAssistantEnabled ? "Dihidupkan" : "Dimatikan"}</strong>
          </header>
          <p>Cuba “Aku rasa boros bulan ni, kenapa?” atau “Susun bajet ikut tiga bulan lepas”. DuitFlow boleh gabungkan beberapa semakan dan ingat topik terakhir sehingga 24 jam. Taip <code>/cancel</code> untuk melupakannya.</p>
          <p>Jika dihidupkan, soalan terbuka boleh terus dihantar kepada DeepSeek selepas ditapis, bersama jenis topik terakhir dan petunjuk bulan ini seperti arah perubahan belanja, tanda baki bersih dan amaran bajet. Amaun sebenar dan butiran rekod kekal dalam DuitFlow. Cadangan AI boleh tersilap.</p>
          {ai.deepseekChatEnabled
            ? <AiSettingsForm key="assistant" mode="assistant" enabled={ai.deepseekAssistantEnabled} isDemo={ai.isDemo} />
            : <p>Hidupkan tafsiran AI dahulu. Mod perbualan memerlukan persetujuan berasingan.</p>}
        </section>
        <section className="account-card" id="sembang">
          <header className="settings-heading">
            <h3><Icon name="chat" />Sembang bebas</h3>
            <strong data-enabled={ai.deepseekFreeChatEnabled}>{ai.deepseekFreeChatEnabled ? "Dihidupkan" : "Dimatikan"}</strong>
          </header>
          <p>Tanya soalan umum, minta idea atau sambung dalam BM, English atau rojak. Cuba “Kenapa langit biru?” kemudian “Terangkan macam saya umur lima tahun”. AI boleh tersilap dan tiada carian web langsung.</p>
          <p><strong>Pilihan ini turut menghidupkan mod perbualan.</strong> DeepSeek boleh menerima teks sebenar mesej bebas, termasuk nama atau maklumat yang anda taip, serta sehingga empat pasang soalan dan jawapan umum terakhir. Anda boleh benarkan sehingga lapan pasang dengan mengesahkan <code>/konteks 8</code> di Telegram. Sahkan <code>/konteks 4</code> untuk kembali ke tetapan asal dan kosongkan sejarah sementara. Penapis cuba menyekat rahsia dan menyamarkan amaun. <strong>Jangan masukkan maklumat peribadi.</strong></p>
          <p>DuitFlow menyimpan ingatan sembang secara disulitkan sehingga 24 jam. Taip <code>/cancel</code> atau matikan sembang bebas untuk memadam ingatan sembang sementara. Memori perancangan diurus berasingan melalui <code>/memori</code>. Jika ditetapkan, gaya bahasa turut dihantar kepada DeepSeek. Salinan Telegram dan cache DeepSeek berada di luar kawalan DuitFlow. Mematikan sembang bebas sahaja mengekalkan mod perbualan.</p>
          {ai.deepseekChatEnabled
            ? <AiSettingsForm key="free" mode="free" enabled={ai.deepseekFreeChatEnabled} isDemo={ai.isDemo} />
            : <p>Hidupkan tafsiran AI dahulu. Sembang bebas memerlukan persetujuan berasingan.</p>}
        </section>
      </section>
    </div>
  </>;
}
