# Free Hosting by Zapplink

Platform klien free hosting full-stack yang terintegrasi dengan Pterodactyl Panel (Application API).
Dibangun dengan **Bun** (HTTP + WebSocket), **`bun:sqlite`** (WAL mode), dan **React + TypeScript + Tailwind CSS (Vite)**.

```
freehostingzapplink/
├─ index.ts                           # entry launcher untuk panel/hosting (maps SERVER_PORT → PORT)
├─ package.json / bun.lock            # Bun runtime + Vite build
├─ .env.example                       # semua env (salin ke .env)
├─ index.html / vite.config.ts        # SPA + proxy /api, /uploads, /ws → Bun :3001
├─ shared/                            # tipe & validasi dipakai server + frontend
│  ├─ constants.ts                    # Xoin, streak, batas upload, setting keys
│  ├─ types.ts                        # SessionUser, DailyClaimState, Ticket, dll.
│  └─ validation.ts                   # validasi & magic-byte sniff gambar
├─ server/
│  ├─ index.ts                        # Bun.serve (HTTP + WebSocket /ws/tickets) + static dist
│  ├─ config.ts / db.ts / settings.ts # env, skema SQLite + WAL, seed, settings
│  ├─ security.ts                     # scrypt password, cookie HMAC, Ptero identity
│  ├─ auth.ts / http.ts / ws.ts       # sesi, error helper, hub WebSocket tiket
│  ├─ pterodactyl.ts                  # klien PLTA (users, nodes, allocations, eggs, servers)
│  ├─ routes/{auth,dashboard,tickets,admin}.ts
│  └─ services/{registration,streak,referral,deploy,tickets,uploads,antiFarming,pteroProvisioning}.ts
├─ src/
│  ├─ main.tsx / App.tsx / index.css  # router + token desain (Solare-inspired, accent #F97316)
│  ├─ lib/{api,auth,fingerprint,i18n,useTicketSocket,ws,attachments,format}.ts(x)
│  ├─ components/{HeroOcean,XoinIcon,BrandMark,DashboardLayout,AdsterraGate,TicketThread,TicketComposer,...}.tsx
│  └─ pages/{Landing,Legal,Auth,NotFound}.tsx + pages/dashboard/{Overview,CreateServer,Referral,Settings,Support}.tsx + admin/*
└─ scripts/{smoke-test,smoke-streak}.ts   # uji end-to-end API & logika streak
```

## 1. Menjalankan

