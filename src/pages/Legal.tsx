import { Link } from 'react-router-dom';
import { ArrowLeft, CircleAlert, FileText, ShieldCheck } from 'lucide-react';
import { PublicLayout } from '@/components/PublicLayout';
import { useI18n } from '@/lib/i18n';

function LegalShell({
  eyebrow,
  title,
  subtitle,
  updated,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <PublicLayout>
      <div className="border-b border-border-hairline bg-surface">
        <div className="mx-auto w-full max-w-[820px] px-4 pt-12 pb-12 sm:px-6 sm:pt-16 lg:px-8">
          <Link to="/" className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-ink-dim hover:text-ink transition-colors">
            <ArrowLeft size={14} />
            {eyebrow}
          </Link>
          <h1 className="display-section mt-6 text-ink">{title}</h1>
          <p className="mt-4 max-w-[600px] text-[15px] leading-relaxed text-ink-muted">{subtitle}</p>
          <p className="mt-4 text-xs uppercase tracking-[0.18em] text-ink-dim">{updated}</p>
        </div>
      </div>
      <article className="mx-auto w-full max-w-[820px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="space-y-10">{children}</div>
      </article>
    </PublicLayout>
  );
}

function Clause({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-border-hairline pt-8 sm:grid-cols-[56px_1fr] sm:gap-6">
      <span className="tabular text-xs font-semibold tracking-[0.18em] text-accent">{n}</span>
      <div>
        <h2 className="display-title text-lg text-ink sm:text-xl">{title}</h2>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-muted">{children}</div>
      </div>
    </section>
  );
}

