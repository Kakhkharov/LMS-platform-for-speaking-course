#!/usr/bin/env node
// MathScore -> S3 migration tool. It only COPIES; it never deletes local files.
//
//   node scripts/migrate-to-s3.js check                 test the S3 connection (write/read/delete a probe object)
//   node scripts/migrate-to-s3.js uploads [dir]         copy every file from uploads/ (default ./uploads) to S3
//   node scripts/migrate-to-s3.js db [file] [--force]   copy db.json (default ./db.json) to S3
//   node scripts/migrate-to-s3.js verify [dir] [file]   compare local files / db.json with what is in S3
//
// Reads S3_* variables from the environment or mathscore-backend/.env.

const path = require('path');
const fs = require('fs');
try { require('dotenv').config({ path: path.join(__dirname, '..', '.env') }); } catch (e) {}
const s3 = require('../storage');

const MIME = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.heic': 'image/heic', '.heif': 'image/heif',
  '.pdf': 'application/pdf', '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.zip': 'application/zip',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.flac': 'audio/flac', '.opus': 'audio/opus', '.webm': 'video/webm', '.mp4': 'video/mp4', '.mov': 'video/quicktime'
};
const mimeOf = (name) => MIME[path.extname(name).toLowerCase()] || 'application/octet-stream';

function die(msg) { console.error('XATO: ' + msg); process.exit(1); }
function requireS3() {
  if (!s3.enabled) die('S3 sozlanmagan. .env ga S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY (va kerak bo\'lsa S3_ENDPOINT, S3_REGION) yozing.');
  const c = s3.config;
  console.log(`S3: bucket=${c.bucket} region=${c.region} endpoint=${c.endpoint || '(AWS)'} prefix="${c.prefix}"`);
}

function listLocalFiles(dir) {
  if (!fs.existsSync(dir)) die(`Papka topilmadi: ${dir}`);
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => ({ name: d.name, size: fs.statSync(path.join(dir, d.name)).size }));
}

async function check() {
  requireS3();
  const key = `${s3.config.prefix}_healthcheck/probe-${Date.now()}.txt`;
  const body = 'mathscore s3 probe ' + new Date().toISOString();
  await s3.putObject(key, body, 'text/plain');
  const got = await s3.getObject(key);
  const text = await got.Body.transformToString();
  await s3.deleteObject(key);
  if (text !== body) die('Yozilgan va o\'qilgan ma\'lumot mos emas!');
  const hasDb = await s3.headObject(s3.DB_KEY);
  console.log('OK: yozish, o\'qish, o\'chirish ishlayapti.');
  console.log(`db.json S3 da: ${hasDb ? `bor (${hasDb.ContentLength} bayt)` : 'hali yo\'q'}`);
}

async function migrateUploads(dir) {
  requireS3();
  const files = listLocalFiles(dir);
  const remote = new Map((await s3.listKeys(s3.uploadKey(''))).map((o) => [o.key, o.size]));
  let copied = 0, skipped = 0, failed = 0;
  for (const f of files) {
    const key = s3.uploadKey(f.name);
    if (remote.get(key) === f.size) { skipped++; continue; }
    try {
      await s3.uploadLocalFile(path.join(dir, f.name), f.name, mimeOf(f.name));
      copied++;
      console.log(`  + ${f.name} (${(f.size / 1024 / 1024).toFixed(2)} MB)`);
    } catch (e) {
      failed++;
      console.error(`  ! ${f.name}: ${e.message}`);
    }
  }
  console.log(`Fayllar: jami ${files.length}, ko'chirildi ${copied}, oldin bor edi ${skipped}, xato ${failed}`);
  if (failed) process.exit(2);
}

async function migrateDb(file, force) {
  requireS3();
  if (!fs.existsSync(file)) die(`Fayl topilmadi: ${file}`);
  const json = JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8')), null, 2); // validates JSON
  const existing = await s3.readDbJson();
  if (existing && !force) {
    die(`S3 da db.json allaqachon bor. Ustidan yozish uchun --force qo'shing (eski nusxa avval db/backups/ ga saqlanadi).`);
  }
  if (existing) {
    const k = await s3.backupDbJson(JSON.stringify(existing, null, 2), 'before-force');
    console.log(`Eski S3 nusxasi saqlandi: ${k}`);
  }
  await s3.writeDbJson(json);
  const k = await s3.backupDbJson(json, 'migration');
  console.log(`OK: db.json S3 ga yozildi (${json.length} bayt). Zaxira: ${k}`);
  summarizeDb(JSON.parse(json));
}

function summarizeDb(d) {
  const count = (v) => Array.isArray(v) ? v.length : (v && typeof v === 'object' ? Object.keys(v).length : 0);
  const tasks = Array.isArray(d.tasks) ? d.tasks : [];
  const taskSubs = tasks.reduce((n, t) => n + (Array.isArray(t.submissions) ? t.submissions.length : 0), 0);
  const chs = Array.isArray(d.challenges) ? d.challenges : [];
  const chSubs = chs.reduce((n, c) => n + count(c.submissions), 0);
  console.log(`  homework (tasks): ${tasks.length}, topshirilgan javoblar: ${taskSubs}`);
  console.log(`  challenges: ${chs.length}, challenge javoblari: ${chSubs}`);
  console.log(`  library: ${count(d.library)}, supportChats: ${count(d.supportChats)}, speakingChats: ${count(d.speakingChats)}, studentTariffs: ${count(d.studentTariffs)}`);
}

async function verify(dir, file) {
  requireS3();
  let ok = true;
  if (dir && fs.existsSync(dir)) {
    const remote = new Map((await s3.listKeys(s3.uploadKey(''))).map((o) => [o.key, o.size]));
    const missing = listLocalFiles(dir).filter((f) => remote.get(s3.uploadKey(f.name)) !== f.size);
    console.log(`Fayllar: S3 da ${remote.size} ta. Lokalda bor, S3 da yo'q yoki hajmi farq qiladi: ${missing.length}`);
    missing.slice(0, 20).forEach((f) => console.log('  - ' + f.name));
    if (missing.length) ok = false;
  }
  if (file && fs.existsSync(file)) {
    const local = JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8')));
    const remote = await s3.readDbJson();
    const same = remote && JSON.stringify(remote) === local;
    console.log(`db.json: ${same ? 'S3 dagi nusxa lokal fayl bilan bir xil' : 'FARQ BOR (yoki S3 da yo\'q)'}`);
    if (remote) { console.log('S3 dagi db.json:'); summarizeDb(remote); }
    if (!same) ok = false;
  }
  console.log(ok ? 'TEKSHIRUV: OK' : 'TEKSHIRUV: farqlar bor');
  if (!ok) process.exit(3);
}

(async () => {
  const [cmd, ...rest] = process.argv.slice(2);
  const args = rest.filter((a) => !a.startsWith('--'));
  const root = path.join(__dirname, '..');
  try {
    if (cmd === 'check') await check();
    else if (cmd === 'uploads') await migrateUploads(path.resolve(args[0] || path.join(root, 'uploads')));
    else if (cmd === 'db') await migrateDb(path.resolve(args[0] || path.join(root, 'db.json')), rest.includes('--force'));
    else if (cmd === 'verify') await verify(path.resolve(args[0] || path.join(root, 'uploads')), path.resolve(args[1] || path.join(root, 'db.json')));
    else {
      console.log('Foydalanish: node scripts/migrate-to-s3.js <check|uploads|db|verify> [...]');
      process.exit(1);
    }
  } catch (e) {
    die(e.message);
  }
})();
