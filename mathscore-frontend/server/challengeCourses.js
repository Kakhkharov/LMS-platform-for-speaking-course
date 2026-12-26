// 30 Day Challenge kurslar bo'yicha: har bir kursning o'z 30 kuni bor.
// Kurs ko'rsatilmagan eski challenge'lar shu kursga tegishli (nomi o'zgarsa db.json'da saqlanadi).
const DEFAULT_LEGACY_COURSE = 'IELTS Speaking Masterclass';

const decode = (str) => String(str || '')
  .replace(/&#x27;|&#39;/g, "'")
  .replace(/&quot;/g, '"')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&')
  .trim();
const keyOf = (title) => decode(title).toLowerCase();
const isSameCourse = (a, b) => keyOf(a) === keyOf(b);

const getLegacyCourse = (dbData) => decode(dbData?.challengeLegacyCourse) || DEFAULT_LEGACY_COURSE;
const getChallengeCourse = (dbData, ch) => decode(ch?.course) || getLegacyCourse(dbData);

function getCourseChallenges(dbData, course) {
  return (Array.isArray(dbData?.challenges) ? dbData.challenges : [])
    .filter((ch) => isSameCourse(getChallengeCourse(dbData, ch), course))
    .sort((a, b) => Number(a.day) - Number(b.day));
}

// Talabaga haqiqatda biriktirilgan kurslar (takrorsiz).
function getAssignedCourses(student) {
  const titles = [
    ...(student?.userCourses || []).map((uc) => decode(uc.course?.title)),
    ...decode(student?.course).split(',').map((t) => t.trim())
  ].filter((t) => t && !['speaking practice (free)', 'kurs tayinlanmagan'].includes(t.toLowerCase()));
  return titles.filter((t, i) => titles.findIndex((x) => isSameCourse(x, t)) === i);
}

// Kursga biriktirilmagan talaba (masalan, qo'lda VIP qilingan) eski challenge'larni ko'rishda davom etadi.
function getStudentCourses(dbData, student) {
  const unique = getAssignedCourses(student);
  const legacy = getLegacyCourse(dbData);
  if (!student?.userCourses?.length && !unique.some((t) => isSameCourse(t, legacy))) unique.push(legacy);
  return unique;
}

const isStudentInCourse = (dbData, student, course) =>
  getStudentCourses(dbData, student).some((t) => isSameCourse(t, course));

// Jonli darslar: kursi yozilmagan eski darslar eski kursga tegishli. Talaba faqat o'z kursi darslarini
// ko'radi; eski kurs darslari boshqa kursga biriktirilgan talabaga hech qachon qo'shilmaydi.
const withLiveClassCourse = (dbData, cls) => ({ ...cls, course: decode(cls?.course) || getLegacyCourse(dbData) });

function isStudentInLiveCourse(dbData, student, course) {
  if (!student) return false;
  const assigned = getAssignedCourses(student);
  return (assigned.length ? assigned : [getLegacyCourse(dbData)]).some((t) => isSameCourse(t, course));
}

function getStudentLiveClasses(dbData, student) {
  return (Array.isArray(dbData?.liveClasses) ? dbData.liveClasses : [])
    .map((cls) => withLiveClassCourse(dbData, cls))
    .filter((cls) => isStudentInLiveCourse(dbData, student, cls.course));
}

// Qo'lda bo'yalgan kunlar kaliti: eski kurs uchun "5", boshqalari uchun "kurs nomi::5".
function overrideKey(dbData, course, day) {
  return isSameCourse(course, getLegacyCourse(dbData)) ? String(day) : `${keyOf(course)}::${day}`;
}

// Kun o'chirilganda shu kursdagi keyingi kunlarning bo'yalgan belgilari bittaga suriladi.
function shiftOverridesAfterDelete(dbData, course, deletedDay) {
  const all = dbData.challengeProgressOverrides;
  if (!all || typeof all !== 'object') return;
  const prefix = overrideKey(dbData, course, '');
  Object.entries(all).forEach(([uid, map]) => {
    if (!map || typeof map !== 'object') return;
    const next = {};
    Object.entries(map).forEach(([key, color]) => {
      const day = key.startsWith(prefix) ? Number(key.slice(prefix.length)) : NaN;
      if (!Number.isInteger(day) || day < deletedDay) next[key] = color;
      else if (day > deletedDay) next[`${prefix}${day - 1}`] = color;
    });
    all[uid] = next;
  });
}

// Kurs nomi o'zgarsa, uning challenge'lari, jonli darslari va belgilari yangi nomga o'tadi. O'zgarish bo'lsa true.
function renameCourse(dbData, oldTitle, newTitle) {
  if (!decode(oldTitle) || !decode(newTitle) || isSameCourse(oldTitle, newTitle)) return false;
  if (isSameCourse(getLegacyCourse(dbData), oldTitle)) {
    dbData.challengeLegacyCourse = decode(newTitle);
  } else {
    const from = `${keyOf(oldTitle)}::`;
    Object.values(dbData.challengeProgressOverrides || {}).forEach((map) => {
      Object.keys(map || {}).filter((k) => k.startsWith(from)).forEach((k) => {
        map[`${keyOf(newTitle)}::${k.slice(from.length)}`] = map[k];
        delete map[k];
      });
    });
  }
  [...(dbData.challenges || []), ...(dbData.liveClasses || [])].forEach((item) => {
    if (item.course && isSameCourse(item.course, oldTitle)) item.course = decode(newTitle);
  });
  return true;
}

module.exports = {
  decode,
  isSameCourse,
  getLegacyCourse,
  getChallengeCourse,
  getCourseChallenges,
  getStudentCourses,
  isStudentInCourse,
  withLiveClassCourse,
  isStudentInLiveCourse,
  getStudentLiveClasses,
  overrideKey,
  shiftOverridesAfterDelete,
  renameCourse
};
