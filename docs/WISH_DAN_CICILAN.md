# Wish, tabungan dan cicilan

## Tunai: tabung dahulu, beli kemudian

1. Buat rencana tunai dan harga target, misalnya laptop Rp6.000.000.
2. Catat setoran saat benar-benar mengalokasikan dana: Rp1.000.000, Rp750.000, dan seterusnya. Tidak ada batas satu setoran. Progres dan riwayat langsung berubah.
3. Setoran/penarikan adalah catatan pengalokasian dana; bukan transfer bank atau pemasukan/pengeluaran baru. Dashboard keuangan tidak bertambah atau berkurang akibat alokasi.
4. Ketika dana mencukupi, pilih **Konfirmasi sudah dibeli** setelah pembelian benar-benar dilakukan. Isi harga aktual; satu pengeluaran dibuat sebesar harga aktual dan rencana ditutup.
5. Jika harga turun, Anda boleh mengonfirmasi harga lebih rendah dari target melalui opsi Harga barang turun. Tabungan harus tetap mencukupi harga aktual. Selisih alokasi dilepas; tidak menjadi pemasukan baru.
6. Jika harga aktual naik, tambahkan tabungan lebih dahulu. Penarikan alokasi tidak boleh melebihi tabungan. Tarik alokasi sebelum mengarsipkan rencana yang belum dibeli.

Pembelian historis tetap tersimpan. Setelah pembelian dikonfirmasi, penambahan/penarikan tabungan rencana ditutup. API mengunci rencana dalam transaksi database dan memakai Idempotency-Key untuk mencegah pencatatan ganda.

## Memilih cicilan

| Pilihan | Kapan digunakan | Perilaku angsuran |
| --- | --- | --- |
| Flat, 0% | Pembelian tanpa bunga | Pokok dibagi rata |
| Flat | Perjanjian menghitung bunga dari pokok awal | Nominal relatif tetap |
| Efektif | Bunga dihitung dari sisa pinjaman dan pokok dibagi rata | Angsuran turun |
| Anuitas | Perjanjian menetapkan total angsuran relatif tetap | Porsi bunga turun; porsi pokok naik |
| Sesuai tagihan | Nominal aktual sudah diketahui atau bunganya berubah | Isi pokok/bunga dan tanggal per periode |

Untuk mode otomatis, suku bunga yang dimasukkan adalah **nominal per tahun**. Suku bunga bulanan = persentase tahunan / 12; ini bukan input effective annual rate. Tenor tahun dikonversi ke bulan. Pratinjau menampilkan seluruh angsuran sebelum disimpan. Model ini tidak menambahkan biaya admin/asuransi/denda yang tidak diinput.

Contoh pokok Rp1.200, tenor 12 bulan, bunga nominal 12% per tahun:

| Metode | Angsuran pertama | Angsuran terakhir | Total bunga |
| --- | ---: | ---: | ---: |
| Flat | Rp112,00 | Rp112,00 | Rp144,00 |
| Efektif | Rp112,00 | Rp101,00 | Rp78,00 |
| Anuitas | Rp106,62 | Rp106,60 | Rp79,42 |

Semua perhitungan uang menggunakan satuan sen dan integer. Angsuran terakhir menyelesaikan sisa pokok akibat pembulatan. Perbandingan metode mengikuti penjelasan OJK: https://sikapiuangmu.ojk.go.id/FrontEnd/images/FileDownload/519_OJK%20MARET%202021-LOW.pdf

Bunga mengambang tidak diprediksi sebagai bunga tetap. Pilih Sesuai tagihan, susun jadwal, lalu sesuaikan nominal bunga pada periode yang belum dibayar ketika tagihan tersedia. Total pokok seluruh jadwal harus tepat harga dikurangi DP. Perubahan tanggal harus tetap berurutan. Periode paid dan transaksi yang telah dicatat tidak diubah. Perubahan harga/metode setelah pembayaran pada rencana non-flat ditolak; tagihan manual mendatang tetap dapat diperbarui.

## Endpoint tambahan

| Method | Endpoint | Payload |
| --- | --- | --- |
| POST | `/api/v1/wishes/:id/savings` | `{amount,direction:"deposit" atau "withdrawal",note?}`; header Idempotency-Key |
| POST | `/api/v1/wishes/:id/pay` | `{actual_amount}`; tabungan mencukupi; header Idempotency-Key |
| POST | `/api/v1/wishes/simulate` | Kontrak Wish ditambah interest_method dan manual_schedule opsional |
| PATCH | `/api/v1/wishes/:id/installments/:installmentId` | `{interest,due_date?}`; hanya jadwal manual belum dibayar |

GET daftar/detail Wish menyertakan savings, saved_amount, savings_remaining, savings_ready dan savings_closed. Tabel transaksi tetap satu-satunya sumber perhitungan pengeluaran aktual.
