// Jonli dars tugaganidan 3 kun o'tgach butunlay o'chadi: ro'yxatdan, bildirishnomalardan,
// S3 dagi asosiy fayldan va S3 dagi zaxira nusxalardan.
const LIVE_DURATION_MS = 3 * 60 * 60 * 1000; // Talaba paneli ham darsni boshlangach 3 soat "Jonli efirda" deydi
const KEEP_AFTER_END_MS = 3 * 24 * 60 * 60 * 1000;
const SWEEP_RETRY_MS = 10 * 60 * 1000;
const NOTICE_TITLE = 'Yangi Jonli Dars (Live Class)! 🔴';

// Sana "dd-mm-yyyy", vaqt "HH:mm", Toshkent vaqti (UTC+5). Noto'g'ri bo'lsa null.
function getStartMs(date, time) {
  const d = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(date || '').trim());
  const t = /^(\d{2}):(\d{2})$/.exec(String(time || '').trim());
  if (!d || !t || Number(t[1]) > 23 || Number(t[2]) > 59) return null;
  const day = new Date(Date.UTC(Number(d[3]), Number(d[2]) - 1, Number(d[1])));
  if (day.getUTCDate() !== Number(d[1]) || day.getUTCMonth() !== Number(d[2]) - 1) return null;
  return day.getTime() + ((Number(t[1]) - 5) * 60 + Number(t[2])) * 60 * 1000;
}

function getDeleteAtMs(cls) {
  const start = getStartMs(cls?.date, cls?.time);
  return start === null ? null : start + LIVE_DURATION_MS + KEEP_AFTER_END_MS;
}

// Sanasi o'qilmaydigan dars hech qachon avtomatik o'chirilmaydi.
function isExpired(cls, now = Date.now()) {
  const deleteAt = getDeleteAtMs(cls);
  return deleteAt !== null && now >= deleteAt;
}

function getScheduleError(date, time, now = Date.now()) {
  if (getStartMs(date, time) === null) return "Sana yoki vaqt noto'g'ri.";
  if (isExpired({ date, time }, now)) return "Bu sana o'tib ketgan. Dars vaqtini qayta tanlang.";
  return null;
}

const buildNotice = (cls) =>
  `"${cls.title}" jonli darsi rejalashtirildi. Boshlanish sanasi: ${cls.date}, vaqti: ${cls.time}. Havola: ${cls.platform === 'google-meet' ? 'Google Meet' : 'YouTube'}.`;

// Vaqt o'zgarganda birinchi xabar matni saqlanadi, keyin bildirishnomani aniq topib o'chirish uchun.
const reschedule = (cls, date, time) => ({ ...cls, notice: cls.notice || buildNotice(cls), date, time });

function createLiveClassCleaner({ db, s3, readLandingDB, writeLandingDB, flushLandingStore, broadcastToDashboard }) {
  let running = false;
  let needsSweep = true; // server qayta yonganda oldin chala qolgan tozalash tugatiladi
  let nextSweepAt = 0;

  const listOf = (data) => (Array.isArray(data?.liveClasses) ? data.liveClasses : []);

  async function removeExpired(now) {
    const expired = listOf(readLandingDB()).filter((c) => isExpired(c, now));
    if (!expired.length) return;
    for (const cls of expired) {
      await db.prisma.notification.deleteMany({ where: { title: NOTICE_TITLE, message: cls.notice || buildNotice(cls) } });
    }
    // Kutish paytida admin vaqtni uzaytirgan bo'lishi mumkin: ma'lumot qayta o'qiladi.
    const fresh = readLandingDB();
    const removed = listOf(fresh).filter((c) => isExpired(c, now));
    if (!removed.length) return;
    fresh.liveClasses = listOf(fresh).filter((c) => !isExpired(c, now));
    writeLandingDB(fresh);
    needsSweep = true;
    nextSweepAt = 0;
    removed.forEach((c) => broadcastToDashboard('live_class_deleted', { id: String(c.id) }));
    console.log(`[live-classes] Muddati tugagan ${removed.length} ta dars o'chirildi.`);
  }

  // Zaxira nusxalarda faqat liveClasses o'zgaradi, qolgan ma'lumotlarga tegilmaydi.
  async function sweepBackups(now) {
    await flushLandingStore();
    const active = new Set(listOf(readLandingDB()).map((c) => String(c.id)));
    const prefix = s3.DB_KEY.replace(/db\.json$/, 'backups/');
    for (const { key } of await s3.listKeys(prefix)) {
      if (!key.endsWith('.json')) continue;
      const data = await s3.readJson(key);
      const kept = listOf(data).filter((c) => active.has(String(c.id)) || !isExpired(c, now));
      if (kept.length === listOf(data).length) continue;
      data.liveClasses = kept;
      await s3.putObject(key, JSON.stringify(data, null, 2), 'application/json; charset=utf-8');
    }
  }

  return async function cleanLiveClasses(now = Date.now()) {
    if (running) return;
    running = true;
    try {
      await removeExpired(now);
      if (s3.enabled && needsSweep && now >= nextSweepAt) {
        nextSweepAt = now + SWEEP_RETRY_MS;
        await sweepBackups(now);
        needsSweep = false;
      }
    } catch (err) {
      console.error('[live-classes] Tozalashda xatolik, qayta urinib ko\'riladi:', err.message);
    } finally {
      running = false;
    }
  };
}

module.exports = {
  NOTICE_TITLE,
  getStartMs,
  getDeleteAtMs,
  isExpired,
  getScheduleError,
  buildNotice,
  reschedule,
  createLiveClassCleaner
};
