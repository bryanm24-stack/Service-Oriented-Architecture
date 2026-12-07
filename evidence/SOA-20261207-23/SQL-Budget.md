## Bukti aktual SQL Budget: pemeriksaan N+1

Waktu eksekusi (UTC): 2026-12-07T10:55:10.164Z

| Pemeriksaan | Hasil |
|---|---|
| Endpoint | GET /api/v1/budgets?user_id=2 |
| HTTP | 200 |
| Database | MySQL Community Server - GPL 8.4.7 |
| Budget dalam respons | 3 |
| Alokasi kategori dalam respons | 6 |
| SELECT bisnis Budget | 1 |
| SELECT autentikasi tetap (User/session) | 2 |
| Total SELECT selama GET | 3 |
| Pivot pada respons | categories[].Budget_categories.allocated_amount |

SQL berikut direkam oleh logger Sequelize saat endpoint dijalankan; bukan SQL contoh atau hasil query generator.

```sql
SELECT `Budget`.`budget_id`, `Budget`.`user_id`, `Budget`.`month`, `Budget`.`year`, `Budget`.`createdAt`, `Budget`.`updatedAt`, `categories`.`id` AS `categories.id`, `categories`.`name` AS `categories.name`, `categories`.`icon` AS `categories.icon`, `categories->Budget_categories`.`id` AS `categories.Budget_categories.id`, `categories->Budget_categories`.`allocated_amount` AS `categories.Budget_categories.allocated_amount` FROM `budget` AS `Budget` LEFT OUTER JOIN ( `budget_categories` AS `categories->Budget_categories` INNER JOIN `categories` AS `categories` ON `categories`.`id` = `categories->Budget_categories`.`category_id`) ON `Budget`.`budget_id` = `categories->Budget_categories`.`budget_id` WHERE `Budget`.`user_id` = 2 ORDER BY `Budget`.`budget_id` ASC;
```

Pada request ini, Budget, Category, dan pivot diambil dalam satu SELECT JOIN. Tidak tercatat SELECT tambahan per Budget atau per kategori; query autentikasi tetap dihitung terpisah.
Pemeriksaan ini berlaku untuk endpoint dan data pada eksekusi di atas, bukan jaminan untuk seluruh endpoint.

Isi baris respons dan kredensial tidak dimasukkan ke laporan.
