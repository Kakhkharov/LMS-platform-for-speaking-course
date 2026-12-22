// FREE tarif uchun Telegram orqali kirish.
//
// Oqim:
//   1. Sayt formasi -> POST /api/auth/free/start  (ism, familiya, sharif, tug'ilgan yil, telefon)
//      Javobda requestId va bot havolasi (t.me/<bot>?start=<startToken>) qaytadi.
//   2. Talaba botda "Telefon raqamni yuborish" tugmasini bosadi. Telegram kontakti aynan
//      yuboruvchining o'ziniki bo'lsa va formadagi raqamga mos kelsa, bot bir martalik kod beradi.
//   3. Sayt -> POST /api/auth/free/verify (requestId, code) -> hisob yaratiladi / ochiladi.
//
// Sozlash (environment variables):
//   TELEGRAM_BOT_TOKEN     @BotFather bergan token (bo'lmasa bepul kirish vaqtincha o'chiq turadi)
//   TELEGRAM_WEBHOOK_BASE  ixtiyoriy, masalan https://api.example.uz (odatda RAILWAY_PUBLIC_DOMAIN yetarli)
//   TELEGRAM_API_BASE      ixtiyoriy, faqat testlar uchun

const crypto = require('crypto');

const BOT_NAME = 'Practise | Speaking with Azizbek';
const BOT_SHORT_DESCRIPTION = "Practise platformasiga bepul kirish uchun tasdiqlash kodi.";
const BOT_DESCRIPTION =
  "Practise platformasiga bepul kirish uchun tasdiqlash boti.\n\n" +
  "Start tugmasini bosing, telefon raqamingizni yuboring va bir martalik kodni oling.";
const FREE_EMAIL_DOMAIN = 'tg.practise.uz'; // haqiqiy pochta emas: bu manzillarga xat yuborilmaydi
const WEBHOOK_PATH = '/api/telegram/webhook';

const REQUEST_TTL_MS = 15 * 60 * 1000;
const CODE_TTL_MS = 5 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const MAX_CODES_PER_REQUEST = 5;
const MAX_PENDING = 20000;

