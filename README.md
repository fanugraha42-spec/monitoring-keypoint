# Monitoring Kegagalan Keypoint

Beranda langsung terbuka untuk publik. Pengunjung bisa mencatat kejadian SCADA, mengedit kejadian, memperbarui tindak lanjut lokal, menandai pulih, dan mengekspor Excel (.xlsx). Periode dan waktu kejadian memakai WIT.

## Supabase

- **Proyek yang sudah punya tabel** — jalankan isi [supabase/no_login.sql](supabase/no_login.sql) di SQL Editor. Jalankan versi terbaru meskipun versi sebelumnya sudah dijalankan. Migrasi mempertahankan inventaris dan histori.
- **Proyek baru** — jalankan [supabase/schema.sql](supabase/schema.sql), lalu [supabase/no_login.sql](supabase/no_login.sql), lalu [supabase/edit_incidents.sql](supabase/edit_incidents.sql), lalu seed inventaris yang diserahkan terpisah.

- **Aktifkan edit kejadian** — jalankan [supabase/edit_incidents.sql](supabase/edit_incidents.sql) sekali di SQL Editor proyek produksi sebelum menerbitkan versi aplikasi ini.

Pengunjung publik dapat membaca data, membuat kejadian, mengedit isian, memperbarui kontrol lokal, dan menandai pulih. Penghapusan data dan perubahan struktur tabel tidak tersedia bagi pengunjung. Gunakan proyek Supabase khusus aplikasi ini dan hindari mencatat informasi pribadi atau rahasia pada catatan publik.

- **Petugas Catat** — jalankan [supabase/lock_incident_recorder.sql](supabase/lock_incident_recorder.sql) setelah migrasi edit. Nama petugas tersimpan saat pencatatan dan terkunci setelah disimpan.

## Vercel

Di **Project Settings → Environment Variables**, isi **Production** dengan URL proyek pada `SUPABASE_URL` dan kunci berawalan `sb_publishable_` pada `SUPABASE_PUBLISHABLE_KEY`. Simpan dan redeploy apabila nilainya berubah. Kode tidak memerlukan secret key, daftar IP, atau akun operator. Beranda memakai data contoh jika kedua variabel Supabase belum lengkap.

## Uji lokal

Jalankan `npm test` dan `npm run dev`, lalu buka `http://127.0.0.1:4173`.
