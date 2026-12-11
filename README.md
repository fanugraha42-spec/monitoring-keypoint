# Monitoring Kegagalan Keypoint

Beranda langsung terbuka tanpa akun operator. Aplikasi mencatat satu kejadian SCADA per formulir, menampilkan waktu WIT, dan mendukung tindak lanjut kontrol lokal, konfirmasi pulih, filter, dan ekspor CSV.

## Siapkan Supabase

- **Proyek yang sudah diimpor sebelumnya** — jalankan isi [supabase/no_login.sql](supabase/no_login.sql) melalui SQL Editor. Migrasi mempertahankan inventaris dan histori.
- **Proyek baru** — jalankan [supabase/schema.sql](supabase/schema.sql), lalu [supabase/no_login.sql](supabase/no_login.sql), lalu impor seed inventaris yang diserahkan terpisah.

Kejadian baru tercatat sebagai DCC tanpa identitas akun per operator. Supabase tetap membatasi akses database. API server hanya melayani permintaan data operasional dari IP publik yang diizinkan.

## Konfigurasi Vercel

Di **Project Settings → Environment Variables**, isi untuk **Production**:

| Nama | Nilai |
|---|---|
| `SUPABASE_URL` | URL proyek Supabase berakhiran `.supabase.co` |
| `SUPABASE_SECRET_KEY` | Kunci Supabase berawalan `sb_secret_`. Tambahkan sebagai **Secret**. |
| `DCC_ALLOWED_IPS` | IP publik jaringan DCC. Pisahkan dengan koma bila lebih dari satu. |

Variabel lama `SUPABASE_PUBLISHABLE_KEY` tidak dipakai pada versi ini. Simpan secret di Vercel. Pastikan koneksi dari jaringan DCC menggunakan IP yang terdaftar, lalu **Redeploy**. Jika menggunakan VPN, isi IP publik yang terlihat oleh Vercel. Saat konfigurasi belum lengkap, beranda menampilkan mode demo dengan aset contoh. Dari luar jaringan terdaftar, beranda bisa terbuka dan data operasional tetap dibatasi.

## Uji lokal

Jalankan `npm test` dan `npm run dev`. Buka `http://127.0.0.1:4173` untuk mencoba beranda dengan data contoh.
