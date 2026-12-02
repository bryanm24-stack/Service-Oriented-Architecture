# Mengaktifkan Gemini untuk ProjectSOA

Paket ini menghubungkan **AI & Token → Analisis AI** ke Gemini Developer API. Pertanyaan memakai transaksi akun yang login. Kuota aplikasi dicatat melalui wallet dan ledger yang sudah tersedia.

Model bawaan **gemini-3.5-flash-lite** memiliki input dan output gratis pada Standard Free Tier menurut dokumentasi Google yang diperiksa 1 Desember 2026. Model tersebut juga direkomendasikan Google untuk project baru. Pemakaian mengikuti batas kapasitas dan model yang tersedia pada project Google milikmu. [Harga resmi](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite) · [Dokumentasi model](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite)

## 1. Buat API key Gemini

1. Buka [Google AI Studio API keys](https://aistudio.google.com/apikey), lalu masuk dengan akun Google.
2. Setujui persyaratan jika diminta. Klik **Create API key** dan pilih atau buat project, misalnya **ProjectSOA**. Jika sudah ada key bawaan yang bisa dipakai, salin key tersebut.
3. Periksa tier project di halaman **Projects** atau **Usage**. Untuk memakai kuota gratis, gunakan project dengan **Free Tier** yang tersedia di akunmu.
4. Salin key ke file konfigurasi pada langkah berikut. Simpan key di komputer yang menjalankan server Node.

AI Studio mengelola key dan project. Free tier menyediakan batas penggunaan sendiri. Google dapat memakai konten free tier untuk meningkatkan produknya. Gunakan data dummy saat mendemokan tugas. [Panduan key resmi](https://ai.google.dev/gemini-api/docs/api-key) · [Ketentuan harga](https://ai.google.dev/gemini-api/docs/pricing)

## 2. Pasang versi baru

1. Hentikan terminal JS API dan Laravel dengan **Ctrl+C** di masing-masing terminal. Aktifkan MySQL di Laragon.
2. Ekstrak **SOA_Gemini_Kenneth.zip** ke folder baru.
3. Salin **`js/.env` dan `laravel/.env` milik proyek lamamu** ke folder yang sama pada proyek baru agar koneksi database, JWT, Midtrans, serta APP_KEY mengikuti pengaturanmu.
4. Buka **`js/.env`** di VS Code. Atur tiga baris berikut. Nama variabel cukup muncul satu kali.

```dotenv
AI_PROVIDER=gemini
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
```

Tempel key lengkap dari AI Studio tepat setelah **`GEMINI_API_KEY=`**, lalu tekan **Ctrl+S**. Dengan `AI_PROVIDER=gemini`, backend membaca `GEMINI_API_KEY` dan `GEMINI_MODEL`. Tiga baris Gemini perlu ditambahkan juga jika kamu menyalin `.env` lama.

File `.env` bawaan di ZIP sudah memuat tiga baris tersebut dengan key kosong. Untuk instalasi pertama, isi juga konfigurasi MySQL dan jalankan `npm run auth:keys` dari folder `js`. Launcher membuat APP_KEY Laravel secara otomatis ketika masih kosong.

5. Dari folder utama proyek, jalankan migrasi sekali agar schema recurring mengikuti versi paket.

```powershell
cd js
npm run db:migrate
cd ..
.\RUN_SOA.bat
```

Migrasi ini menjalankan perubahan tambahan pada database pengembangan. Buat cadangan data kelompok sebelum upgrade.

Buka [ProjectSOA lokal](http://127.0.0.1:8000). Launcher sekarang menerima Node.js **24 atau lebih baru**, termasuk versi **25.2.1** pada screenshot. Node 24 adalah runtime yang dipakai saat pengujian kode. Pemeriksaan versi launcher memberi informasi untuk runtime lain dan melanjutkan persiapan. Berkas BAT perlu dijalankan di Windows/Laragon untuk verifikasi pada komputer pengguna.

## 3. Periksa key tanpa menyalin perintah panjang

Dari folder utama proyek:

```powershell
cd js
npm run ai:check
```

Perintah ini mengirim satu pertanyaan singkat *“Balas dengan kata OK”* ke Gemini. Perintah menampilkan provider, model, jawaban, dan hitungan token. Hasil **Koneksi berhasil** membuktikan server menerima key dan model pada saat pengujian. Permintaan ini memakai jatah Gemini milik project.

Jika nama model ditolak, lihat daftar model yang menerima generateContent:

```powershell
npm run ai:check -- --models
```

Periksa ketersediaan free tier model yang dipilih pada AI Studio. Ubah `GEMINI_MODEL`, simpan, lalu restart terminal JS API. Perintah daftar model memeriksa akses dan menampilkan halaman pertama hasil provider.

## 4. Coba melalui aplikasi

1. Login dan pilih **AI & Token → Analisis AI**.
2. Pilih bulan yang berisi transaksi contoh.
3. Pilih **Singkat** dan isi *“Berapa pengeluaran Internet saya pada periode ini?”*.
4. Klik **Analisis keuangan** satu kali.
5. Periksa jawaban, token input/output, serta **Kuota & pemakaian**.

Token SOA menjadi kuota internal aplikasi. Pemakaian free tier Gemini mengikuti jatah project Google. Untuk akun SOA yang saldo internalnya nol, alur paket token dan Midtrans sandbox yang sudah ada tetap menjadi cara menambah kuota pengembangan.

**Tips gratis** memakai perhitungan arus kas dan komitmen. Halaman **Analisis AI** menjalankan pertanyaan satu per satu dengan Gemini. Pemilihan provider berlaku pada analisis dan pencatatan pemakaiannya.

## 5. Arti pesan error

| Pesan | Langkah yang perlu dilakukan |
|---|---|
| Gemini belum dikonfigurasi | Isi `GEMINI_API_KEY` di `js/.env`, simpan, restart server JS. |
| API key Gemini tidak valid | Salin ulang key dari AI Studio dan periksa project key tersebut. |
| Gemini menolak key atau izin project | Periksa key aktif, izin Generative Language API dan pembatasan key di project Google. |
| Model Gemini tidak tersedia | Jalankan perintah daftar model, lalu pilih model yang tersedia dengan free tier pada projectmu. |
| Kuota atau batas permintaan Gemini tercapai | Lihat **Usage** di AI Studio dan tunggu batas kapasitas pulih sesuai keterangan provider. |
| Saldo token tidak mencukupi | Periksa wallet SOA di **Kuota & pemakaian**. |
| Hasil Gemini belum dapat dipastikan | Periksa status penggunaan. Permintaan yang sama dengan status perlu pemeriksaan tetap ditahan sampai rekonsiliasi. |

Penolakan pasti seperti key invalid dan kuota tercapai melepaskan reservasi SOA. Koneksi terputus atau respons server yang tidak pasti tetap dicatat untuk pemeriksaan agar pemakaian yang mungkin telah diproses provider dapat ditelusuri.

## Implementasi dan bukti pengujian

- `js/src/services/aiProvider.js` mengirim REST `generateContent` ke Google, memakai header `x-goog-api-key` dan mengubah metadata token Gemini ke format wallet yang sudah ada.
- `js/src/controllers/ai.js` tetap menjalankan verifikasi, reservasi, idempotensi, commit, release dan rekonsiliasi. Estimasi kini mencakup system instruction serta konteks, dengan batas output yang lebih sesuai untuk model Gemini.
- Input diambil dari `promptTokenCount`. Output SOA mencakup token jawaban dan thinking. Metadata thinking tersimpan terpisah untuk audit, dan hanya dijumlahkan satu kali. Contoh hasil simulasi adalah **100 input + 25 jawaban + 10 thinking = 135 token**, dengan sisa saldo dari 10.000 menjadi **9.865 token**.
- Retry dengan kunci permintaan yang sama mengembalikan jawaban yang tersimpan. Tes HTTP membuktikan jumlah panggilan ke provider tetap satu.
- Pesan error key invalid, model tidak tersedia, dan kuota kini dapat dibaca dari halaman aplikasi.
- `js/scripts/check-ai.js` menyediakan pemeriksaan koneksi singkat dan daftar model.
- `RUN_SOA.bat` melanjutkan persiapan pada Node 25.2.1 dan membuat APP_KEY ketika kosong.

Pemeriksaan koneksi Gemini dan alur HTTP aplikasi diuji memakai provider lokal simulasi. Pengujian akun Gemini sungguhan memerlukan key pribadi yang kamu isi sendiri. Paket tidak memuat key pribadi atau kredit provider.

Untuk mengulang tes adapter dan alur aplikasi:

```powershell
cd js
node --test tests/gemini.test.js
```

Suite menggunakan data pengguna, sesi, wallet dan provider simulasi. Suite ini memeriksa request native Gemini, penggunaan token, retry, otorisasi, key invalid, kuota tercapai, dan penanganan respons yang tidak pasti.
