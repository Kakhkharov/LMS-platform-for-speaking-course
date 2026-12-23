// Talaba hisoblari: telefon formati, bir martalik parol va FREE -> VIP o'tkazish.
const bcrypt = require('bcryptjs');

function getStrongPasswordError(password) {
  const p = String(password || '');
  if (p !== p.trim()) return "Yangi parol bo'sh joy bilan boshlanmasligi yoki tugamasligi kerak.";
  if (p.length < 8) return "Yangi parol kamida 8 ta belgidan iborat bo'lishi kerak.";
  if (!/\p{Ll}/u.test(p)) return "Yangi parolda kamida bitta kichik harf bo'lishi kerak.";
  if (!/\p{Lu}/u.test(p)) return "Yangi parolda kamida bitta katta harf bo'lishi kerak.";
  if (!/\d/.test(p)) return "Yangi parolda kamida bitta raqam bo'lishi kerak.";
  return null;
}

function getOneTimePasswordError(password) {
  const p = String(password || '').trim();
  if (p.length < 6) return "Bir martalik parol kamida 6 ta belgidan iborat bo'lishi kerak.";
  if (/\s/.test(p)) return "Bir martalik parolda bo'sh joy bo'lmasligi kerak.";
  return null;
}

// "+998 90 123 45 67" ko'rinishiga keltiradi; O'zbekiston raqami bo'lmasa null.
function normalizeUzPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('998') ? digits.slice(3) : digits;
  if (local.length !== 9) return null;
  return `+998 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5, 7)} ${local.slice(7)}`;
}

function isPasswordMatch(input, hash) {
  const raw = String(input || '');
  const clean = raw.trim();
  if (!raw || !hash) return false;
  if (bcrypt.compareSync(raw, hash)) return true;
  if (clean !== raw && bcrypt.compareSync(clean, hash)) return true;
  return /^pr-\d+$/i.test(clean) && bcrypt.compareSync(clean.toUpperCase(), hash);
}

function parseFutureDeadline(value) {
  const date = value ? new Date(value) : null;
  if (!date || isNaN(date.getTime())) return { error: 'Tugash muddatini tanlang.' };
  if (date <= new Date()) return { error: "Tugash muddati bugundan keyingi sana bo'lishi kerak." };
  return { date };
}

// Talaba o'z parolini o'rnatgan bo'lsa personalPasswordAt yoziladi. Bir martalik parol berilganda yozuv
// yangidan yaratiladi va bu belgi yo'qoladi. Belgisi yo'q eski talabalar ham parol o'rnatishi shart.
function createPasswordState({ readLandingDB, writeLandingDB }) {
  function save(userId, buildEntry) {
    try {
      const dbData = readLandingDB();
      const key = String(userId);
      dbData.oneTimePasswordUsers = {
        ...dbData.oneTimePasswordUsers,
        [key]: buildEntry(dbData.oneTimePasswordUsers?.[key], new Date().toISOString())
      };
      writeLandingDB(dbData);
    } catch (e) {
      console.error('Parol holatini saqlashda xatolik:', e);
    }
  }
  return {
    hasPersonalPassword(userId) {
      try {
        return Boolean(readLandingDB()?.oneTimePasswordUsers?.[String(userId)]?.personalPasswordAt);
      } catch (e) {
        return true;
      }
    },
    markPersonalPasswordSet: (userId) => save(userId, (prev, now) => ({
      ...prev, active: false, clearedAt: now, personalPasswordAt: now
    })),
    markOneTimePasswordIssued: (userId) => save(userId, (prev, now) => ({ active: true, issuedAt: now }))
  };
}

// Kurs, muddat va admin yozgan bir martalik parol birga saqlanadi, shunda VIP talaba darhol kira oladi.
function createVipUpgrade({ db, readLandingDB, writeLandingDB, sendNotificationToUser, sendStudentCredentials, broadcastToDashboard }) {
  return async function upgradeStudentToVip({ user, name, courseTitle, deadline, oneTimePassword, loginUrl }) {
    const fail = (error) => ({ status: 400, body: { error } });
    if (user.status === 'Chetlashtirilgan') {
      return fail("Talaba chetlashtirilgan. Avval uni «Yangi Talaba» orqali qayta qo'shing.");
    }
    const passwordError = getOneTimePasswordError(oneTimePassword);
    if (passwordError) return fail(passwordError);
    const { date, error: deadlineError } = parseFutureDeadline(deadline);
    if (deadlineError) return fail(deadlineError);
    const cleanCourse = String(courseTitle || '').trim();
    const course = cleanCourse && await db.prisma.course.findFirst({
      where: { title: { equals: cleanCourse, mode: 'insensitive' } }
    });
    if (!course) return fail('Kursni tanlang.');

    const password = String(oneTimePassword).trim();
    const enrolled = await db.prisma.userCourse.findFirst({ where: { userId: user.id, courseId: course.id } });
    if (!enrolled) await db.prisma.userCourse.create({ data: { userId: user.id, courseId: course.id } });
    const saved = await db.prisma.user.update({
      where: { id: user.id },
      data: {
        name: String(name || '').trim() || user.name,
        password: await bcrypt.hash(password, 10),
        course: course.title,
        deadline: date,
        status: 'Online'
      }
    });

    const dbData = readLandingDB();
    dbData.studentTariffs = { ...dbData.studentTariffs, [user.id]: 'VIP' };
    dbData.oneTimePasswordUsers = {
      ...dbData.oneTimePasswordUsers,
      [user.id]: { active: true, issuedAt: new Date().toISOString(), loginUrl }
    };
    writeLandingDB(dbData);

    await sendNotificationToUser(
      user.id,
      "VIP tarifiga o'tdingiz",
      `"${course.title}" kursi siz uchun ochildi. Admin bergan bir martalik parol bilan kiring.`
    );
    let mailRes = null;
    try {
      mailRes = await sendStudentCredentials(saved.email, saved.name, password, loginUrl, { tariff: 'VIP', course: course.title });
    } catch (err) {
      console.error('[STUDENT] VIP parolini emailga yuborishda xatolik:', err);
    }
    broadcastToDashboard('student_tariff_update', { userId: user.id, tariff: 'VIP' });
    broadcastToDashboard('progress_update', { source: 'student_tariff_updated', userId: user.id, tariff: 'VIP' });

    return {
      status: 200,
      body: {
        success: true,
        userId: user.id,
        tariff: 'VIP',
        student: {
          id: saved.id, name: saved.name, email: saved.email, course: saved.course,
          tariff: 'VIP', status: saved.status, avatar: saved.avatar, deadline: saved.deadline
        },
        oneTimePassword: password,
        isOneTimePassword: true,
        loginUrl,
        emailSent: Boolean(mailRes?.sent),
        bannerAttached: Boolean(mailRes?.bannerAttached),
        mailError: mailRes?.error || null
      }
    };
  };
}

module.exports = {
  getStrongPasswordError,
  getOneTimePasswordError,
  normalizeUzPhone,
  isPasswordMatch,
  parseFutureDeadline,
  createPasswordState,
  createVipUpgrade
};
