# S3 ga o'tish — deploy qo'llanmasi

**Muhim:** Railway'da Volume yo'q. Serverdagi `db.json` va `uploads/` faqat ishlab turgan konteyner ichida.
Har qanday deploy yoki restart ularni o'chiradi. Shuning uchun tartib aynan shunday bo'lishi kerak.

Saqlash joyi: Timeweb Cloud S3 (`s3.twcstorage.ru`, region `ru-1`).
Bucket ichida: `uploads/<fayl>` — fayllar, `db/db.json` — ma'lumotlar, `db/backups/` — avtomatik zaxiralar.

## 0. Tayyorgarlik (bajarilgan)
- [x] S3 ulanishi tekshirildi (`node scripts/migrate-to-s3.js check`)
- [x] Serverdan to'liq zaxira: `backup-railway-2026-12-17/` (db.json + uploads, SHA-256 bilan tekshirilgan)

## 1. Deploy oldidan (kam foydalanuvchi bo'lgan vaqtda, ~15 daq)
Zaxira olingandan keyin studentlar yuborgan yangi homework'lar ham ko'chishi uchun oxirgi sinxronlash:

1. Oxirgi zaxirani yangilash (faqat yangi fayllar yuklanadi) — Claude bajaradi.
2. S3 ga ko'chirish:
   ```
   cd mathscore-backend
   node scripts/migrate-to-s3.js uploads ../backup-railway-2026-12-17/uploads
   node scripts/migrate-to-s3.js db ../backup-railway-2026-12-17/db.json
   node scripts/migrate-to-s3.js verify ../backup-railway-2026-12-17/uploads ../backup-railway-2026-12-17/db.json
   ```
   `TEKSHIRUV: OK` chiqmaguncha keyingi qadamga o'tilmaydi.

## 2. Railway sozlamalari
Railway > marvelous-nourishment > Variables ga qo'shing (qiymatlar `mathscore-backend/.env` dagi bilan bir xil):
```
S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY,
S3_REGION=ru-1, S3_ENDPOINT=https://s3.twcstorage.ru, S3_FORCE_PATH_STYLE=true
```
`S3_DB_SEED_FROM_LOCAL` ni **qo'shmang** (konteynerdagi db.json eski, git'dagi nusxa).

## 3. Deploy (foydalanuvchi buyrug'i bilan)
Kodni push qiling → Railway yangi versiyani ishga tushiradi.
Logda quyidagi qator chiqishi kerak:
`[storage] db.json S3 dan yuklandi: s3://.../db/db.json`

Agar `S3 da db/db.json topilmadi` chiqsa — server ataylab to'xtaydi (bo'sh baza bilan ishlamaydi). 1-bosqichni qayta tekshiring.

## 4. Deploy'dan keyin tekshirish
- Admin panel: homework'lar (27 ta) va javoblar ko'rinadimi
- Challenge'lar (29 ta) va javoblari
- Eski rasm/audio havolalari ochiladimi
- Student yangi homework yuboradi → admin panelda ko'rinadi → fayl S3 da (`uploads/`)

## Orqaga qaytish (rollback)
Railway'da oldingi deployment'ni "Redeploy" qiling va S3_* o'zgaruvchilarni olib tashlang.
Ma'lumotlar yo'qolmaydi: hammasi `backup-railway-2026-12-17/` va S3 da turibdi.
