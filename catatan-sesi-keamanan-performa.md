# Catatan Sesi: Unit Test, Keamanan, Performa & Hasab Keluarga

Periode: 24 Nov – 13 Des 2026. Commit terkait: `71a102f`, `4c7d86f`, `c7452a0`.

---

## 1. Fakta penting lingkungan

- **Deploy:** Vercel, region `sin1` (Singapura), `maxDuration: 30` (lihat `nuxt.config.ts`).
- **Database:** PostgreSQL hosting di Jakarta (`sumobase`), server dipakai bersama aplikasi lain (±183/600 koneksi).
- **⚠️ `DATABASE_URL` di `.env` lokal = database PRODUCTION.** Tes/manual write dari lokal langsung mengenai data asli. Sebaiknya buat database development terpisah.
- **Prisma 7** dengan driver adapter `@prisma/adapter-pg`; di serverless pool `max: 1`, `idleTimeoutMillis: 1000` (`server/utils/prisma.ts`).
- **Latensi sin1 → Jakarta** membuat setiap query mahal. Jangan menjalankan banyak query berurutan di dalam satu `prisma.$transaction` (batas default 5 detik, error `P2028`).
- **Log error production:** aplikasi tidak punya logging sendiri (tidak ada Sentry/tabel log). Error 500 tercatat di **Vercel → Logs** (retensi pendek: ±1 jam Hobby, ±1 hari Pro).
- **"Server Error" di UI:** h3/Nitro mengisi `statusMessage: "Server Error"` untuk SEMUA error (termasuk 400/403/404). Pesan sebenarnya ada di field `message`. Frontend harus menampilkan `err.data.message`.

## 2. Unit testing

- Framework: **Vitest** (`vitest.config.ts`, alias `~` ke root). Jalankan: `npm test` / `npm run test:watch`.
- `tests/setup.ts` menyediakan auto-import Nuxt/Nitro (`createError`, `getCookie`, `getHeader`, `defineEventHandler`, `readBody`, `setCookie`, `useRuntimeConfig`, `$fetch`, `ref`, `readonly`) sehingga test jalan tanpa build Nuxt (±1 detik).
- `tests/helpers.ts` → `mockEvent(headers, ip, body)`.
- Handler API diuji langsung dengan `vi.mock('~/server/utils/prisma')`.
- Cakupan (109 test): kalkulator hasab & keluarga, fit-gap, fallback analysis, auth/JWT semua audience, akses survey, validasi input survey, OTP send/verify, rate limiter, simpan figur keluarga, composables `useDebounce`/`useToast`.
- Belum dites: halaman Vue, integrasi DB sungguhan, AI/WA/PDF.

## 3. Model akses (setelah perbaikan keamanan)

Dipusatkan di `server/utils/surveyAccess.ts`:

| Pemanggil | Boleh lihat hasil/PDF | Boleh isi family assessment / kirim WA |
|---|---|---|
| Orang tua via `history_session` (login OTP, nomor terverifikasi) | semua survey milik nomornya | ya |
| `survey_session` (diberikan setelah submit survey, maks 5 survey terakhir di browser itu) | hanya survey di token | ya |
| Owner (`owner_session`) | semua | tidak |
| Mitra | hanya survey dari voucher miliknya (`voucher.partnerId`) | tidak |
| Sekolah | hanya siswanya dengan `consentGiven` | tidak |
| Publik | hanya `DEMO_RESULT_ID` | tidak |

