# Monitoring Kegagalan Keypoint

Aplikasi pencatatan DCC untuk satu kejadian gagal kontrol SCADA per pengiriman formulir. Operator mencari keypoint, memilih perintah dan gejala, lalu menyimpan waktu kejadian dalam WIT. Kontrol lokal bisa dicatat setelah laporan awal. Status SCADA baru ditandai pulih setelah hasil uji dikonfirmasi. Daftar kejadian mendukung filter ULP, tanggal, status, dan ekspor CSV.

## Siapkan Supabase

1. Buat proyek Supabase khusus aplikasi internal ini. Buka **SQL Editor**, lalu jalankan [supabase/schema.sql](supabase/schema.sql) sekali pada proyek baru.
2. Jalankan `Seed_Keypoint_Merauke.sql` yang diserahkan terpisah. Seed tersebut diambil dari Data Acuan timeline SCADA dan berisi 142 keypoint. Simpan seed di penyimpanan internal.
3. Pada **Authentication → Users**, buat akun per operator. Nonaktifkan pendaftaran publik melalui pengaturan Authentication. Aktifkan setiap operator lewat SQL Editor dengan UUID dari Authentication. Gunakan nama untuk identifikasi pada riwayat kejadian.

   ```sql
   insert into public.operators (user_id, operator_name)
   values ('UUID-USER-DARI-AUTHENTICATION', 'Nama operator DCC');
   ```

   Untuk mencabut akses operasional, set `enabled = false` pada baris operator. Akses baca dan tulis memeriksa status ini pada setiap permintaan. RLS melindungi inventaris dan catatan. Kunci yang dikirim ke browser hanya **publishable key**.

## Deploy ke Vercel

1. Impor repo ini di **Add New → Project**. Pilih **Other** jika diminta memilih framework, dan pertahankan root project pada akar repo. Konfigurasi dalam `vercel.json` menyajikan folder `public` dan fungsi Node di `api/`.
2. Tambahkan `SUPABASE_URL` (URL proyek standar `https://<ref>.supabase.co`) dan `SUPABASE_PUBLISHABLE_KEY` (awalan `sb_publishable_`) di **Environment Variables**. Lihat [.env.example](.env.example) untuk bentuk variabel. Jangan gunakan service role key atau secret key.
3. Deploy, lalu uji login dengan satu akun operator, cari keypoint, dan lakukan uji penerimaan pada proyek Supabase pengujian sebelum membuka penggunaan operasional.

Jika Supabase belum dikonfigurasi, halaman menampilkan tombol demo. Demo hanya menampilkan aset contoh dan menyimpan catatan demo di browser. Setelah Supabase dikonfigurasi, aplikasi menggunakan inventaris dan catatan di Supabase.

## Uji lokal

```sh
npm test
npm run dev
```

Buka `http://127.0.0.1:4173` dan pilih demo. Waktu kejadian dan filter periode menggunakan Asia/Jayapura (UTC+9).