Butuh **Bun ≥ 1.1** ([bun.sh](https://bun.sh)). Node 20+ hanya untuk compile TypeScript/Vite.

```powershell
# 1. Salin env & isi minimal APP_SECRET; Pterodactyl bisa diisi nanti lewat /dashboard/admin
Copy-Item .env.example .env

# 2. Instal dependensi
bun install

# 3a. Mode pengembangan — BUTUH DUA PROSES (Vite :5173 + API/WS :3001)
#     Vite mem-proxy /api, /uploads, /ws → http://localhost:3001.
#     Kalau hanya `bun run dev` yang jalan, proxy akan ECONNREFUSED.
bun run dev:server     # terminal 1 — backend Bun (wajib)
bun run dev            # terminal 2 — Vite → buka http://localhost:5173
#     atau satu perintah: bun run dev:all

# 3b. Mode produksi (satu port :3001, menyajikan dist/ + API + WS)
bun run build
bun run start          # (Unix)  → http://localhost:3001
bun run start:win      # (Windows PowerShell) — versi tanpa NODE_ENV=...
```

- Di Windows PowerShell, gunakan `bun run start:win` (atau `bun index.ts`).
- `bun run start` / `start:win` / `start:panel` semuanya menjalankan `bun index.ts` (launcher root).

### Menjalankan di panel hosting / egg "Bun" (Pterodactyl, dsb.)

Entry point-nya **`index.ts` di root** (launcher yang memetakan `SERVER_PORT`/`SERVER_IP` ke `PORT`/`HOST` lalu `import('./server/index.ts')`) — bukan `server/index.ts` langsung, walaupun itu tetap bisa dipakai.

1. Upload folder proyek (tanpa `node_modules/`). Build frontend **di lokal** (panel biasanya tidak punya cukup RAM/Node): `bun install && bun run build`, lalu ikut unggah folder `dist/`.
2. Di panel: `bun install --production` (atau unggah `node_modules/` besarnya ±20 MB — `@fontsource` + react + vite tidak bisa dihindari kecuali bundle bundle).
3. Startup command egg Bun: `bun index.ts` (atau `bun run start`).
   - Panel menyuntikkan `SERVER_PORT` + `SERVER_IP`. Launcher `index.ts` memaksa `PORT=process.env.SERVER_PORT`, sehingga `.env` yang berisi `PORT=3001` tidak menimpa port panel.
   - Server bukan proses `Bun.serve` dengan `hostname`=`SERVER_IP` (biasanya `0.0.0.0`).
4. Isi `.env` di panel (atau lewat tab Startup Variables): minimal `APP_SECRET` (acak ≥32 karakter), `APP_URL` (URL publik panel), `ADMIN_USERNAME/ADMIN_EMAIL/ADMIN_PASSWORD`. `DATABASE_PATH=./data/zapplink.sqlite` dan `UPLOAD_DIR=./data/uploads` harus berada di volume yang **persistent** (bukan tmpfs). Pterodactyl & Adsterra bisa diisi belakangan dari `/dashboard/admin`.
5. Pastikan port `SERVER_PORT` di-expose/allocated di egg (biasanya sudah otomatis untuk egg Bun). Healthcheck: `GET /api/health` → `{"ok":true,...}`.
6. Mode produksi tidak butuh Vite — server sendiri yang menyajikan `dist/` di `/` dan fallback SPA ke `index.html`. Jangan jalankan `bun run dev`/Vite di panel.
7. Catatan RAM: shader WebGL hero berjalan di browser pengunjung, bukan di server — tidak menambah beban panel.
- Tipe check: `bun run typecheck`. Reset DB: `bun run db:reset`.
- **Admin awal** dibuat otomatis dari env `ADMIN_USERNAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` (default `admin` / `ChangeMe!Admin123` — **ganti di produksi**).
- **Laravel-style route server**: `/api/health`, `/api/public/settings`, `/api/public/stats`, `/api/auth/*`, `/api/dashboard/*`, `/api/tickets*`, `/api/uploads`, `/api/admin/*`, WebSocket `/ws/tickets`.

## 2. Konfigurasi Pterodactyl (PLTA)

Masuk sebagai admin → **/dashboard/admin → Sistem & Iklan**, lalu isi:

| Field | Keterangan |
|---|---|
| Panel URL | mis. `https://panel.example.com` |
| Panel Game URL | URL tombol "Panel Game" (default = Panel URL) |
| Pterodactyl Application API Key | key `ptla_...` (disimpan di tabel `settings`, tidak pernah dikirim ke frontend) |
| Batas server default | RAM MB, CPU %, Disk MB, Swap, IO block, databases, allocations, backups |
| Harga +1 slot | default `15` Xoin |
| Streak | kenaikan % per siklus 7 hari (default `20`) & cap maksimum (default `200`) |
| Adsterra | kode banner HTML/JS, URL script (opsional untuk cek jaringan), slot bait (opsional) |
| `disable_ads_for_admin` | default aktif — admin tidak melihat iklan & bebas gate anti-adblock |
| `ads_globally_disabled` | mematikan iklan untuk semua akun |
| `registration_open` | buka/tutup pendaftaran |

**Mapping Egg Bersih** ada di tab **Runtime / Egg**: hubungkan `ptero_egg_id` + `ptero_nest_id` ke label seperti `Node.js` / `Python` / `Bun`; docker image & startup command opsional (diambil dari egg bila kosong).
Seed awal memuat Node.js (egg 15) dan Python (egg 16) di nest 1 sebagai **contoh** — ganti dengan Egg ID asli panelmu sebelum deploy. Hanya label & deskripsi yang dikirim ke pengguna (`GET /api/dashboard/eggs` tidak membawa ID egg/nest).

Cakupan key PLTA yang diasumsikan (dan hanya itu yang dipanggil `server/pterodactyl.ts`):
`POST /api/application/users`, `GET /api/application/nodes`, `GET /api/application/nodes/{id}/allocations`,
`GET /api/application/nests/{nestId}/eggs/{eggId}`, `POST /api/application/servers`.
Tidak ada listing server / power / delete via API — riwayat deployment adalah sumber kebenaran dari SQLite `deployments`.

Saat user mendaftar, backend otomatis membuat identitas:
`ptero_username = <sanitized>_<4 alnum>`, `ptero_email = <sanitized>@zapplink.cv` (beda dari email login), dan password acak 16 karakter — semuanya tampil (dengan show/hide + copy) di **Pengaturan** dan pada kartu sukses deploy. Jika panel belum dikonfigurasi, identitas tetap disimpan dan provisioning dicoba ulang otomatis saat deploy pertama atau lewat **Admin → Pengguna → Coba Ulang Provision**.

Saat deploy: `findFreeAllocation()` menelusuri node (melewati node maintenance / alokasi terpakai), `assigned === false` pertama dipilih, `POST /servers` memakai limit dari settings; slot regular user dikurangi **atomik di SQLite transaction setelah Pterodactyl sukses**, admin bebas biaya & tak terbatas.

## 3. Ekonomi Xoin, Streak 7 Hari, Referral

- User baru: `1` slot deploy, `0` Xoin. Admin: slot `unlimited`.
- **Absensi harian** (`POST /api/dashboard/daily-claim`): basis `5 Xoin`; setelah setiap **7 hari berturut-turut** (`completed_cycles` naik) hadiah naik `streak_step_percent`% (default +20% per siklus: 5 → 6 → 7 …) sampai `streak_max_percent` (default 200% = 10 Xoin).
  - Hari ke-7 menyelesaikan siklus (memberi hadiah tier berjalan) lalu mengaktifkan tier berikutnya untuk klaim esoknya.
  - **Bolos 1 hari**: `streak_days` dan `completed_cycles` direset (klaim berikutnya Hari 1 = 5 Xoin), **saldo Xoin tidak pernah dikurangi**.
  - Klaim ganda di hari yang sama → `409`.
  - Klaim dihitung per hari kalender lokal server; reset tengah malam.
- **Slot Store** (`POST /api/dashboard/slots/buy`): tukar `slot_cost_xoin` (default 15) menjadi `+1 max_slots`.
- **Referral** (`/dashboard/referral`, `?ref=KODE`): klik link mencatat `referral_clicks` (kecuali self-click dari perangkat/IP yang sama). Saat user baru mendaftar dengan kode valid dan **lolos Anti-Farming**: `referrals.status='valid'`, `xoin_awarded=5`, **kedua pihak +5 Xoin**.
- **Anti-Farming** (`server/services/antiFarming.ts`): device fingerprint SHA-256 (client: canvas/WebGL/screen/timezone/UA/hardware; server re-hash) + IP dicatat pada register, login, daily claim, referral di `fingerprint_logs`. Skor risiko: fingerprint dipakai akun lain (+35/+60), IP ≥3 akun/24 jam (+20/+35), register beruntun 10 menit (+25), self-referral (+100), fingerprint/IP sama dengan referrer (+70/+45). Skor ≥60 → referral `flagged` (tanpa Xoin) + `flag_reason` tercatat; admin bisa review/ban di tab **Pengguna & Anti-Farming**.

## 4. Tiket Realtime + Lampiran

- `GET/POST /api/tickets`, `GET /api/tickets/:id`, `POST /api/tickets/:id/messages`, `POST /api/tickets/:id/close`; admin: `GET /api/admin/tickets`, `GET/POST /api/admin/tickets/:id(/messages|/status)`.
- **WebSocket** `/ws/tickets` (cookie sesi; Origin dicek). Klien mengirim `{type:'subscribe', ticketId}`; balasan admin / pesan baru di-broadcast realtime ke owner + admin. `lib/ws.ts` auto-reconnect dengan backoff eksponensial; setelah 4 percobaan gagal UI pindah ke **polling fallback 5 detik** (tag status tampil di header halaman Tiket).
- **Aturan gambar** (dipaksakan di client & server): maks **3 gambar** per tiket/pesan, maks **2 MB (2.097.152 byte)** per gambar, hanya `image/jpeg`, `image/png`, `image/webp` — dicek dari MIME + ekstensi + **magic bytes**. Pelanggaran → 400 dengan kode `TOO_MANY` / `TOO_LARGE` / `BAD_TYPE` dan pesan terlokalisasi.
- Alur: `POST /api/uploads` (multipart `files`) → `{attachments:[{id,url,name,size,mime}]}` → kirim pesan JSON `{body, attachments}`. Tiket baru memakai multipart langsung (`subject`, `category`, `body`, `files`). File disimpan di `UPLOAD_DIR/tickets/` dan disajikan di `/uploads/tickets/<file>` dengan header CSP.

## 5. Adsterra & Anti-Adblock

`src/components/AdsterraGate.tsx` membungkus semua halaman `/dashboard/*`:

- Jika `ads_globally_disabled` atau kode banner kosong → gate dilewati (tanpa iklan). Admin dengan `disable_ads_for_admin` juga dilewati.
- Selainnya: kode banner disuntik ke container (termasuk eksekusi `<script>`), **bait** `#ad-banner.adsense.adsterra-bait` (300×50, digeser via `margin-left:-10000px` sehingga tetap `offsetHeight>0`) diukur, dan setiap script error menandai `window.__zplAdScriptFailed`. `GET /api/public/settings` juga menyediakan `adsterraScriptUrl` untuk probe jaringan.
- Terdeteksi terblokir → **overlay layar penuh non-dismissible** (`role="alertdialog"`) berisi instruksi menonaktifkan ad blocker + tombol **Muat ulang** dan **Periksa ulang**. Bait tetap dirender di dalam overlay sehingga pengecekan ulang berfungsi.

## 6. Desain & Bilingual

- Arah visual: kanvas gelap `#0D0A12`/`#09090B`, kartu `#121215`/`#17151C`, hairline `#222227`/`#2E2E36`, ink `#FAFAFA`, aksen **amber `#F97316`** (hover `#EA580C`, tint `rgba(249,115,22,0.12)`), status emerald/amber/rose. Sudut 90° (radius 0), heading display dengan letter-spacing negatif, body uppercase-tracked untuk eyebrow (semangat referensi Solare), `tabular-nums` untuk semua angka.
- **Hero landing**: `components/HeroOcean.tsx` — WebGL fragment shader (atmosfer single-scattering LUT, awan fbm, laut noise + 26 gelombang + sun glitter + bloom + ACES) seperti teknik `solare.cc`, ditambah lapisan 2D balon udara dan ripple saat klik area air, adaptive render scale, fallback gradient CSS bila WebGL/reduced-motion.
- **`<XoinIcon />`** emblem geometris custom (oktahedral coin + motif X/bolt) — tanpa emoji di brand/ikon/heading.
- **i18n ID/EN** (`src/lib/i18n/{id,en}.ts` + provider): semua halaman & pesan error/toast; switcher di header publik, langkah switcher di dashboard (`localStorage` + cookie `zpl_lang` + sinkron `PATCH /api/dashboard/profile`). Pilihan bahasa juga dipakai untuk pola pesan error dari server.

## 7. Skema Database (`bun:sqlite`, WAL, FK ON)

`users`, `deployments`, `referral_clicks`, `referrals`, `tickets`, `ticket_messages`, `announcements`, `egg_mappings`, `settings`, `fingerprint_logs` — lihat `server/db.ts` untuk kolom lengkap, index, dan CHECK constraint. Seed: default settings, 2 egg mapping contoh, admin awal, announcement/kosong.

## 8. Pengujian & Verifikasi

```powershell
# Server harus berjalan di :3001
bun scripts/smoke-test.ts     # 60+ cek API end-to-end: auth, referral + anti-farming, daily claim, slot, upload (valid/bad/large/many), tiket + WS realtime, admin CRUD, ban/unban, 403 guard
bun scripts/smoke-streak.ts   # simulasi 2+ siklus 7 hari: eskalasi 5 → 6 → 7 Xoin, siklus selesai, bolos 1 hari reset ke 5 Xoin tanpa mengurangi saldo, cap 200%
```

Test dijalankan terhadap DB nyata (membuat user `smoke_*` dan membersihkan user simulasi streak). Hasil verifikasi terakhir: seluruh pemeriksaan lulus; build produksi berhasil; landing & admin dashboard dicek di Chromium headless tanpa console error.

## 9. Catatan Keamanan

- Password: **scrypt** (`N=16384,r=8,p=1`) + salt acak; verifikasi constant-time. Sesi: cookie `HttpOnly` + `SameSite=Lax` + HMAC-SHA256 (`APP_SECRET`), `Secure` di produksi, `session_version` untuk revoke saat ganti password.
- Mutasi API dengan header `Origin` lintas host ditolak (lapisan CSRF sederhana). Request JSON dibatasi ukuran; `maxRequestBodySize` server 16 MB untuk 3 gambar 2 MB + overhead multipart.
- Nama file upload disanitasi + nama acak; hanya path di bawah `UPLOAD_DIR` yang disajikan (path traversal ditolak). API key Pterodactyl tidak pernah dikirim ke frontend (hanya hint `ptla_xx…xxxx` ke admin).
- Tidak ada rate-limit berbasis memori untuk login/registrasi (bisa ditambahkan di depan bila perlu).

## 10. Batasan & Transparansi Layanan

Free Hosting by Zapplink adalah layanan **gratis seumur hidup** tanpa SLA. Data bisa hilang, layanan bisa terputus, server bisa dihapus. User bertanggung jawab atas backup proyeknya sendiri. Hal ini dijelaskan di `/tos`, `/privacy`, footer landing, dan halaman legal lain dalam dua bahasa.