Aturan lain yang berlaku:
- Submit survey **wajib kode voucher** (dicari berdasarkan kode, bukan id berurutan); kuota dipakai atomik.
- Sekolah divalidasi lewat **kode** + cek langganan & kapasitas di server.
- Data orang tua yang sudah ada **tidak ditimpa** dari form survey (nomor belum terverifikasi).
- OTP: maks 5 percobaan per kode (kolom `otp_codes.attempts`), cooldown kirim 60 detik per nomor, respons seragam untuk nomor tidak terdaftar.
- `requireMitraAuth` mengecek `partner.status === 'active'` di DB (suspend langsung berlaku).
- Endpoint `admin/*` wajib `requireAdmin` (Bearer `ADMIN_SECRET`).
- Kirim laporan via WA: cooldown 10 menit per survey.
- `recent-results` (publik, beranda) hanya mengirim nama depan anak.
- Env opsional: `SURVEY_JWT_SECRET` (fallback `JWT_SECRET`). Pastikan `DEMO_RESULT_ID` di-set di semua environment.

## 4. Insiden: "Server Error" saat simpan figur keluarga (production)

- Gejala: klik "Simpan & Lanjut" pada figur Kakek (pihak Ayah) → Server Error.
- Log Vercel: `P2028 – Transaction API error ... timeout 5000 ms, 5672 ms passed`.
- Penyebab: 30 `upsert` (1 per soal) dalam satu transaksi; setiap query bolak-balik sin1 → Jakarta.
- Perbaikan (`4c7d86f`): `deleteMany` + `createMany` + `update` = 3 query berapa pun jumlah jawaban.
- **Pelajaran:** hindari query per baris di dalam transaksi; gunakan operasi batch.

## 5. Fitur: status figur & "Tidak tahu" (`c7452a0`)

Latar: hasab tetap melekat pada figur yang sudah wafat; anak kandungnya (orang tua yang mengisi) bisa menjawab.

- Status figur: `alive` | `deceased` | `unknown` (kolom `family_figures.status`; `is_known` tetap disinkronkan = `status !== 'unknown'` untuk kompatibilitas).
  - **Sudah wafat** → tetap diisi dari ingatan/cerita keluarga, dihitung dengan bobot normal.
  - **Tidak dikenal** → dilewati, tidak dihitung.
- Jawaban **"Tidak tahu"** per soal = `family_answers.value` NULL, tidak dihitung.
- Skor dimensi dinormalisasi dari soal yang dijawab saja: `Σ(nilai×bobot) / Σ(5×bobot)` × 100. Hasil untuk pengisian lengkap identik dengan rumus lama.
- Soal Tarbiyah (D5) diawali "Saat membesarkan anak-anaknya, figur ini…" (pola asuh figur ke anaknya sendiri).
- AI menerima `deceasedFigures`: sebut dengan hormat ("almarhum"), gunakan kisah/warisannya, bukan target interaksi langsung.
- Endpoint `PUT /api/family-assessment/:id/figure/:role` menerima `{ status, answers: [{ questionId, value: 1–5 | null }] }`; klien lama `{ isKnown: false }` tetap didukung.
- Logika UI terduplikasi di `pages/survey.vue` dan `pages/family-survey/[surveyId].vue` — ubah keduanya.

## 6. Migrasi database

Jalankan `npx prisma migrate deploy` **sebelum** kode yang membutuhkannya ter-deploy.

| Migrasi | Isi | Status |
|---|---|---|
| `20261124000000_add_otp_attempts` | `otp_codes.attempts` | sudah diterapkan |
| `20261213000000_family_figure_status_and_unknown_answer` | `family_figures.status`, `family_answers.value` nullable, teks soal D5 | sudah diterapkan |

## 7. Backlog (hasil review 13 Des 2026, belum dikerjakan)

