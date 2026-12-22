// node --test --test-force-exit tests/telegramAuth.test.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { startTestServer } = require('./harness');
const { normalizePhone, validateFreeForm, BOT_NAME } = require('../telegramAuth');

const FORM = { firstName: "G'ulom", lastName: 'Aliyev', middleName: "Akmal o'g'li", birthYear: '2005', phone: '+998 90 123 45 67' };
const student = (id, extra = {}) => ({ id, name: id, email: `${id}@x.uz`, role: 'student', status: 'Faol', ...extra });
let s;
let chat = 1000;

before(async () => {
  s = await startTestServer({
    users: [
      { id: 'admin', name: 'Admin', email: 'a@x.uz', role: 'admin', status: 'Online' },
      student('vip'), student('vip-default'), student('free'), student('expelled', { status: 'Chetlashtirilgan' })
    ],
    landing: { studentTariffs: { vip: 'VIP', free: 'FREE' }, tasks: [], challenges: [] }
  });
});
after(() => s.close());

const start = (form = {}) => s.send('POST', '/api/auth/free/start', { ...FORM, ...form });
const verify = (requestId, code) => s.send('POST', '/api/auth/free/verify', { requestId, code });
const hook = (message, secret = s.secret) => s.send('POST', '/api/telegram/webhook', { message }, { 'x-telegram-bot-api-secret-token': secret });
const text = (id, t) => hook({ chat: { id, type: 'private' }, from: { id }, text: t });
const contact = (id, phone, owner = id) => hook({ chat: { id, type: 'private' }, from: { id }, contact: { phone_number: phone, user_id: owner } });
const lastTo = (id) => s.telegram.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === id).at(-1)?.body;
const codeFor = (id) => /<code>(\d{6})<\/code>/.exec(lastTo(id)?.text || '')?.[1];
const wrong = (code) => (code === '000000' ? '000001' : '000000');
const startParam = (body) => new URL(body.botUrl).searchParams.get('start');

test('telefon va forma tekshiruvi', () => {
  for (const p of ['+998 90 123-45-67', '901234567', '998901234567', '00998901234567']) assert.equal(normalizePhone(p), '998901234567');
  for (const p of ['', '12345', '99890123456', '9989012345678']) assert.equal(normalizePhone(p), null);
  assert.deepEqual(validateFreeForm(FORM, 2026).errors, {});
  assert.deepEqual(Object.keys(validateFreeForm({}, 2026).errors), ['firstName', 'lastName', 'middleName', 'birthYear', 'phone']);
  assert.ok(validateFreeForm({ ...FORM, birthYear: '2025' }, 2026).errors.birthYear);
  assert.ok(validateFreeForm({ ...FORM, firstName: '<b>' }, 2026).errors.firstName);
});

test('bot nomi va webhook sozlanadi', () => {
  assert.equal(s.telegram.calls.find((c) => c.method === 'setMyName').body.name, BOT_NAME);
  const hookCall = s.telegram.calls.find((c) => c.method === 'setWebhook').body;
  assert.equal(hookCall.url, 'https://example.test/api/telegram/webhook');
  assert.equal(hookCall.secret_token, s.secret);
});

test("har bir maydon majburiy", async () => {
  for (const field of Object.keys(FORM)) {
    const res = await start({ [field]: '' });
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.fields), [field]);
  }
});

test("to'liq oqim: forma, bot, kod, kirish; kod bir marta ishlaydi", async () => {
  const id = chat++;
  const { status, body } = await start();
  assert.equal(status, 201);
  assert.equal((await verify(body.requestId, '123456')).status, 400);
  await text(id, `/start ${startParam(body)}`);
  assert.equal(lastTo(id).reply_markup.keyboard[0][0].request_contact, true);
  await contact(id, '998901234567');
  const code = codeFor(id);
  assert.ok(code);

  const [a, b] = await Promise.all([verify(body.requestId, code), verify(body.requestId, code)]);
  assert.deepEqual([a.status, b.status].sort((x, y) => x - y)[0], 200);
  assert.notEqual(a.status, b.status);
  const ok = a.status === 200 ? a : b;
  assert.equal(ok.body.user.tariff, 'FREE');
  assert.equal(ok.body.user.name, "G'ulom Aliyev");
  assert.equal(ok.body.user.phone, '+998 90 123 45 67');
  const uid = jwt.verify(ok.body.token, 'test-secret').id;
  assert.equal(s.landing().studentTariffs[uid], 'FREE');
  assert.equal(s.landing().freeProfiles[uid].middleName, "Akmal o'g'li");
  assert.equal(s.landing().freeProfiles[uid].birthYear, 2005);
  assert.equal((await verify(body.requestId, code)).status, 410);
});

