# Monitoring Kegagalan Keypoint

Beranda langsung terbuka untuk publik. Pengunjung bisa mencatat kejadian SCADA, memperbarui tindak lanjut lokal, menandai pulih, dan mengekspor Excel (.xlsx). Periode dan waktu kejadian memakai WIT.

## Supabase

- **Proyek yang sudah punya tabel** — jalankan isi [supabase/no_login.sql](supabase/no_login.sql) di SQL Editor. Jalankan versi terbaru meskipun versi sebelumnya sudah dijalankan. Migrasi mempertahankan inventaris dan histori.
- **Proyek baru** — jalankan [supabase/schema.sql](supabase/schema.sql), lalu [supabase/no_login.sql](supabase/no_login.sql), lalu seed inventaris yang diserahkan terpisah.

Pengunjung publik dapat membaca data dan menjalankan tiga aksi pencatatan yang tersedia. Penghapusan data dan perubahan struktur tabel tidak tersedia bagi pengunjung. Gunakan proyek Supabase khusus aplikasi ini dan hindari mencatat informasi pribadi atau rahasia pada catatan publik.

## Vercel

Di **Project Settings → Environment Variables**, isi **Production** dengan URL proyek pada `SUPABASE_URL` dan kunci berawalan `sb_publishable_` pada `SUPABASE_PUBLISHABLE_KEY`. Simpan dan redeploy apabila nilainya berubah. Kode tidak memerlukan secret key, daftar IP, atau akun operator. Beranda memakai data contoh jika kedua variabel Supabase belum lengkap.

## Uji lokal

Jalankan `npm test` dan `npm run dev`, lalu buka `http://127.0.0.1:4173`.