const NAME_RE = /^\p{L}[\p{L}\p{M}'’‘ʻʼ`\- ]{1,49}$/u;

// "+998 90 123-45-67", "901234567", "998901234567" -> "998901234567"; noto'g'ri bo'lsa null
function normalizePhone(raw) {
  let digits = String(raw ?? '').replace(/\D/g, '').replace(/^00/, '');
  if (digits.length === 9) digits = `998${digits}`;
  if (digits.startsWith('998')) return digits.length === 12 ? digits : null;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

function validateFreeForm(body = {}, currentYear = new Date().getFullYear()) {
  const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
  const form = {
    firstName: clean(body.firstName),
    lastName: clean(body.lastName),
    middleName: clean(body.middleName),
    birthYear: Number(clean(body.birthYear)),
    phone: normalizePhone(body.phone)
  };
  const errors = {};
  if (!NAME_RE.test(form.firstName)) errors.firstName = "Ismingizni to'g'ri kiriting.";
  if (!NAME_RE.test(form.lastName)) errors.lastName = "Familiyangizni to'g'ri kiriting.";
  if (!NAME_RE.test(form.middleName)) errors.middleName = "Sharifingizni to'g'ri kiriting.";
  if (!Number.isInteger(form.birthYear) || form.birthYear < currentYear - 100 || form.birthYear > currentYear - 5) {
    errors.birthYear = "Tug'ilgan yilingizni to'g'ri kiriting (masalan, 2005).";
  }
  if (!form.phone) errors.phone = "Telefon raqamini to'g'ri kiriting (masalan, +998 90 123 45 67).";
  return { form, errors };
}

const isFreeTelegramEmail = (email) =>
  String(email || '').trim().toLowerCase().endsWith(`@${FREE_EMAIL_DOMAIN}`);

function createTelegramAuth({
  loginFreeStudent, // async (form + telegramId) -> { status, body }
  token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  apiBase = String(process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, ''),
  now = () => Date.now(),
  log = console
}) {
  const requests = new Map();      // requestId -> so'rov
  const byStartToken = new Map();  // startToken -> requestId
  const byChat = new Map();        // Telegram chat id -> requestId
  let botUsername = '';

  const webhookSecret = crypto.createHash('sha256').update(`practise-webhook:${token}`).digest('hex');

  async function api(method, payload = {}) {
    let data;
    try {
      const res = await fetch(`${apiBase}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000)
      });
      data = await res.json();
    } catch (err) {
      // Xato matnida token bo'lgan URL logga tushmasligi uchun faqat turi yoziladi.
      throw new Error(`Telegram ${method}: aloqa xatosi (${err.name})`);
    }
    if (!data?.ok) throw new Error(`Telegram ${method}: ${data?.description || 'xato'}`);
    return data.result;
  }

  // ---------- kutilayotgan so'rovlar ----------

  function drop(request) {
    requests.delete(request.id);
    byStartToken.delete(request.startToken);
    if (request.chatId && byChat.get(request.chatId) === request.id) byChat.delete(request.chatId);
  }

  function purge() {
    // Map qo'shilish tartibini saqlaydi va muddat hammada bir xil: eskilari doim boshida turadi.
    for (const request of requests.values()) {
      if (request.expiresAt > now() && requests.size < MAX_PENDING) break;
      drop(request);
    }
  }

  function getRequest(id) {
    const request = requests.get(id);
    if (!request) return null;
    if (request.expiresAt <= now()) {
      drop(request);
      return null;
    }
    return request;
  }

  function bindChat(chatId, request) {
    request.chatId = chatId;
    byChat.set(chatId, request.id);
  }

  function findForContact(chatId, phone) {
    const bound = getRequest(byChat.get(chatId));
    if (bound) return bound;
    // Bot havolasiz ochilgan bo'lsa: shu raqam bilan yuborilgan eng oxirgi forma.
    let latest = null;
    for (const request of requests.values()) {
      if (request.form.phone === phone && request.expiresAt > now()) latest = request;
    }
    return latest;
  }

  // ---------- bot xabarlari ----------

  const askContact = (chatId, text) => api('sendMessage', {
    chat_id: chatId,
    text,
    reply_markup: {
      keyboard: [[{ text: '📱 Telefon raqamni yuborish', request_contact: true }]],
      resize_keyboard: true,
      one_time_keyboard: true
    }
  });

  const say = (chatId, text, extra = {}) => api('sendMessage', {
    chat_id: chatId, text, reply_markup: { remove_keyboard: true }, ...extra
  });

  async function handleContact(chatId, message) {
    const contact = message.contact;
    if (!contact.user_id || contact.user_id !== message.from?.id) {
      return askContact(chatId, "Bu boshqa odamning kontakti. Pastdagi tugma orqali o'zingizning raqamingizni yuboring.");
    }
    const phone = normalizePhone(contact.phone_number);
    const request = findForContact(chatId, phone);
    if (!request) {
      return say(chatId, "Faol so'rov topilmadi yoki uning muddati tugagan. Saytda «Bepul foydalanish» formasini qaytadan to'ldiring.");
    }
    if (request.form.phone !== phone) {
      return say(chatId, "Bu raqam saytdagi formada yozilgan raqamga mos kelmadi. Saytga qaytib, Telegram'dagi raqamingizni kiriting va qayta urinib ko'ring.");
    }
    if (request.codesSent >= MAX_CODES_PER_REQUEST) {
      return say(chatId, "Kod juda ko'p marta so'raldi. Saytda formani qaytadan to'ldiring.");
    }

    bindChat(chatId, request);
    request.telegramId = String(message.from.id);
    request.code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    request.codeExpiresAt = now() + CODE_TTL_MS;
    request.codesSent += 1;
    return sendCode(chatId, request.code);
  }

  const sendCode = (chatId, code) => say(
    chatId,
    `Tasdiqlash kodingiz: <code>${code}</code>\n\nKodni saytga kiriting. U 5 daqiqa amal qiladi va faqat bir marta ishlaydi.\n\n⚠️ Kodni hech kimga bermang.\n\nYangi kod kerak bo'lsa, /start ni bosing.`,
    { parse_mode: 'HTML' }
  );

  async function handleUpdate(update) {
    const message = update?.message;
    if (!message || message.chat?.type !== 'private') return;
    const chatId = message.chat.id;

    if (message.contact) return handleContact(chatId, message);

    const start = /^\/start(?:\s+(\S+))?/.exec(message.text || '');
    if (start?.[1]) {
      const request = getRequest(byStartToken.get(start[1]));
      if (!request) {
        return say(chatId, "Havola muddati tugagan. Saytda «Bepul foydalanish» formasini qaytadan to'ldiring.");
      }
      bindChat(chatId, request);
    }
    return askContact(
      chatId,
      start
        ? "Assalomu alaykum! Practise platformasiga kirish kodini olish uchun pastdagi tugma orqali telefon raqamingizni yuboring."
        : "Raqamni yozib emas, pastdagi «Telefon raqamni yuborish» tugmasi orqali yuboring."
    );
  }

  // ---------- HTTP ----------

  async function handleWebhook(req, res) {
    const given = Buffer.from(String(req.get('x-telegram-bot-api-secret-token') || ''));
    const expected = Buffer.from(webhookSecret);
    if (!token || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
      return res.sendStatus(403);
    }
    try {
      await handleUpdate(req.body);
    } catch (err) {
      log.error('[telegram] xabarni qayta ishlashda xato:', err.message);
    }
    // Doim 200: aks holda Telegram shu xabarni qayta-qayta yuborib, navbatni to'sadi.
    return res.sendStatus(200);
  }

  function handleStart(req, res) {
    if (!botUsername) {
      return res.status(503).json({
        error: "Bepul kirish vaqtincha ishlamayapti. Birozdan keyin urinib ko'ring yoki admin bilan bog'laning.",
        code: 'TELEGRAM_NOT_READY'
      });
    }
    const { form, errors } = validateFreeForm(req.body);
    if (Object.keys(errors).length) {
      return res.status(400).json({ error: Object.values(errors)[0], fields: errors });
    }
    purge();
    const request = {
      id: crypto.randomBytes(24).toString('base64url'),
      startToken: crypto.randomBytes(24).toString('base64url'),
      form,
      expiresAt: now() + REQUEST_TTL_MS,
      code: null,
      codeExpiresAt: 0,
      codesSent: 0,
      attempts: 0,
      chatId: null,
      telegramId: null
    };
    requests.set(request.id, request);
    byStartToken.set(request.startToken, request.id);
    return res.status(201).json({
      requestId: request.id,
      botUsername,
      botUrl: `https://t.me/${botUsername}?start=${request.startToken}`,
      appUrl: `tg://resolve?domain=${botUsername}&start=${request.startToken}`,
      expiresAt: new Date(request.expiresAt).toISOString()
    });
  }

  async function handleVerify(req, res) {
    const request = getRequest(String(req.body?.requestId || ''));
    const code = String(req.body?.code || '').replace(/\D/g, '');
    if (!request) {
      return res.status(410).json({ error: "So'rov muddati tugagan. Formani qaytadan to'ldiring.", code: 'REQUEST_EXPIRED' });
    }
    if (!request.code) {
      return res.status(400).json({ error: 'Avval Telegram botda telefon raqamingizni yuborib, kod oling.' });
    }
    if (request.codeExpiresAt <= now()) {
      request.code = null;
      return res.status(400).json({ error: "Kod muddati tugagan. Botda /start ni bosib, yangi kod oling." });
    }
    if (request.code !== code) {
      request.attempts += 1;
      if (request.attempts >= MAX_CODE_ATTEMPTS) {
        drop(request);
        return res.status(410).json({ error: "Kod ko'p marta noto'g'ri kiritildi. Formani qaytadan to'ldiring.", code: 'REQUEST_EXPIRED' });
      }
      return res.status(400).json({ error: `Kod noto'g'ri. Yana ${MAX_CODE_ATTEMPTS - request.attempts} ta urinish qoldi.` });
    }

    // Bir martalik: await'dan oldin bekor qilinadi, parallel ikkinchi so'rov o'tmaydi.
    request.code = null;
    try {
      const result = await loginFreeStudent({ ...request.form, telegramId: request.telegramId });
      drop(request);
      return res.status(result.status).json(result.body);
    } catch (err) {
      request.code = code; // baza xatosi talabaning aybi emas: shu kod bilan qayta urina oladi
      log.error('[telegram] hisobni ochishda xato:', err.message);
      return res.status(500).json({ error: "Serverda xatolik yuz berdi. Qayta urinib ko'ring." });
    }
  }

  // ---------- botni ishga tushirish ----------

  async function setIfChanged(getMethod, setMethod, field, value) {
    // Telegram bu so'rovlarni qattiq cheklaydi, shuning uchun faqat farq bo'lsa yuboriladi.
    try {
      const current = await api(getMethod);
      if (current?.[field] !== value) await api(setMethod, { [field]: value });
    } catch (err) {
      log.error('[telegram]', err.message);
    }
  }

  async function setup(webhookBase) {
    const me = await api('getMe');
    await api('setWebhook', {
      url: `${webhookBase}${WEBHOOK_PATH}`,
      secret_token: webhookSecret,
      allowed_updates: ['message']
    });
    botUsername = me.username;
    log.log(`[telegram] bot tayyor: @${botUsername}`);
    await setIfChanged('getMyName', 'setMyName', 'name', BOT_NAME);
    await setIfChanged('getMyDescription', 'setMyDescription', 'description', BOT_DESCRIPTION);
    await setIfChanged('getMyShortDescription', 'setMyShortDescription', 'short_description', BOT_SHORT_DESCRIPTION);
  }

  async function start({ retryMs = 30000 } = {}) {
    if (!token) {
      log.warn("[telegram] TELEGRAM_BOT_TOKEN yo'q: bepul kirish o'chiq.");
      return;
    }
    const explicit = String(process.env.TELEGRAM_WEBHOOK_BASE || '').trim().replace(/\/+$/, '');
    const domain = String(process.env.RAILWAY_PUBLIC_DOMAIN || '').trim();
    const webhookBase = explicit || (domain ? `https://${domain}` : '');
    if (!webhookBase) {
      log.warn("[telegram] ochiq manzil yo'q (RAILWAY_PUBLIC_DOMAIN / TELEGRAM_WEBHOOK_BASE): bot ulanmadi.");
      return;
    }
    while (!botUsername) {
      try {
        await setup(webhookBase);
      } catch (err) {
        log.error('[telegram] ulanmadi, qayta uriniladi:', err.message);
        await new Promise((resolve) => setTimeout(resolve, retryMs));
      }
    }
  }

  return { start, handleWebhook, handleStart, handleVerify, webhookSecret };
}

module.exports = {
  createTelegramAuth,
  normalizePhone,
  validateFreeForm,
  isFreeTelegramEmail,
  FREE_EMAIL_DOMAIN,
  WEBHOOK_PATH,
  BOT_NAME
};