### Prioritas 1 — SELESAI (18 Des 2026)
- AI: anggaran waktu total `AI_TIMEOUT_MS` default 20 s (satu `AbortSignal` untuk semua percobaan), retry maks 1 hanya untuk error cepat (429/5xx), retry internal SDK OpenAI dimatikan. Berlaku juga untuk `admin/reenrich` (tetap sinkron, kini muat di 30 s).
- `submit.post.ts`: enrichment dibungkus `waitUntil` (`@vercel/functions`).
- Halaman hasil: polling backoff 3 s → 15 s, berhenti setelah 2 menit + tombol "Periksa lagi".
- `server/utils/prisma.ts`: `attachDatabasePool(pool)` + idle 5 s di serverless (pool tetap max 1).
- `/api/results/[id]`: `survey` memakai `select` (nama anak, nama orang tua, family assessment) — HP/email/responses tidak lagi dikirim.
- `requireSchoolAuth`: user, schoolId, role dibaca dari DB; user terhapus → 401, sekolah `expired` → 403.
- Security header global via `routeRules` di `nuxt.config.ts`.
- `$fetch` Fonnte & reCAPTCHA: `timeout: 8000`.

### Prioritas 2 — SELESAI (18 Des 2026)
- Migrasi `20261218000000_add_fk_and_query_indexes` (sudah diterapkan ke production): 13 index FK/query di schema Prisma, `otp_codes(phone)` → `(phone, created_at)`, hapus `idx_surveys_public_id_unique`. `prisma migrate diff` DB ↔ schema kosong.
- `surveys.post.ts`: transaksi Serializable dibungkus `retryOnWriteConflict` (`server/utils/txRetry.ts`, P2034, maks 3x).
- OTP send: cooldown dicek sebelum lookup parent dan kini diam (`{sent:true}`, bukan 429) → tidak bisa enumerasi; kirim lewat `sendWhatsAppMessage` (ada timeout).
- reCAPTCHA: fail-closed di production (503 bila `RECAPTCHA_SECRET_KEY` kosong), cek `hostname` vs `siteUrl` (www diabaikan).
- WA hasil keluarga: nama anak lewat `waSafeText` (buang tautan/format/baris baru, maks 40). Tidak dibatasi ke nomor terverifikasi karena tiap submit memakai voucher berbayar dan WA ini satu-satunya tautan kembali bagi orang tua.
- Validasi: `sekolah/siswa.get.ts` (kelasId, rumpun), `sekolah/kelas/index.post.ts` (nama ≤100, tingkat 1–12, tahun ≤10), `questionId` tak dikenal di simpan figur → 400.
- **Bug ditemukan & diperbaiki:** endpoint sekolah (`dashboard`, `analytics`, `kelas/[id]`, `siswa`) memilih field `dominantCategory` yang tidak ada → `PrismaClientValidationError` (500) setiap kali dibuka. Diganti `dominantHasab` di server & halaman sekolah.

### Prioritas 3 — saat pengguna bertambah
- Dashboard sekolah/mitra/owner: agregasi di DB (`groupBy`, `count FILTER`), paginasi, `take`.
- Cache `recent-results` (`routeRules` swr 300).
- `reports/[id]/pdf.get.ts` menulis DB pada setiap GET.
- Endpoint ganti password mitra/sekolah (kredensial dikirim plaintext via WA).
- Pisahkan `ADMIN_API_TOKEN` dari `ADMIN_SECRET` (password owner) + rate limit.

## 8. Risiko yang diterima / catatan lain

- Rate limiter per IP disimpan di memori dan memakai `x-forwarded-for` → best-effort saja; perlindungan OTP utama ada di DB.
- `npm audit`: sisa 3 high + 8 moderate dari paket Nuxt, hanya tertutup dengan upgrade ke Nuxt 4.
- **Dump database** `backups/db-backup-20260918-201540.dump` masih ada di riwayat git (commit `56815c0`) dan sudah ter-push ke GitHub. Bersihkan dengan `git filter-repo --path backups/ --invert-paths` + force-push; anggap data di dalamnya bocor.
- Voucher yang kuotanya habis tetap tampil berstatus "active" di dashboard owner (status ≠ sisa kuota) — dibiarkan sesuai keputusan.
- Survey bisa dibuka di perangkat lain hanya setelah login OTP di `/history`; halaman hasil menampilkan ajakan "Masuk dengan OTP" saat akses ditolak.