export function TosPage() {
  const { t, lang } = useI18n();
  const isEn = lang === 'en';

  return (
    <LegalShell eyebrow={t('nav.home')} title={t('tos.title')} subtitle={t('tos.subtitle')} updated={t('tos.updated')}>
      <div className="flex items-start gap-3 border border-warning/35 bg-warning-soft p-4 sm:p-5">
        <CircleAlert size={20} className="mt-0.5 shrink-0 text-warning" />
        <p className="text-sm leading-relaxed text-ink">
          {isEn
            ? 'Free Hosting by Zapplink is a FREE LIFETIME service built on Pterodactyl infrastructure. Data loss, service interruptions, or server deletion can happen without guarantee. You are responsible for backing up your own projects.'
            : 'Free Hosting by Zapplink adalah layanan GRATIS SEUMUR HIDUP yang dibangun di atas infrastruktur Pterodactyl. Kehilangan data, gangguan layanan, atau penghapusan server dapat terjadi tanpa jaminan. Kamu bertanggung jawab penuh untuk mencadangkan proyekmu sendiri.'}
        </p>
      </div>

      {isEn ? (
        <>
          <Clause n="01" title="The Service">
            <p>Free Hosting by Zapplink ("we", "the Service") provides free hosting of user-deployed applications and bots on Pterodactyl-managed servers. The Service is provided free of charge for its lifetime.</p>
            <p>The Service includes a dashboard, an in-game panel link (Pterodactyl), the Xoin virtual currency economy, referral tracking, and support ticketing.</p>
          </Clause>
          <Clause n="02" title="Free Lifetime — No Guarantees">
            <p>Although the Service is offered free of charge for its lifetime, we do NOT guarantee availability, uptime, performance, or data persistence. Servers may experience interruptions, over-allocation, maintenance, or irrecoverable data loss.</p>
            <p>Server instances, databases, and files may be suspended or deleted without prior notice, including but not limited to: capacity constraints, abuse detection, policy changes, or infrastructure failures. Keep independent backups of everything that matters to you.</p>
          </Clause>
          <Clause n="02A" title="Paid Monthly Plans">
            <p>Paid plans have monthly billing, published limits, and renewal dates shown before checkout. Payment does not guarantee uninterrupted service unless a written SLA says otherwise. Cancellation and refund terms will be shown before purchase. Paid servers use capacity assigned to paid plans.</p>
            <p>Purchased Xoin is credited after payment confirmation and is not redeemable for cash. Refunds or chargebacks may reverse the related Xoin or cancel a paid service.</p>
            <p>We remind you when a renewal is due within three days. You may renew at any time using Xoin; early renewal extends the current expiry, while renewal during the grace period starts from payment time. An unpaid expired server is suspended, retained for seven days, then automatically deleted.</p>
          </Clause>
          <Clause n="03" title="Account Eligibility & Security">
            <p>You must provide accurate information when registering and keep your login credentials secret. One account per person unless otherwise permitted. You are responsible for all activity performed under your account.</p>
            <p>Discord OAuth2 sign-in is offered as a convenience; if you do not enable it, use manual email/password authentication.</p>
          </Clause>
          <Clause n="04" title="Acceptable Use & Anti-Farming">
            <p>You may not use the Service for illegal content, malware, phishing, DDoS attacks, crypto-mining, spam, port scanning, copyright infringement, or abuse of network resources. You may not attempt to bypass rate limits, slot limits, anti-farming checks, or the ad-supported monetization.</p>
            <p>Creating multiple accounts to farm Xoin or referrals, manipulating device fingerprints, or self-referring is prohibited and may result in withheld rewards, suspension, or a permanent ban.</p>
          </Clause>
          <Clause n="05" title="Xoin, Slots & Referrals">
            <p>Xoin is an internal, non-transferable virtual unit with no monetary value. Xoin is earned via daily claims (with a 7-day escalating streak) and valid referrals. Xoin can be exchanged for additional deploy slots at the price configured by the administrator.</p>
            <p>Xoin balances may be adjusted or reset by administrators to correct abuse, fraud, or technical errors. A missed daily claim resets the streak to Day 1 but never reduces your existing Xoin balance.</p>
          </Clause>
          <Clause n="06" title="Pterodactyl Credentials">
            <p>During registration we automatically create a Pterodactyl account with a generated username (e.g. <code className="font-mono text-ink">name_astr</code>), email (e.g. <code className="font-mono text-ink">name@zapplink.cv</code>), and a random strong password. These are shown on your Settings page so you can log into the Game Panel.</p>
            <p>We do not have access to your Zapplink password in plaintext. You are responsible for keeping your Pterodactyl credentials private.</p>
          </Clause>
          <Clause n="07" title="Suspension & Termination">
            <p>We may suspend or terminate any account, deployment, or service at any time, with or without notice, if we believe the Terms or acceptable use rules are violated, or if capacity requires it.</p>
          </Clause>
          <Clause n="08" title="Limitation of Liability">
            <p>To the maximum extent permitted by law, Free Hosting by Zapplink is not liable for any direct, indirect, incidental, or consequential damages, including lost profits, lost data, or service downtime.</p>
          </Clause>
          <Clause n="09" title="Changes">
            <p>We may update these Terms from time to time. Continued use after changes constitutes acceptance. The "last updated" date at the top reflects the latest revision.</p>
          </Clause>
        </>
      ) : (
        <>
          <Clause n="01" title="Layanan">
            <p>Free Hosting by Zapplink ("kami", "Layanan") menyediakan hosting gratis untuk aplikasi dan bot yang kamu deploy di server yang dikelola Pterodactyl. Layanan ini gratis selama masa hidup layanan.</p>
            <p>Layanan mencakup dashboard, tautan panel game (Pterodactyl), ekonomi mata uang virtual Xoin, pelacakan referral, dan tiket support.</p>
          </Clause>
          <Clause n="02" title="Gratis Seumur Hidup — Tanpa Jaminan">
            <p>Meskipun Layanan ditawarkan gratis seumur hidup, kami TIDAK menjamin ketersediaan, uptime, performa, atau penyimpanan data. Server dapat mengalami gangguan, over-alokasi, maintenance, atau kehilangan data permanen.</p>
            <p>Instance server, database, dan file dapat dihentikan atau dihapus tanpa pemberitahuan sebelumnya, termasuk namun tidak terbatas pada: keterbatasan kapasitas, deteksi penyalahgunaan, perubahan kebijakan, atau kegagalan infrastruktur. Simpan backup mandiri untuk semua yang penting bagimu.</p>
          </Clause>
          <Clause n="02A" title="Paket Berbayar Bulanan">
            <p>Paket berbayar memiliki tagihan bulanan, batas spek, dan tanggal perpanjangan yang ditampilkan sebelum pembayaran. Pembayaran tidak menjamin layanan tanpa gangguan kecuali terdapat SLA tertulis. Ketentuan pembatalan dan refund ditampilkan sebelum pembelian. Server berbayar memakai kapasitas yang dialokasikan untuk paket berbayar.</p>
            <p>Xoin yang dibeli masuk setelah pembayaran terkonfirmasi dan tidak dapat diuangkan. Refund atau chargeback dapat membatalkan Xoin terkait atau layanan berbayar.</p>
            <p>Pengingat dikirim saat waktu perpanjangan tersisa tiga hari. Kamu bisa memperpanjang kapan saja memakai Xoin; perpanjangan lebih awal menambah durasi dari jatuh tempo saat ini, sedangkan perpanjangan selama masa tenggang dimulai dari waktu pembayaran. Server kedaluwarsa yang belum dibayar akan disuspend, disimpan tujuh hari, lalu dihapus otomatis.</p>
          </Clause>
          <Clause n="03" title="Kelayakan & Keamanan Akun">
            <p>Kamu wajib memberikan informasi yang akurat saat mendaftar dan menjaga kerahasiaan kredensial login. Satu akun per orang kecuali diizinkan sebaliknya. Kamu bertanggung jawab atas seluruh aktivitas yang dilakukan melalui akunmu.</p>
            <p>Login Discord OAuth2 disediakan sebagai kemudahan; bila tidak diaktifkan, gunakan autentikasi manual email/password.</p>
          </Clause>
          <Clause n="04" title="Penggunaan yang Diizinkan & Anti-Farming">
            <p>Kamu dilarang menggunakan Layanan untuk konten ilegal, malware, phishing, serangan DDoS, crypto-mining, spam, port scanning, pelanggaran hak cipta, atau penyalahgunaan sumber daya jaringan. Kamu dilarang mencoba melewati rate limit, batas slot, pemeriksaan anti-farming, atau monetisasi berbasis iklan.</p>
            <p>Membuat banyak akun untuk memfarm Xoin atau referral, memanipulasi device fingerprint, atau self-referral dilarang dan dapat mengakibatkan hadiah ditahan, suspensi, atau ban permanen.</p>
          </Clause>
          <Clause n="05" title="Xoin, Slot & Referral">
            <p>Xoin adalah unit virtual internal yang tidak dapat dipindahtangankan dan tidak memiliki nilai uang. Xoin diperoleh melalui klaim harian (dengan streak eskalasi 7 hari) dan referral yang valid. Xoin dapat ditukar dengan slot deploy tambahan sesuai harga yang diatur administrator.</p>
            <p>Saldo Xoin dapat disesuaikan atau direset oleh administrator untuk memperbaiki penyalahgunaan, penipuan, atau kesalahan teknis. Bolos klaim harian mereset streak ke Hari 1 tetapi tidak pernah mengurangi saldo Xoin yang sudah ada.</p>
          </Clause>
          <Clause n="06" title="Kredensial Pterodactyl">
            <p>Saat pendaftaran kami otomatis membuat akun Pterodactyl dengan username yang dihasilkan (mis. <code className="font-mono text-ink">name_astr</code>), email (mis. <code className="font-mono text-ink">name@zapplink.cv</code>), dan password acak yang kuat. Kredensial ini ditampilkan di halaman Pengaturan agar kamu bisa masuk ke Panel Game.</p>
            <p>Kami tidak menyimpan password Zapplink-mu dalam bentuk teks biasa. Kamu bertanggung jawab menjaga kerahasiaan kredensial Pterodactyl-mu.</p>
          </Clause>
          <Clause n="07" title="Suspensi & Penghentian">
            <p>Kami dapat menangguhkan atau menghentikan akun, deployment, atau layanan kapan saja, dengan atau tanpa pemberitahuan, bila kami menilai Ketentuan atau aturan penggunaan dilanggar, atau bila kapasitas menuntutnya.</p>
          </Clause>
          <Clause n="08" title="Batasan Tanggung Jawab">
            <p>Sejauh diizinkan hukum, Free Hosting by Zapplink tidak bertanggung jawab atas kerugian langsung, tidak langsung, insidental, atau konsekuensial, termasuk kehilangan laba, kehilangan data, atau downtime layanan.</p>
          </Clause>
          <Clause n="09" title="Perubahan">
            <p>Kami dapat memperbarui Ketentuan ini dari waktu ke waktu. Penggunaan berkelanjutan setelah perubahan berarti kamu menerimanya. Tanggal "terakhir diperbarui" di atas mencerminkan revisi terbaru.</p>
          </Clause>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-border-hairline pt-8 text-xs text-ink-dim">
        <span className="inline-flex items-center gap-2">
          <FileText size={14} /> {t('tos.title')}
        </span>
        <span aria-hidden="true">·</span>
        <Link to="/privacy" className="link">
          {t('nav.privacy')}
        </Link>
      </div>
    </LegalShell>
  );
}

export function PrivacyPage() {
  const { t, lang } = useI18n();
  const isEn = lang === 'en';

  return (
    <LegalShell eyebrow={t('nav.home')} title={t('privacy.title')} subtitle={t('privacy.subtitle')} updated={t('privacy.updated')}>
      <div className="flex items-start gap-3 border border-info/35 bg-info-soft p-4 sm:p-5">
        <ShieldCheck size={20} className="mt-0.5 shrink-0 text-info" />
        <p className="text-sm leading-relaxed text-ink">
          {isEn
            ? 'To keep the free service secure and to prevent farming/abuse, we collect limited technical data (account credentials, mapped Pterodactyl credentials, IP address, device fingerprint hash, referral attribution, deployment history, and support ticket attachments).'
            : 'Untuk menjaga keamanan layanan gratis dan mencegah farming/penyalahgunaan, kami mengumpulkan data teknis terbatas (kredensial akun, kredensial Pterodactyl yang dipetakan, alamat IP, hash device fingerprint, atribusi referral, riwayat deployment, dan lampiran tiket support).'}
        </p>
      </div>

      {isEn ? (
        <>
          <Clause n="01" title="Data We Collect">
            <ul className="list-disc space-y-2 pl-5">
              <li><strong className="text-ink">Account credentials:</strong> username, email, password hash (never plaintext), and optional Discord ID/avatar if you sign in with Discord.</li>
              <li><strong className="text-ink">Mapped Pterodactyl credentials:</strong> generated <code className="font-mono text-ink">username_xxxx</code>, <code className="font-mono text-ink">username@zapplink.cv</code> email, and random strong password shown in your Settings so you can access the Game Panel.</li>
              <li><strong className="text-ink">IP address:</strong> captured on registration, login, daily claim, and referral events, and stored in <code className="font-mono text-ink">fingerprint_logs</code> for security and anti-farming.</li>
              <li><strong className="text-ink">Device fingerprint hash:</strong> a SHA-256 hash computed from browser/GPU/screen/timezone/UA signals. Raw signals are not stored; the hash is compared against other accounts to detect multi-accounting.</li>
              <li><strong className="text-ink">Referral attribution:</strong> referral codes, clicks/visits (IP, fingerprint hash, user agent, timestamp), referred account, validation status (valid/flagged), and Xoin awarded.</li>
              <li><strong className="text-ink">Deployment history:</strong> server name, clean runtime label, node, allocation IP:Port, limits, and creation timestamp for servers created through Zapplink.</li>
              <li><strong className="text-ink">Support ticket data:</strong> subject, category, messages, and uploaded attachments (JPG/PNG/WEBP, max 3 per ticket/message, max 2 MB each).</li>
              <li><strong className="text-ink">Payments, when enabled:</strong> top up amount, Xoin credited, invoice and provider transaction references, and payment status. WijayaPay receives the fields needed to process and confirm payments; Zapplink does not collect banking credentials.</li>
            </ul>
          </Clause>
          <Clause n="02" title="How We Use Data">
            <p>To operate the hosting dashboard and deploy servers to Pterodactyl; to run the Xoin economy, streak, and referral bonuses; to detect and block multi-account farming and abuse; to respond to support tickets; and to keep diagnostic logs for service reliability.</p>
          </Clause>
          <Clause n="03" title="Sharing & Third Parties">
            <p>We share the minimum technically required data with our Pterodactyl panel (generated Pterodactyl user identity when creating your account and servers) and with Discord (if you choose Discord OAuth2).</p>
            <p>When top ups are enabled, transaction reference, amount, payment channel, and callback details are shared with WijayaPay to create and confirm payments.</p>
            <p>Adsterra ad scripts are loaded on the dashboard to fund the free service. Their own privacy policies govern any data those scripts process. We do not sell personal data.</p>
          </Clause>
          <Clause n="04" title="Retention">
            <p>Account, deployment, referral, and fingerprint logs are retained while your account is active and for a reasonable period afterward for abuse prevention. Ticket attachments are stored on the server and remain accessible through the ticket until deleted by an administrator.</p>
          </Clause>
          <Clause n="05" title="Your Choices">
            <p>You can view and update your language preference and password on Settings, and contact an administrator through support tickets for account deletion, correction, or export requests. Some logs may be retained if necessary for legal or anti-abuse purposes.</p>
          </Clause>
          <Clause n="06" title="Security">
            <p>Passwords are hashed with scrypt. Session cookies are HttpOnly and HMAC-signed. Uploaded images are validated by MIME type and magic bytes, limited to 2 MB per file and 3 files per ticket/message. No online service is perfectly secure; use a unique password.</p>
          </Clause>
          <Clause n="07" title="Changes & Contact">
            <p>We may update this Policy; the "last updated" date above reflects the latest revision. For privacy requests, open a ticket from the Support page once signed in.</p>
          </Clause>
        </>
      ) : (
        <>
          <Clause n="01" title="Data yang Kami Kumpulkan">
            <ul className="list-disc space-y-2 pl-5">
              <li><strong className="text-ink">Kredensial akun:</strong> username, email, hash password (tidak pernah teks biasa), dan Discord ID/avatar opsional jika kamu masuk lewat Discord.</li>
              <li><strong className="text-ink">Kredensial Pterodactyl yang dipetakan:</strong> username hasil generate <code className="font-mono text-ink">username_xxxx</code>, email <code className="font-mono text-ink">username@zapplink.cv</code>, dan password acak kuat yang ditampilkan di Pengaturan agar kamu bisa mengakses Panel Game.</li>
              <li><strong className="text-ink">Alamat IP:</strong> dicatat saat registrasi, login, klaim harian, dan event referral, serta disimpan di <code className="font-mono text-ink">fingerprint_logs</code> untuk keamanan dan anti-farming.</li>
              <li><strong className="text-ink">Hash device fingerprint:</strong> hash SHA-256 yang dihitung dari sinyal browser/GPU/layar/timezone/UA. Sinyal mentah tidak disimpan; hash dibandingkan dengan akun lain untuk mendeteksi multi-akun.</li>
              <li><strong className="text-ink">Atribusi referral:</strong> kode referral, klik/kunjungan (IP, hash fingerprint, user agent, waktu), akun yang direferensikan, status validasi (valid/flagged), dan Xoin yang diberikan.</li>
              <li><strong className="text-ink">Riwayat deployment:</strong> nama server, label runtime bersih, node, alokasi IP:Port, limit, dan waktu pembuatan server yang dibuat lewat Zapplink.</li>
              <li><strong className="text-ink">Data tiket support:</strong> subjek, kategori, pesan, dan lampiran yang diunggah (JPG/PNG/WEBP, maks 3 per tiket/pesan, maks 2 MB per gambar).</li>
              <li><strong className="text-ink">Pembayaran, jika diaktifkan:</strong> nominal top up, Xoin yang diberikan, referensi invoice dan transaksi provider, serta status pembayaran. WijayaPay menerima data yang diperlukan untuk memproses dan mengonfirmasi pembayaran; Zapplink tidak mengumpulkan kredensial perbankan.</li>
            </ul>
          </Clause>
          <Clause n="02" title="Cara Kami Menggunakan Data">
            <p>Untuk menjalankan dashboard hosting dan deploy server ke Pterodactyl; menjalankan ekonomi Xoin, streak, dan bonus referral; mendeteksi serta memblokir farming multi-akun dan penyalahgunaan; menanggapi tiket support; serta menyimpan log diagnostik demi keandalan layanan.</p>
          </Clause>
          <Clause n="03" title="Berbagi & Pihak Ketiga">
            <p>Kami membagikan data minimum yang dibutuhkan secara teknis ke panel Pterodactyl (identitas user Pterodactyl yang dihasilkan saat membuat akun dan server) dan ke Discord (jika kamu memilih Discord OAuth2).</p>
            <p>Jika top up diaktifkan, referensi transaksi, nominal, kanal pembayaran, dan detail callback dibagikan ke WijayaPay untuk membuat dan mengonfirmasi pembayaran.</p>
            <p>Script iklan Adsterra dimuat di dashboard untuk mendanai layanan gratis. Kebijakan privasi Adsterra sendiri mengatur data yang diproses script tersebut. Kami tidak menjual data pribadi.</p>
          </Clause>
          <Clause n="04" title="Penyimpanan">
            <p>Log akun, deployment, referral, dan fingerprint disimpan selama akunmu aktif dan untuk periode wajar setelahnya guna pencegahan penyalahgunaan. Lampiran tiket disimpan di server dan tetap dapat diakses lewat tiket hingga dihapus administrator.</p>
          </Clause>
          <Clause n="05" title="Pilihanmu">
            <p>Kamu dapat melihat dan mengubah preferensi bahasa serta password di Pengaturan, dan menghubungi admin lewat tiket support untuk permintaan penghapusan, koreksi, atau ekspor akun. Sebagian log dapat disimpan bila diperlukan untuk tujuan hukum atau anti-penyalahgunaan.</p>
          </Clause>
          <Clause n="06" title="Keamanan">
            <p>Password di-hash dengan scrypt. Cookie sesi bersifat HttpOnly dan ditandatangani HMAC. Gambar yang diunggah divalidasi berdasarkan MIME dan magic bytes, dibatasi 2 MB per file dan 3 file per tiket/pesan. Tidak ada layanan online yang sepenuhnya aman; gunakan password unik.</p>
          </Clause>
          <Clause n="07" title="Perubahan & Kontak">
            <p>Kami dapat memperbarui Kebijakan ini; tanggal "terakhir diperbarui" di atas mencerminkan revisi terbaru. Untuk permintaan privasi, buat tiket di halaman Support setelah masuk.</p>
          </Clause>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-border-hairline pt-8 text-xs text-ink-dim">
        <span className="inline-flex items-center gap-2">
          <FileText size={14} /> {t('privacy.title')}
        </span>
        <span aria-hidden="true">·</span>
        <Link to="/tos" className="link">
          {t('nav.tos')}
        </Link>
      </div>
    </LegalShell>
  );
}