test("qayta kirish o'sha hisobni ochadi va VIP tarifni saqlaydi, chetlashtirilgan kira olmaydi", async () => {
  const user = s.users.find((u) => u.email === '998901234567@tg.practise.uz');
  const adminToken = jwt.sign({ id: 'admin', role: 'admin' }, 'test-secret');
  await s.send('PUT', `/api/students/${user.id}/tariff`, { tariff: 'VIP' }, { Authorization: `Bearer ${adminToken}` });
  const login = async () => {
    const id = chat++;
    const { body } = await start();
    await text(id, `/start ${startParam(body)}`);
    await contact(id, '+998901234567');
    return verify(body.requestId, codeFor(id));
  };
  const again = await login();
  assert.equal(again.body.user.id, user.id);
  assert.equal(again.body.user.tariff, 'VIP');
  user.status = 'Chetlashtirilgan';
  assert.equal((await login()).status, 403);
  user.status = 'Faol';
});

test('begona kontakt va boshqa raqamga kod berilmaydi', async () => {
  const id = chat++;
  const { body } = await start({ phone: '901112233' });
  await text(id, `/start ${startParam(body)}`);
  await contact(id, '998901112233', 555);
  assert.equal(codeFor(id), undefined);
  await contact(id, '998909999999');
  assert.equal(codeFor(id), undefined);
  await text(id, '998901112233');
  assert.equal(codeFor(id), undefined);
  await contact(id, '998901112233');
  assert.ok(codeFor(id));
});

test("havolasiz ochilgan bot ham raqam bo'yicha topadi", async () => {
  const id = chat++;
  const { body } = await start({ phone: '902223344' });
  await text(id, '/start');
  await contact(id, '998902223344');
  assert.equal((await verify(body.requestId, codeFor(id))).status, 200);
});

test("5 marta noto'g'ri kod so'rovni bekor qiladi", async () => {
  const id = chat++;
  const { body } = await start({ phone: '903334455' });
  await text(id, `/start ${startParam(body)}`);
  await contact(id, '998903334455');
  const code = codeFor(id);
  for (let i = 0; i < 4; i++) assert.equal((await verify(body.requestId, wrong(code))).status, 400);
  assert.equal((await verify(body.requestId, wrong(code))).status, 410);
  assert.equal((await verify(body.requestId, code)).status, 410);
});

test('webhook: maxfiy kalitsiz 403, xavfli matnda ham 200', async () => {
  assert.equal((await hook({ text: 'x' }, 'bad')).status, 403);
  assert.equal((await text(chat++, '<script>alert(1)</script>')).status, 200);
});

test('eski emailli kirish yopiq, ichki manzil bilan royxatdan otib bolmaydi', async () => {
  assert.equal((await s.send('POST', '/api/auth/clerk-login', { email: 'a@x.uz' })).status, 410);
  assert.equal((await s.send('POST', '/api/auth/register', { name: 'x', email: '998900000000@TG.practise.uz', password: '12345' })).status, 400);
});

test('progress reportlarida faqat VIP talabalar', async () => {
  const token = jwt.sign({ id: 'admin', role: 'admin' }, 'test-secret');
  // Oldingi testlar yaratgan FREE hisoblar ham bazada turibdi.
  const user = s.users.find((u) => u.email === '998901234567@tg.practise.uz');
  const { status, body } = await s.send('GET', '/api/progress', null, { Authorization: `Bearer ${token}` });
  assert.equal(status, 200);
  const expected = ['vip', 'vip-default', user.id].sort();
  for (const report of ['homeworkReport', 'challengesReport']) {
    assert.deepEqual(body[report].map((r) => r.userId).sort(), expected);
    assert.deepEqual(body[report].map((r) => r.rank), [1, 2, 3]);
  }
  assert.equal(body.totalStudents, 3);
});
