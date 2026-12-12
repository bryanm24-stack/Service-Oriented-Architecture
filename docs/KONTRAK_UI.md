> Arsip versi sebelumnya. Kontrak dan panduan aktif: [SOA-20261214-29.md](SOA-20261214-29.md) dan [README final](../README.md). Fitur tips gratis, anggaran, Rekening & target sudah dihapus.

> Arsip milestone arus kas. Untuk endpoint, hak akses, dan halaman pada rilis 7 Desember 2026, gunakan [RANCANGAN.md](../RANCANGAN.md).

> Update SOA-20261106-05: halaman /app/token-bundles, /app/token-purchases serta /app/admin/token-bundles dan /app/admin/categories tersedia. DataTable, FormField dan StatusBadge Blade dipakai bersama; menu admin hanya untuk role admin yang diverifikasi API. Lihat [SOA-20261106-05.md](SOA-20261106-05.md) untuk status, kontrak dan batas pembayaran.

# Kontrak UI pada milestone arus kas

Tampilan aktif memakai Laravel + Blade, CSS/JS lokal dan satu `layouts/app.blade.php`. Login/register berbagi `layouts/auth.blade.php`; navbar/sidebar dan navigasi bawah mobile tetap bersama. Semua aset CSP self, tanpa inline script atau Tailwind CDN.

| Halaman | Data/perilaku |
|---|---|
| /login, /register | Form CSRF ke controller Laravel → API Node; error seluruh field |
| /app/dashboard | Satu period YYYY-MM untuk tiga kartu agregasi dan lima transaksi terbaru |
| /app/transactions | Filter server: search,type,kategori,start/end,sort; limit/offset dan total dari API |
| /app/transactions/create, /app/transactions/:id/edit | type income/expense, kategori, nominal rupiah, catatan; owner dari sesi |
| /anggaran, /anggaran/:id | Baca data Budget milik akun; summary expense saja |
| /kategori, /aplikasi | Kategori bersama dan pemasangan PWA |

Nominal tabel rata kanan. Label Pemasukan/Pengeluaran selalu berupa teks. Seluruh mutasi memakai POST/CSRF + method override Laravel, lalu redirect yang mengambil daftar/agregasi baru dari server. Dialog hapus wajib sebelum form hapus dikirim. Data kosong dan upstream gagal mempunyai tampilan jelas; tidak ada data demo yang disamarkan sebagai data aktual.

Kartu arus kas berbagi `partials/cash-flow`; daftar/tabel/kartu mobile berbagi `partials/expenses`. Ringkasan tidak dihitung dari halaman pagination. Dashboard lanjutan/grafik/kuota/tagihan tetap milestone Rafael; PIC menggunakan komponen bersama yang sudah tersedia. Wireframe React pada `frontend/` dan [draft lama](legacy/M1-KONTRAK_UI.md) adalah referensi historis.

Alur paket token aktif: katalog menampilkan harga/kuota dari server, POST purchase memakai idempotency key, lalu halaman status membuka Snap sandbox. Return URL hanya kembali ke riwayat; status dan saldo selalu dibaca ulang dari API. Pending menampilkan proses verifikasi, bukan sukses, dan refresh/replay tidak menggandakan order atau kredit. Refund/chargeback ditampilkan sebagai perlu ditinjau. Wireframe React pada `frontend/` dan [draft lama](legacy/M1-KONTRAK_UI.md) adalah referensi historis.


## SOA-20261118-09 — wallet dan analisis AI

| Halaman | Data/perilaku |
|---|---|
| /app/token-wallet | Saldo tersedia/ditahan/total, rekap input-output aktual per bulan, ledger kredit/debit/reserve/release dengan filter dan pagination, status proses/selesai/perlu pemeriksaan |
| /app/ai-analysis | Periode keuangan, pertanyaan, jawaban singkat/normal/rinci, konteks transaksi owner dari API, hasil AI aman sebagai teks ter-escape, token input/output aktual, saldo tersisa |

Laravel menyimpan API key aplikasi per sesi server; provider key hanya berada di environment Node. UI tidak menyediakan input saldo manual atau provider key. Saldo nol mengarah ke katalog paket. Hasil ambigu tidak otomatis dikirim ulang dan reservasi tetap ditahan sampai pemeriksaan.
