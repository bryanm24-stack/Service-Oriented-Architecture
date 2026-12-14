# Subscription kuota AI

Subscription memakai katalog paket token yang sudah ada sebagai pilihan kuota bulanan. Pembelian sekali tetap tersedia dan saldonya tidak kedaluwarsa. Kuota subscription dicatat terpisah per periode, digunakan sebelum saldo sekali beli, dan sisa kuota periode yang berakhir dihapus dari wallet serta dicatat sebagai `expire` pada ledger.

## Aktifkan di aplikasi

1. Pastikan migrasi terbaru selesai dengan `cd js; npm run db:migrate`.
2. Pada akun Midtrans untuk environment yang dipakai, aktifkan fitur Subscription/Recurring dan One Click kartu kredit. Credential server backend tetap disimpan di `js/.env`; jangan memasukkan credential maupun token kartu di frontend.
3. Pastikan server dapat diakses melalui HTTPS publik. Atur `MIDTRANS_NOTIFICATION_URL` ke endpoint `https://<domain>/api/v1/payments/midtrans/notifications`, dan isi **Recurring Notification URL** pada Dashboard Midtrans dengan endpoint yang sama. Snap memakai URL tersebut untuk notifikasi pembayaran awal; dashboard mengirim notifikasi siklus berikutnya.
4. Buka **AI & Token → Paket token**, lalu pilih **Langganan …/bulan**. Pembayaran pertama memakai Snap dan dibatasi ke kartu kredit. Setelah verifikasi Status API, backend menyimpan status lunas, kuota pertama dan ledger dalam satu transaksi database. Selanjutnya server mendaftarkan perpanjangan dengan token kartu dari Midtrans. Hanya konfirmasi provider yang mengaktifkan perpanjangan.
5. Untuk berhenti, pilih **Batalkan perpanjangan otomatis**. Kuota yang telah diberikan tetap dapat dipakai sampai periode berakhir. Pembatalan dikonfirmasi ke API Midtrans sebelum status lokal diubah.

Subscription hanya menerima harga Rupiah bulat karena API recurring Midtrans menerima amount tanpa sen. Paket dengan harga pecahan sen tetap dapat dibeli sekali.

## Memeriksa status

- **Menunggu pembayaran** membuka kembali order yang sama melalui **Lihat order awal**. **Batalkan order awal** tersedia selama checkout belum dikirim ke Midtrans.
- **Aktif** menandakan perpanjangan telah dikonfirmasi. **Dibatalkan** menghentikan perpanjangan. Sisa kuota berakhir pada tanggal yang tertera dalam WIB. Periode yang kedaluwarsa tampil sebagai `past_due` jika tagihan berikutnya belum terkonfirmasi.
- **Perlu ditinjau** meminta operator memeriksa dashboard merchant, termasuk bila proses aktivasi terputus selama lebih dari lima menit. Aplikasi menahan pendaftaran baru untuk mencegah dua tagihan. Tindak lanjut kasus ambigu dilakukan manual.
- Status di **Administrator → Kelola pengguna** berasal dari catatan terakhir aplikasi. Blokir akun hanya menghentikan akses. Status langganan AI ada di `/api/v1/ai-subscription`. Endpoint lama `/users/:id/subscription-status` membaca pemetaan transaksi tunggal. Kuota bulanan terpisah dari tier pembatasan API.

## Keamanan dan pemulihan

- Harga, kuota, identitas pemilik, jadwal dan siklus ditentukan server dari snapshot DB. Endpoint pelanggan hanya menerima ID paket dan `Idempotency-Key`.
- Token kartu tidak disimpan di database atau dikirim ke browser. Pembayaran awal dan tagihan recurring diverifikasi lagi melalui Midtrans Core API sebelum kredit kuota.
- Notifikasi recurring dipasangkan ke nama dan ID subscription Midtrans yang tersimpan, lalu transaksi, nominal, mata uang, status settlement/capture, dan pola order provider diverifikasi. Kunci event unik mencegah kredit ganda.
- Jika pembayaran awal sukses tetapi pembuatan subscription provider gagal atau tidak dapat dipastikan, kuota periode pertama tetap diberikan dan status menjadi **needs review**. Perpanjangan otomatis tidak dianggap aktif; operator harus memeriksa merchant dashboard sebelum menyelesaikan status itu.
- Kegagalan tagihan berikutnya tidak memberi kuota baru. Kuota periode sebelumnya berakhir sesuai tanggal periodenya. Refund/chargeback memerlukan pemeriksaan dan subscription yang dikenali akan diminta berhenti.
- Sandbox dan integrasi provider tidak bisa dibuktikan hanya dengan tes lokal. Untuk transaksi sungguhan, gunakan HTTPS, credential produksi, kanal yang diaktifkan Midtrans, dan uji end-to-end dengan persetujuan merchant.

API internal (semua memakai JWT kecuali notifikasi provider):

| Method | Path | Fungsi |
|---|---|---|
| POST | `/api/v1/ai-subscription` | Membuat order awal dengan header `Idempotency-Key` |
| GET | `/api/v1/ai-subscription` | Membaca subscription akun sendiri |
| POST | `/api/v1/ai-subscription/cancel` | Kirim `{}` untuk menghentikan perpanjangan atau `{"pending_order_id":"SOA-…"}` untuk membatalkan order awal lokal |
| POST | `/api/v1/payments/midtrans/notifications` | Notifikasi pembayaran awal dan recurring |

## Verifikasi lokal 14 Desember 2026

Uji HTTP dengan MariaDB 11.8 dan respons Midtrans simulasi di `js/tests/admin-subscription.test.js` mencakup hak admin, pencabutan sesi, pembatalan order lokal, nominal salah dan kegagalan ledger. Saat penulisan ledger gagal, saldo tetap 0 dan order tetap pending. Tiga verifikasi paralel menghasilkan satu kredit 1.000 token. Setelah masa berlaku disimulasikan berakhir, saldo menjadi 0. Dua notifikasi perpanjangan serentak mengembalikan saldo ke 1.000. Replay lama mempertahankan saldo dan tanggal. Pembatalan mempertahankan kuota sampai akhir periode.

Di Chromium, pengecekan memakai Laravel, Express dan database lokal. Tampilan admin diuji pada 360, 768 dan 1440 piksel. Alur pengguna mencakup order awal, saldo setelah verifikasi otomatis dan pembatalan. Transaksi kartu di Sandbox Midtrans dan pengiriman webhook ke HTTPS publik belum diuji.

Jalankan tes dari folder `js` di PowerShell dengan MySQL pengujian. Atur `TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_USER` dan `TEST_DB_PASSWORD` sesuai koneksi. Tes membuat dan membersihkan database sementara.

```powershell
$env:RUN_MYSQL_TESTS = "1"
node --test tests/admin-subscription.test.js
npm run test:ai-wallet
node --test tests/midtrans.test.js
```

Tes database membutuhkan MySQL pengujian dan `RUN_MYSQL_TESTS=1`. Tes adapter Midtrans menggunakan respons simulasi, bukan credential atau transaksi sungguhan.
