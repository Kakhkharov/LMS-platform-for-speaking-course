// server.js ni haqiqiy baza, S3 va Telegramsiz ishga tushiradi (hammasi xotirada).
const http = require('http');
const path = require('path');

const root = path.join(__dirname, '..');
const stub = (file, exports) => {
  const id = require.resolve(path.join(root, file));
  require.cache[id] = { id, filename: id, loaded: true, exports };
};

const matches = (row, where = {}) => Object.entries(where).every(([key, want]) => {
  if (want && typeof want === 'object') {
    if ('not' in want) return row[key] !== want.not;
    if ('equals' in want) return String(row[key]).toLowerCase() === String(want.equals).toLowerCase();
    return true;
  }
  return row[key] === want;
});

function fakePrisma(users) {
  const user = {
    findMany: async ({ where } = {}) => users.filter((u) => matches(u, where)).map((u) => ({ userCourses: [], completedLessons: [], ...u })),
    findFirst: async (args) => (await user.findMany(args))[0] || null,
    findUnique: async (args) => (await user.findMany(args))[0] || null,
    create: async ({ data }) => {
      if (users.some((u) => u.email === data.email)) throw Object.assign(new Error('unique'), { code: 'P2002' });
      const row = { avatar: null, deadline: null, createdAt: new Date(), ...data };
      users.push(row);
      return { ...row };
    },
    update: async ({ where, data }) => Object.assign(users.find((u) => matches(u, where)), data)
  };
  const empty = new Proxy({}, {
    get: (_, method) => async () => (method === 'findMany' ? [] : method === 'count' ? 0 : null)
  });
  return new Proxy({ user }, { get: (t, name) => t[name] || empty });
}

function startFakeTelegram(token) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const [, bot, method] = req.url.split('/');
      const body = JSON.parse(raw || '{}');
      calls.push({ method, body });
      const ok = bot === `bot${token}`;
      const result = method === 'getMe' ? { username: 'practise_test_bot' } : method.startsWith('getMy') ? {} : true;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(ok ? { ok, result } : { ok, description: 'Unauthorized' }));
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    calls, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close()
  })));
}

async function startTestServer({ users = [], landing = {}, port = 0 } = {}) {
  const token = 'test-token';
  const telegram = await startFakeTelegram(token);
  Object.assign(process.env, {
    TELEGRAM_BOT_TOKEN: token,
    TELEGRAM_API_BASE: telegram.url,
    TELEGRAM_WEBHOOK_BASE: 'https://example.test',
    JWT_SECRET: 'test-secret'
  });
  const store = { json: JSON.stringify(landing) };
  stub('db.js', { prisma: fakePrisma(users), get: async () => users, logApiRequest: async () => {}, logSecurityIncident: async () => {} });
  const pass = (req, res, next) => next();
  stub('storage.js', {
    enabled: true, DB_KEY: 'db.json', config: { bucket: 'test', prefix: '' },
    readDbJson: async () => JSON.parse(store.json),
    writeDbJson: async (json) => { store.json = json; },
    backupDbJson: async () => {}, putObject: async () => {}, getObject: async () => null, headObject: async () => null,
    serveUploadFromS3: () => pass, pushUploadsToS3: pass
  });
  const app = require('../server.js');
  const server = await new Promise((resolve) => { const s = app.listen(port, '127.0.0.1', () => resolve(s)); });
  // server.js botni faqat to'g'ridan-to'g'ri ishga tushganda ulaydi; testda shu nusxani o'zimiz ulaymiz.
  await app.locals.telegramAuth.start();
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, {
      method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body)
    });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch (e) { json = text; }
    return { status: res.status, body: json };
  };
  return {
    base, users, telegram, send,
    landing: () => JSON.parse(store.json),
    secret: app.locals.telegramAuth.webhookSecret,
    close: () => { server.close(); server.closeAllConnections(); telegram.close(); }
  };
}

module.exports = { startTestServer };
