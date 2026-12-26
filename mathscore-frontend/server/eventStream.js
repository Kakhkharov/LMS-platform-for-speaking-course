// Jonli hodisalar oqimi (/api/system/stream). Admin hammasini oladi, talaba esa faqat o'ziga
// tegishli yoki umumiy signallarni: loglar, IP manzillar va boshqalarning ma'lumoti yuborilmaydi.
const MAX_CONNECTION_MS = 15 * 60 * 1000; // keyin mijoz qayta ulanadi va huquqi qayta tekshiriladi

const signal = () => ({});
const idOnly = (d) => ({ id: d?.id });
const ownOnly = (d, userId) => (d?.userId && String(d.userId) === userId ? d : null);
const battleOnly = (d, userId) =>
  ([d?.targetUserId, d?.challengerId, d?.opponentId].some((id) => id && String(id) === userId) ? { battleId: d.battleId } : null);

// Ro'yxatda yo'q hodisa talabaga umuman yuborilmaydi.
const STUDENT_EVENTS = {
  tasks_update: signal,
  challenge_update: signal,
  progress_update: signal,
  practise_update: signal,
  push_notification: signal,
  live_classes_update: signal,
  leaderboard_reset: signal,
  live_class_deleted: idOnly,
  course_deleted: idOnly,
  design_update: (d) => ({ preset: d?.preset }),
  notification: (d, userId) => ownOnly(d, userId) && { userId },
  student_tariff_update: ownOnly,
  gamification_update: (d, userId) => (d?.resetAll ? { resetAll: true } : ownOnly(d, userId)),
  support_chat_update: (d, userId) => (d?.studentId && String(d.studentId) === userId ? { studentId: userId } : null),
  battle_invite: battleOnly,
  battle_update: battleOnly
};

function getStudentEventData(type, data, userId) {
  const pick = Object.hasOwn(STUDENT_EVENTS, type) ? STUDENT_EVENTS[type] : null;
  return pick ? pick(data, String(userId)) : null;
}

function createEventStream() {
  const clients = new Set();

  // authenticateToken dan keyin ishlaydi: req.user bazadagi haqiqiy rol bilan keladi.
  function handler(req, res) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-store');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    const client = { res, userId: String(req.user.id), isAdmin: req.user.role === 'admin' };
    clients.add(client);
    const timer = setTimeout(() => res.end(), MAX_CONNECTION_MS);
    timer.unref?.();
    res.on('close', () => {
      clearTimeout(timer);
      clients.delete(client);
    });
  }

  function broadcast(type, data) {
    const timestamp = new Date().toISOString();
    for (const client of clients) {
      const payload = client.isAdmin ? data : getStudentEventData(type, data, client.userId);
      if (!client.isAdmin && payload === null) continue;
      client.res.write(`data: ${JSON.stringify({ type, data: payload, timestamp })}\n\n`);
    }
  }

  return { handler, broadcast };
}

module.exports = { createEventStream, getStudentEventData };
