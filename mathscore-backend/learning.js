// Learning content module: Grammar (3 tracks) + IELTS Speaking (Part 1/2/3).
//
// Storage: two JSON documents kept apart from db.json so that frequent progress writes
// don't rewrite the big main store:
//   <S3_PREFIX>db/learning-content.json   — content (topics, lessons, vocab, articles)
//   <S3_PREFIX>db/learning-progress.json  — per-student progress
// Without S3 (local development) they live in mathscore-backend/data/.
//
// Content rule: anything with reviewed=false (AI drafts) is never sent to students.
// Topics with status !== 'published' are hidden as well.

const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const tools = require('./learning-content-tools');

const CONTENT_DIR = path.join(__dirname, 'content');
const LOCAL_DATA_DIR = path.join(__dirname, 'data');

const GRAMMAR_TRACKS = [
  { id: 'core', name: 'Core Grammar', nameUz: 'Asosiy grammatika', order: 1 },
  { id: 'speaking', name: 'Grammar for Speaking', nameUz: "Nutq uchun grammatika", order: 2 },
  { id: 'advanced', name: 'Advanced Grammar Structures', nameUz: 'IELTS Speaking Part 2-3 · Band 7-9', order: 3 }
];
const GRAMMAR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const IELTS_CATEGORIES = [
  { id: 'person', title: 'Describe a person', icon: 'person', order: 1 },
  { id: 'place', title: 'Describe a place', icon: 'location_on', order: 2 },
  { id: 'thing', title: 'Describe a thing', icon: 'category', order: 3 },
  { id: 'event', title: 'Describe a time or event', icon: 'event', order: 4 },
  { id: 'experience', title: 'Describe an experience', icon: 'hiking', order: 5 }
];

const readJsonIfExists = (file, fallback) => {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.error('[learning] JSON o\'qilmadi:', file, e.message);
  }
  return fallback;
};

// Bump when new seed content ships: on startup the stored content gets the missing
// seed items added once (admin edits, approvals and deletions of existing items are kept).
// v3: IELTS gets derived fields (emoji, clusters, gaps, distractors, idea→question links) and
// no longer has an approval step (automatic validation replaces it).
const SEED_VERSION = 3;
const loadEnrich = () => readJsonIfExists(path.join(CONTENT_DIR, 'phase3', 'enrich.json'), {});
// IELTS content is published without a human approval step
function publishAllIelts(ielts) {
  (ielts.topics || []).forEach((t) => {
    t.reviewed = true;
    (t.vocab || []).forEach((v) => { v.reviewed = true; });
    if (t.article) t.article.reviewed = true;
  });
  Object.values(ielts.categories || {}).forEach((c) => {
    (c.vocab || []).forEach((v) => { v.reviewed = true; });
    (c.tfng || []).forEach((v) => { v.reviewed = true; });
  });
}

// Adds topics / vocab / TFNG / articles that exist in the seed but not in the store.
function mergeSeed(doc, seed) {
  let added = 0;
  ['grammar', 'ielts'].forEach((m) => {
    if (!doc[m]) doc[m] = seed[m];
    const have = new Set((doc[m].topics || []).map((t) => String(t.id)));
    (seed[m].topics || []).forEach((t) => {
      if (!have.has(String(t.id))) { doc[m].topics.push(t); added += 1; }
    });
  });
  if (!doc.ielts.categories) doc.ielts.categories = {};
  Object.entries(seed.ielts.categories || {}).forEach(([id, c]) => {
    const cur = doc.ielts.categories[id];
    if (!cur) { doc.ielts.categories[id] = c; added += (c.vocab || []).length; return; }
    cur.vocab = cur.vocab || [];
    cur.tfng = cur.tfng || [];
    const vIds = new Set(cur.vocab.map((v) => v.id));
    (c.vocab || []).forEach((v) => { if (!vIds.has(v.id)) { cur.vocab.push(v); added += 1; } });
    const tIds = new Set(cur.tfng.map((v) => v.id));
    (c.tfng || []).forEach((v) => { if (!tIds.has(v.id)) { cur.tfng.push(v); added += 1; } });
  });
  (seed.ielts.topics || []).forEach((st) => {
    const cur = doc.ielts.topics.find((t) => t.id === st.id);
    if (!cur) return;
    if (st.vocab && st.vocab.length && !(cur.vocab && cur.vocab.length)) { cur.vocab = st.vocab; added += st.vocab.length; }
    if (st.article && !cur.article) { cur.article = st.article; added += 1; }
  });
  return added;
}

// ---------------- seed (built from content/*.json) ----------------
function buildSeed() {
  const grammarTopics = [
    ...readJsonIfExists(path.join(CONTENT_DIR, 'grammar.core.json'), []),
    ...readJsonIfExists(path.join(CONTENT_DIR, 'grammar.speaking.json'), []),
    ...readJsonIfExists(path.join(CONTENT_DIR, 'grammar.advanced.json'), [])
  ];
  const parsed = readJsonIfExists(path.join(CONTENT_DIR, 'ielts.questions.json'), { topics: [] });
  // ielts.content.json + every content/phase2/*.json (later files add to earlier ones)
  const extra = { part1Vocab: {}, part2Categories: {}, part3Articles: {} };
  const phaseDir = path.join(CONTENT_DIR, 'phase2');
  const extraFiles = [path.join(CONTENT_DIR, 'ielts.content.json')];
  try {
    if (fs.existsSync(phaseDir)) fs.readdirSync(phaseDir).filter((f) => f.endsWith('.json')).sort().forEach((f) => extraFiles.push(path.join(phaseDir, f)));
  } catch (e) { /* ignore */ }
  extraFiles.forEach((file) => {
    const part = readJsonIfExists(file, {});
    Object.assign(extra.part1Vocab, part.part1Vocab || {});
    Object.assign(extra.part3Articles, part.part3Articles || {});
    Object.entries(part.part2Categories || {}).forEach(([id, c]) => {
      const cur = extra.part2Categories[id] || { vocab: [], tfng: [] };
      extra.part2Categories[id] = { vocab: [...cur.vocab, ...(c.vocab || [])], tfng: [...cur.tfng, ...(c.tfng || [])] };
    });
  });
  const part1Vocab = extra.part1Vocab;
  const articles = extra.part3Articles;
  const ieltsTopics = (parsed.topics || []).map((t) => {
    const topic = { ...t };
    if (t.part === 1) topic.vocab = part1Vocab[t.id] || [];
    if (t.part === 3 && articles[t.id]) topic.article = articles[t.id];
    return topic;
  });
  const categories = {};
  IELTS_CATEGORIES.forEach((c) => {
    const src = (extra.part2Categories || {})[c.id] || {};
    categories[c.id] = { ...c, vocab: src.vocab || [], tfng: src.tfng || [] };
  });
  const ielts = { topics: ieltsTopics, categories };
  tools.enrichIelts(ielts, loadEnrich());
  publishAllIelts(ielts);
  return {
    version: 1,
    seedVersion: SEED_VERSION,
    updatedAt: new Date().toISOString(),
    grammar: { tracks: GRAMMAR_TRACKS, levels: GRAMMAR_LEVELS, hiddenLevels: ['C2'], topics: grammarTopics },
    ielts
  };
}

// ---------------- generic JSON document store (S3 or local disk) ----------------
function createDocStore(s3, name, initFn, upgradeFn) {
  const key = `${(s3.config && s3.config.prefix) || ''}db/${name}.json`;
  const localFile = path.join(LOCAL_DATA_DIR, `${name}.json`);
  let doc = null;
  let loading = null;
  let dirty = false;
  let timer = null;
  let writing = Promise.resolve();

  async function load() {
    if (doc) return doc;
    if (!loading) {
      loading = (async () => {
        let data = null;
        if (s3.enabled) {
          const obj = await s3.getObject(key);
          if (obj) {
            const chunks = [];
            for await (const c of obj.Body) chunks.push(Buffer.from(c));
            data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          }
        } else {
          data = readJsonIfExists(localFile, null);
        }
        if (!data) {
          data = initFn();
          doc = data;
          dirty = true;
          await flush();
        }
        doc = data;
        if (upgradeFn) {
          try {
            if (upgradeFn(doc)) { dirty = true; await flush(); }
          } catch (err) { console.error(`[learning] ${name} yangilanmadi:`, err.message); }
        }
        return doc;
      })().catch((err) => {
        loading = null;
        throw err;
      });
    }
    return loading;
  }

  async function flush() {
    if (!dirty || !doc) return writing;
    dirty = false;
    const json = JSON.stringify(doc);
    writing = writing.then(async () => {
      try {
        if (s3.enabled) {
          await s3.putObject(key, json, 'application/json; charset=utf-8');
        } else {
          fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
          fs.writeFileSync(localFile, json);
        }
      } catch (err) {
        console.error(`[learning] ${name} saqlanmadi, qayta urinamiz:`, err.message);
        dirty = true;
        setTimeout(() => schedule(0), 3000);
      }
    });
    return writing;
  }

  function schedule(delay = 1500) {
    dirty = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; flush(); }, delay);
  }

  async function backup(tag) {
    if (!doc || !s3.enabled) return;
    const bkey = `${(s3.config && s3.config.prefix) || ''}db/backups/${name}-${new Date().toISOString().replace(/[:.]/g, '-')}-${tag}.json`;
    await s3.putObject(bkey, JSON.stringify(doc), 'application/json; charset=utf-8');
  }

  return { load, schedule, flush, backup, get: () => doc, set: (d) => { doc = d; } };
}

// ---------------- helpers ----------------
const isPublished = (t) => t && (t.status || 'published') === 'published';
const onlyReviewed = (arr) => (Array.isArray(arr) ? arr.filter((x) => x && x.reviewed !== false) : []);

function publicGrammar(g) {
  const topics = (g.topics || [])
    .filter((t) => isPublished(t) && t.reviewed !== false)
    .map((t) => ({ ...t, exercises: (t.exercises || []).filter((e) => e.reviewed !== false) }));
  return { tracks: g.tracks || GRAMMAR_TRACKS, levels: g.levels || GRAMMAR_LEVELS, hiddenLevels: g.hiddenLevels || ['C2'], topics };
}

// IELTS: no approval step (content is checked automatically before it is stored)
function publicIelts(data) {
  const topics = (data.topics || []).filter((t) => isPublished(t)).map((t) => {
    const out = { ...t };
    delete out.needsReview;
    return out;
  });
  const categories = {};
  Object.entries(data.categories || {}).forEach(([id, c]) => {
    categories[id] = { ...c, vocab: c.vocab || [], tfng: c.tfng || [] };
  });
  return { topics, categories };
}

const clampText = (s, n) => String(s == null ? '' : s).slice(0, n);

function heuristicSpeechCheck({ transcript, checkPattern }) {
  const text = String(transcript || '').trim();
  const words = text ? text.split(/\s+/).length : 0;
  let used = false;
  if (checkPattern) {
    try { used = new RegExp(checkPattern, 'i').test(text); } catch (e) { used = false; }
  }
  let score = 0;
  if (words >= 4) score += 30;
  if (words >= 12) score += 20;
  if (used) score += 50;
  const feedbackUz = !text
    ? "Ovoz matnga aylantirilmadi. Iltimos, aniqroq va balandroq gapirib qayta urinib ko'ring."
    : used
      ? (words >= 12
        ? "Ajoyib! Strukturadan to'g'ri foydalandingiz va javobingiz yetarlicha batafsil."
        : "Strukturani ishlatdingiz. Endi javobni 1-2 gap bilan kengaytirib ko'ring.")
      : "Javobingizda o'rganilgan struktura topilmadi. Formulaga qarab, uni bir marta aniq ishlatib ko'ring.";
  return { used, score, feedbackUz, words, engine: 'rule' };
}

async function aiSpeechCheck({ transcript, target, prompt, checkPattern }) {
  const base = heuristicSpeechCheck({ transcript, checkPattern });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !String(transcript || '').trim() || apiKey.startsWith('gen-lang-client')) return base;
  const model = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
  try {
    const controller = new AbortController();
    const to = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [{
            text:
              `Speaking task: ${clampText(prompt, 400)}\nTarget grammar/vocabulary: ${clampText(target, 200)}\n` +
              `Student transcript (speech-to-text, may contain recognition errors): """${clampText(transcript, 2000)}"""\n` +
              'Return JSON: {"used": boolean (target used correctly at least once), "score": 0-100, ' +
              '"feedbackUz": "2 short sentences of feedback in Uzbek (Latin script)", "correctedSentence": "one improved English sentence using the target"}'
          }]
        }],
        systemInstruction: { parts: [{ text: 'You are a supportive IELTS speaking teacher for Uzbek learners. Be concise and fair. Ignore small speech-recognition errors.' }] },
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
      })
    });
    clearTimeout(to);
    if (!res.ok) return base;
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, ''));
    return {
      used: Boolean(parsed.used),
      score: Math.max(0, Math.min(100, Math.round(Number(parsed.score) || 0))),
      feedbackUz: clampText(parsed.feedbackUz || base.feedbackUz, 600),
      correctedSentence: clampText(parsed.correctedSentence || '', 400),
      words: base.words,
      engine: 'ai'
    };
  } catch (e) {
    return base;
  }
}

function sanitizeProgressEntry(prev = {}, body = {}) {
  const next = { ...prev };
  const num = (v, max = 100) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  if (body.setScores && typeof body.setScores === 'object') {
    next.setScores = { ...(prev.setScores || {}) };
    Object.entries(body.setScores).slice(0, 10).forEach(([k, v]) => { next.setScores[clampText(k, 20)] = num(v); });
  }
  if (body.answers && typeof body.answers === 'object') {
    // resume support: last answers per exercise id (bounded)
    next.answers = { ...(prev.answers || {}) };
    Object.entries(body.answers).slice(0, 80).forEach(([k, v]) => {
      next.answers[clampText(k, 80)] = { value: clampText(v?.value, 300), correct: Boolean(v?.correct) };
    });
  }
  if (body.step !== undefined) next.step = clampText(body.step, 30);
  if (body.percent !== undefined) next.percent = num(body.percent);
  if (body.mastered !== undefined) next.mastered = Boolean(body.mastered) || Boolean(prev.mastered);
  if (body.masteredAt && !prev.masteredAt) next.masteredAt = clampText(body.masteredAt, 40);
  if (body.viewed !== undefined) next.viewed = Boolean(body.viewed) || Boolean(prev.viewed);
  if (body.nextReviewDate !== undefined) next.nextReviewDate = body.nextReviewDate ? clampText(body.nextReviewDate, 40) : null;
  if (body.reviewStage !== undefined) next.reviewStage = num(body.reviewStage, 10);
  if (body.mistakes && Array.isArray(body.mistakes)) next.mistakes = body.mistakes.slice(0, 40).map((m) => clampText(m, 80));
  if (body.vocabState && typeof body.vocabState === 'object') {
    next.vocabState = { ...(prev.vocabState || {}) };
    Object.entries(body.vocabState).slice(0, 400).forEach(([id, st]) => {
      next.vocabState[clampText(id, 80)] = {
        state: ['new', 'learning', 'mastered'].includes(st?.state) ? st.state : 'learning',
        stage: num(st?.stage, 10),
        nextReviewDate: st?.nextReviewDate ? clampText(st.nextReviewDate, 40) : null
      };
    });
  }
  if (body.gameScores && typeof body.gameScores === 'object') {
    next.gameScores = { ...(prev.gameScores || {}) };
    Object.entries(body.gameScores).slice(0, 20).forEach(([g, v]) => {
      const best = Math.max(num(v), num(prev.gameScores?.[g]));
      next.gameScores[clampText(g, 30)] = best;
    });
  }
  next.lastActivity = new Date().toISOString();
  return next;
}

// ---------------- routes ----------------
module.exports = function registerLearningRoutes(app, { authenticateToken, requireRole, s3 }) {
  const contentStore = createDocStore(s3, 'learning-content', buildSeed, (doc) => {
    if ((Number(doc.seedVersion) || 1) >= SEED_VERSION) return false;
    const added = mergeSeed(doc, buildSeed());
    const enriched = tools.enrichIelts(doc.ielts, loadEnrich());
    publishAllIelts(doc.ielts);
    console.log(`[learning] seed v${SEED_VERSION}: ${enriched} ta maydon to'ldirildi`);
    doc.seedVersion = SEED_VERSION;
    doc.version = (Number(doc.version) || 0) + 1;
    doc.updatedAt = new Date().toISOString();
    console.log(`[learning] seed v${SEED_VERSION}: ${added} ta yangi element qo'shildi`);
    return true;
  });
  const progressStore = createDocStore(s3, 'learning-progress', () => ({ users: {} }));

  const MODULES = ['grammar', 'ielts'];
  const guardModule = (req, res) => {
    if (!MODULES.includes(req.params.module)) {
      res.status(404).json({ error: "Noma'lum bo'lim" });
      return false;
    }
    return true;
  };
  const publicCache = new Map();
  // Automatic quality gate for IELTS writes: derived fields are (re)generated, then every item is
  // validated. Item-level errors block the write; count rules (e.g. 32 words) are only warnings.
  const COUNT_TYPES = ['category', 'topic'];
  function gateIelts(ielts) {
    tools.enrichIelts(ielts, loadEnrich());
    Object.values(ielts.categories || {}).forEach((c) => {
      c.vocab = (c.vocab || []).map((v) => (tools.validateVocabItem(v, c.id, c.vocab).length ? tools.autoRepairVocab(v, c.vocab) : v));
    });
    publishAllIelts(ielts);
    const { errors } = tools.validateIelts(ielts);
    return { blocking: errors.filter((e) => !COUNT_TYPES.includes(e.type)), warnings: errors.filter((e) => COUNT_TYPES.includes(e.type)) };
  }
  const cloneIelts = (doc) => JSON.parse(JSON.stringify(doc.ielts || { topics: [], categories: {} }));
  const touch = (doc) => { doc.version = (Number(doc.version) || 0) + 1; doc.updatedAt = new Date().toISOString(); };

  // ---- student: content ----
  app.get('/api/learning/content/:module', async (req, res) => {
    if (!guardModule(req, res)) return;
    try {
      const doc = await contentStore.load();
      // ETag talabaga ko'rinadigan kontentning o'zidan (hash) olinadi, versiya raqamidan emas:
      // server qayta ishga tushganda versiya takrorlanib, eski bo'sh kesh "yangi" deb qolib ketmasligi uchun.
      const memoKey = `${req.params.module}:${doc.version}:${doc.updatedAt}`;
      let cached = publicCache.get(req.params.module);
      if (!cached || cached.key !== memoKey) {
        const payload = req.params.module === 'grammar' ? publicGrammar(doc.grammar || {}) : publicIelts(doc.ielts || {});
        const hash = crypto.createHash('sha1').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
        const etag = `W/"lc-${req.params.module}-${hash}"`;
        cached = { key: memoKey, etag, body: JSON.stringify({ version: doc.version, updatedAt: doc.updatedAt, etag, ...payload }) };
        publicCache.set(req.params.module, cached);
      }
      res.setHeader('ETag', cached.etag);
      res.setHeader('Cache-Control', 'no-cache');
      // the ETag can also come as ?etag= (a plain query parameter needs no CORS preflight)
      if (req.headers['if-none-match'] === cached.etag || req.query.etag === cached.etag) return res.status(304).end();
      res.type('application/json').send(cached.body);
    } catch (err) {
      console.error('[learning] content error', err);
      res.status(500).json({ error: "Kontentni yuklab bo'lmadi" });
    }
  });

  // ---- student: progress ----
  app.get('/api/learning/progress', authenticateToken, async (req, res) => {
    try {
      const doc = await progressStore.load();
      res.json(doc.users[String(req.user.id)] || { grammar: {}, ielts: {} });
    } catch (err) {
      res.status(500).json({ error: "Progressni yuklab bo'lmadi" });
    }
  });

  app.put('/api/learning/progress/:module/:topicId', authenticateToken, async (req, res) => {
    if (!guardModule(req, res)) return;
    try {
      const doc = await progressStore.load();
      const uid = String(req.user.id);
      if (!doc.users[uid]) doc.users[uid] = { grammar: {}, ielts: {} };
      const bucket = doc.users[uid][req.params.module] || (doc.users[uid][req.params.module] = {});
      const tid = clampText(req.params.topicId, 80);
      bucket[tid] = sanitizeProgressEntry(bucket[tid], req.body || {});
      progressStore.schedule();
      res.json({ success: true, progress: bucket[tid] });
    } catch (err) {
      console.error('[learning] progress save error', err);
      res.status(500).json({ error: "Progress saqlanmadi" });
    }
  });

  // ---- student: speaking evaluation ("Say it" / "Use it") ----
  app.post('/api/learning/evaluate-speech', authenticateToken, async (req, res) => {
    const { transcript = '', target = '', prompt = '', checkPattern = '' } = req.body || {};
    const result = await aiSpeechCheck({
      transcript: clampText(transcript, 3000),
      target: clampText(target, 300),
      prompt: clampText(prompt, 500),
      checkPattern: clampText(checkPattern, 400)
    });
    res.json(result);
  });

  // ---- admin ----
  const admin = [authenticateToken, requireRole('admin')];

  app.get('/api/admin/learning/:module', ...admin, async (req, res, next) => {
    // /api/admin/learning/reports is registered later
    if (!MODULES.includes(req.params.module)) return next();
    const doc = await contentStore.load();
    res.json({ version: doc.version, updatedAt: doc.updatedAt, ...(doc[req.params.module] || {}) });
  });

  const findTopic = (doc, module, id) => (doc[module].topics || []).findIndex((t) => String(t.id) === String(id));

  app.post('/api/admin/learning/:module/topics', ...admin, async (req, res) => {
    if (!guardModule(req, res)) return;
    const doc = await contentStore.load();
    const topic = req.body || {};
    if (!topic.id || !topic.title) return res.status(400).json({ error: 'id va title majburiy' });
    if (findTopic(doc, req.params.module, topic.id) !== -1) return res.status(409).json({ error: 'Bu id band' });
    if (req.params.module === 'ielts') {
      const draft = cloneIelts(doc);
      draft.topics.push(topic);
      const g = gateIelts(draft);
      if (g.blocking.length) return res.status(422).json({ error: "Avtomatik tekshiruvdan o'tmadi", errors: g.blocking });
      doc.ielts = draft;
      touch(doc);
      contentStore.schedule(200);
      return res.json({ success: true, topic: draft.topics[draft.topics.length - 1], warnings: g.warnings });
    }
    doc[req.params.module].topics.push(topic);
    touch(doc);
    contentStore.schedule(200);
    res.json({ success: true, topic });
  });

  app.put('/api/admin/learning/:module/topics/:id', ...admin, async (req, res) => {
    if (!guardModule(req, res)) return;
    const doc = await contentStore.load();
    const idx = findTopic(doc, req.params.module, req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Mavzu topilmadi' });
    const topic = { ...(req.body || {}), id: doc[req.params.module].topics[idx].id };
    if (req.params.module === 'ielts') {
      const draft = cloneIelts(doc);
      draft.topics[idx] = topic;
      const g = gateIelts(draft);
      if (g.blocking.length) return res.status(422).json({ error: "Avtomatik tekshiruvdan o'tmadi", errors: g.blocking });
      doc.ielts = draft;
      touch(doc);
      contentStore.schedule(200);
      if (topic.part === 3) await resolveReportsFor('article', topic.id, 'Tahrirlandi');
      for (const v of topic.vocab || []) await resolveReportsFor('phrase', v.id, 'Tahrirlandi');
      return res.json({ success: true, topic: draft.topics[idx], warnings: g.warnings });
    }
    doc[req.params.module].topics[idx] = topic;
    touch(doc);
    contentStore.schedule(200);
    res.json({ success: true, topic });
  });

  app.patch('/api/admin/learning/:module/topics/:id', ...admin, async (req, res) => {
    if (!guardModule(req, res)) return;
    const doc = await contentStore.load();
    const idx = findTopic(doc, req.params.module, req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Mavzu topilmadi' });
    const allowed = ['badge', 'period', 'category', 'status', 'reviewed', 'title', 'level', 'order', 'trackId', 'needsReview', 'linkedTopicId'];
    const t = doc[req.params.module].topics[idx];
    allowed.forEach((k) => { if (req.body && req.body[k] !== undefined) t[k] = req.body[k]; });
    if (req.body && req.body.reviewedAll) {
      // approve everything inside the topic (vocab, article, exercises)
      t.reviewed = true;
      (t.vocab || []).forEach((v) => { v.reviewed = true; });
      (t.exercises || []).forEach((e) => { e.reviewed = true; });
      if (t.article) t.article.reviewed = true;
    }
    touch(doc);
    contentStore.schedule(200);
    res.json({ success: true, topic: t });
  });

  app.delete('/api/admin/learning/:module/topics/:id', ...admin, async (req, res) => {
    if (!guardModule(req, res)) return;
    const doc = await contentStore.load();
    const idx = findTopic(doc, req.params.module, req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Mavzu topilmadi' });
    await contentStore.backup('before-delete').catch(() => {});
    const [removed] = doc[req.params.module].topics.splice(idx, 1);
    touch(doc);
    contentStore.schedule(200);
    res.json({ success: true, removed: removed.id });
  });

  app.put('/api/admin/learning/ielts/categories/:cat', ...admin, async (req, res) => {
    const doc = await contentStore.load();
    const cat = doc.ielts.categories[req.params.cat];
    if (!cat) return res.status(404).json({ error: 'Kategoriya topilmadi' });
    const { vocab, tfng, title, icon } = req.body || {};
    const draft = cloneIelts(doc);
    const dc = draft.categories[req.params.cat];
    if (Array.isArray(vocab)) dc.vocab = vocab;
    if (Array.isArray(tfng)) dc.tfng = tfng;
    const g = gateIelts(draft);
    if (g.blocking.length) return res.status(422).json({ error: "Avtomatik tekshiruvdan o'tmadi", errors: g.blocking });
    cat.vocab = dc.vocab;
    cat.tfng = dc.tfng;
    if (cat.clusters === undefined && dc.clusters) cat.clusters = dc.clusters;
    if (title) cat.title = clampText(title, 80);
    if (icon) cat.icon = clampText(icon, 40);
    touch(doc);
    contentStore.schedule(200);
    res.json({ success: true, category: cat });
  });

  // Bulk import (JSON body; CSV is converted to the same JSON in the admin UI)
  app.post('/api/admin/learning/:module/import', ...admin, async (req, res) => {
    if (!guardModule(req, res)) return;
    const doc = await contentStore.load();
    const { topics = [], categories = null, mode = 'merge' } = req.body || {};
    if (!Array.isArray(topics)) return res.status(400).json({ error: 'topics massiv bo\'lishi kerak' });
    if (req.params.module === 'ielts') {
      // dry run on a copy: nothing is stored unless every item passes the automatic checks
      const draft = cloneIelts(doc);
      const dl = draft.topics;
      if (mode === 'replace') draft.topics = topics;
      else topics.forEach((t) => { if (!t || !t.id) return; const i = dl.findIndex((x) => String(x.id) === String(t.id)); if (i === -1) dl.push(t); else dl[i] = { ...dl[i], ...t }; });
      if (categories && typeof categories === 'object') {
        Object.entries(categories).forEach(([id, c]) => {
          if (!draft.categories[id]) draft.categories[id] = { id, title: id, icon: 'category', order: 9, vocab: [], tfng: [] };
          if (Array.isArray(c.vocab)) draft.categories[id].vocab = c.vocab;
          if (Array.isArray(c.tfng)) draft.categories[id].tfng = c.tfng;
        });
      }
      const g = gateIelts(draft);
      if (g.blocking.length) return res.status(422).json({ error: "Import avtomatik tekshiruvdan o'tmadi, hech narsa saqlanmadi", errors: g.blocking.slice(0, 50) });
      await contentStore.backup('before-import').catch(() => {});
      doc.ielts = draft;
      touch(doc);
      contentStore.schedule(200);
      return res.json({ success: true, added: topics.length, updated: 0, warnings: g.warnings });
    }
    await contentStore.backup('before-import').catch(() => {});
    const list = doc[req.params.module].topics;
    let added = 0;
    let updated = 0;
    if (mode === 'replace') {
      doc[req.params.module].topics = topics;
      added = topics.length;
    } else {
      topics.forEach((t) => {
        if (!t || !t.id) return;
        const i = list.findIndex((x) => String(x.id) === String(t.id));
        if (i === -1) { list.push(t); added += 1; } else { list[i] = { ...list[i], ...t }; updated += 1; }
      });
    }
    if (req.params.module === 'ielts' && categories && typeof categories === 'object') {
      Object.entries(categories).forEach(([id, c]) => {
        if (!doc.ielts.categories[id]) doc.ielts.categories[id] = { id, title: id, icon: 'category', order: 9, vocab: [], tfng: [] };
        if (Array.isArray(c.vocab)) doc.ielts.categories[id].vocab = c.vocab;
        if (Array.isArray(c.tfng)) doc.ielts.categories[id].tfng = c.tfng;
      });
    }
    touch(doc);
    contentStore.schedule(200);
    res.json({ success: true, added, updated });
  });

  // Approve (reviewed=true) every item in a module, optionally limited to topic ids / categories
  app.post('/api/admin/learning/:module/approve', ...admin, async (req, res) => {
    if (!guardModule(req, res)) return;
    const doc = await contentStore.load();
    const ids = Array.isArray(req.body?.topicIds) ? req.body.topicIds.map(String) : null;
    const cats = Array.isArray(req.body?.categories) ? req.body.categories.map(String) : null;
    let count = 0;
    (doc[req.params.module].topics || []).forEach((t) => {
      if (ids && !ids.includes(String(t.id))) return;
      if (t.reviewed === false) { t.reviewed = true; count += 1; }
      (t.exercises || []).forEach((e) => { if (e.reviewed === false) { e.reviewed = true; count += 1; } });
      (t.vocab || []).forEach((v) => { if (v.reviewed === false) { v.reviewed = true; count += 1; } });
      if (t.article && t.article.reviewed === false) { t.article.reviewed = true; count += 1; }
    });
    if (req.params.module === 'ielts' && (cats || !ids)) {
      Object.entries(doc.ielts.categories || {}).forEach(([id, c]) => {
        if (cats && !cats.includes(id)) return;
        (c.vocab || []).forEach((v) => { if (v.reviewed === false) { v.reviewed = true; count += 1; } });
        (c.tfng || []).forEach((v) => { if (v.reviewed === false) { v.reviewed = true; count += 1; } });
      });
    }
    touch(doc);
    contentStore.schedule(200);
    res.json({ success: true, approved: count });
  });

  // Add topics that exist in the bundled seed but not in the store (keeps admin edits)
  app.post('/api/admin/learning/reseed', ...admin, async (req, res) => {
    const doc = await contentStore.load();
    const seed = buildSeed();
    let added = 0;
    ['grammar', 'ielts'].forEach((m) => {
      const have = new Set((doc[m].topics || []).map((t) => String(t.id)));
      (seed[m].topics || []).forEach((t) => {
        if (!have.has(String(t.id))) { doc[m].topics.push(t); added += 1; }
      });
    });
    Object.entries(seed.ielts.categories).forEach(([id, c]) => {
      const cur = doc.ielts.categories[id];
      if (!cur) { doc.ielts.categories[id] = c; return; }
      const vIds = new Set((cur.vocab || []).map((v) => v.id));
      (c.vocab || []).forEach((v) => { if (!vIds.has(v.id)) { cur.vocab.push(v); added += 1; } });
      const tIds = new Set((cur.tfng || []).map((v) => v.id));
      (c.tfng || []).forEach((v) => { if (!tIds.has(v.id)) { cur.tfng.push(v); added += 1; } });
    });
    // Part 1 vocab / Part 3 articles for topics that have none yet
    (seed.ielts.topics || []).forEach((st) => {
      const cur = doc.ielts.topics.find((t) => t.id === st.id);
      if (!cur) return;
      if (st.vocab && st.vocab.length && !(cur.vocab && cur.vocab.length)) { cur.vocab = st.vocab; added += st.vocab.length; }
      if (st.article && !cur.article) { cur.article = st.article; added += 1; }
    });
    touch(doc);
    contentStore.schedule(200);
    res.json({ success: true, added });
  });

  // ======================= IELTS: single items (edit / regenerate / validate) =======================
  // Addressing: phrase → Part 1 vocab id; vocab|gameQuestion → Part 2 vocab id;
  // tfng → passage id (optionally "#<statement index>"); article → Part 3 topic id; keyIdea → "<topicId>#<index>".
  const REPORT_TYPES = ['phrase', 'vocab', 'gameQuestion', 'tfng', 'article', 'keyIdea'];
  const REPORT_REASONS = ['Tarjima noto\'g\'ri', 'Misol gap xato yoki g\'alati', 'Ibora noto\'g\'ri ishlatilgan', 'Imlo yoki grammatika xatosi', 'Boshqa'];
  const KIND_OF = { phrase: 'phrase', vocab: 'vocab', gameQuestion: 'vocab', tfng: 'tfng', article: 'article', keyIdea: 'article' };

  function locateItem(doc, type, rawId) {
    const kind = KIND_OF[type];
    const [baseId] = String(rawId || '').split('#');
    const ielts = doc.ielts || {};
    if (kind === 'phrase') {
      const topic = (ielts.topics || []).find((t) => t.part === 1 && (t.vocab || []).some((v) => v.id === baseId));
      if (!topic) return null;
      const i = topic.vocab.findIndex((v) => v.id === baseId);
      return { kind, baseId, item: topic.vocab[i], topic, set: (x) => { topic.vocab[i] = { ...x, id: baseId }; }, validate: (x) => tools.validatePhrase(x) };
    }
    if (kind === 'vocab' || kind === 'tfng') {
      for (const [catId, c] of Object.entries(ielts.categories || {})) {
        const list = kind === 'vocab' ? (c.vocab || []) : (c.tfng || []);
        const i = list.findIndex((v) => v.id === baseId);
        if (i !== -1) {
          return {
            kind, baseId, catId, item: list[i], category: c,
            set: (x) => { list[i] = { ...x, id: baseId }; },
            validate: (x) => (kind === 'vocab' ? tools.validateVocabItem(x, catId, list.map((v, k) => (k === i ? x : v))) : tools.validateTfng(x))
          };
        }
      }
      return null;
    }
    if (kind === 'article') {
      const topic = (ielts.topics || []).find((t) => t.part === 3 && t.id === baseId);
      if (!topic || !topic.article) return null;
      return { kind, baseId, item: topic.article, topic, set: (x) => { topic.article = { ...x, topicId: baseId }; }, validate: (x) => tools.validateArticle(x, topic) };
    }
    return null;
  }

  function itemText(loc, type, rawId) {
    if (!loc) return '';
    const it = loc.item;
    const idx = Number(String(rawId).split('#')[1]);
    if (loc.kind === 'phrase') return `${it.term} — ${it.meaningUz}\nExample: ${it.example}`;
    if (loc.kind === 'vocab') return `${it.term} (${it.pos}) — ${it.meaningUz}\n${it.definitionEn}\nExample: ${it.example}`;
    if (loc.kind === 'tfng') {
      const st = Number.isInteger(idx) && it.statements?.[idx];
      return st ? `${it.title || it.id}: "${st.text}" → ${st.answer}` : `${it.title || it.id}: ${String(it.passage || '').slice(0, 300)}`;
    }
    if (type === 'keyIdea') {
      const k = it.keyIdeas?.[idx];
      return k ? (typeof k === 'string' ? k : k.text) : '';
    }
    return `${loc.topic.title}: ${String(it.bodyEn || '').slice(0, 300)}…`;
  }

  const reportStore = createDocStore(s3, 'learning-reports', () => ({ reports: [] }));
  const reportKey = (type, id) => `${KIND_OF[type] || type}:${String(id).split('#')[0]}`;

  async function resolveReportsFor(kind, baseId, note) {
    const rdoc = await reportStore.load();
    let n = 0;
    rdoc.reports.forEach((r) => {
      if (reportKey(r.contentType, r.contentId) === `${kind}:${baseId}` && ['Yangi', "Ko'rib chiqilmoqda"].includes(r.status)) {
        r.status = 'Hal qilindi';
        r.resolution = note;
        r.updatedAt = new Date().toISOString();
        n += 1;
      }
    });
    if (n) reportStore.schedule(200);
    return n;
  }

  // ---- student: report a content error ----
  app.get('/api/learning/reports/mine', authenticateToken, async (req, res) => {
    const rdoc = await reportStore.load();
    const uid = String(req.user.id);
    res.json({ keys: rdoc.reports.filter((r) => String(r.userId) === uid).map((r) => `${r.contentType}:${r.contentId}`) });
  });

  app.post('/api/learning/reports', authenticateToken, async (req, res) => {
    try {
      const { contentType, contentId, reason, comment = '' } = req.body || {};
      if (!REPORT_TYPES.includes(contentType)) return res.status(400).json({ error: "Noma'lum kontent turi" });
      if (!REPORT_REASONS.includes(reason)) return res.status(400).json({ error: 'Sababni tanlang' });
      const doc = await contentStore.load();
      const loc = locateItem(doc, contentType, contentId);
      if (!loc) return res.status(404).json({ error: 'Kontent topilmadi' });
      const rdoc = await reportStore.load();
      const uid = String(req.user.id);
      const cid = clampText(contentId, 80);
      if (rdoc.reports.some((r) => String(r.userId) === uid && r.contentType === contentType && r.contentId === cid)) {
        return res.status(409).json({ error: 'Bu element haqida allaqachon xabar yuborgansiz' });
      }
      const day = new Date().toISOString().slice(0, 10);
      const todayCount = rdoc.reports.filter((r) => String(r.userId) === uid && String(r.createdAt).startsWith(day)).length;
      if (todayCount >= 10) return res.status(429).json({ error: "Bugun uchun xabarlar limiti (10 ta) tugadi. Ertaga qayta urinib ko'ring." });
      const report = {
        id: `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        userId: uid,
        userName: clampText(req.user.name || '', 80),
        contentType,
        contentId: cid,
        contentText: clampText(itemText(loc, contentType, cid), 600),
        reason,
        comment: clampText(String(comment).trim(), 300),
        status: 'Yangi',
        createdAt: new Date().toISOString()
      };
      rdoc.reports.push(report);
      if (rdoc.reports.length > 5000) rdoc.reports = rdoc.reports.slice(-5000);
      reportStore.schedule(300);
      res.json({ success: true });
    } catch (err) {
      console.error('[learning] report error', err);
      res.status(500).json({ error: 'Xabar yuborilmadi' });
    }
  });

  // ---- admin: reports ----
  app.get('/api/admin/learning/reports/count', ...admin, async (req, res) => {
    const rdoc = await reportStore.load();
    res.json({ new: rdoc.reports.filter((r) => r.status === 'Yangi').length });
  });

  app.get('/api/admin/learning/reports', ...admin, async (req, res) => {
    const rdoc = await reportStore.load();
    const doc = await contentStore.load();
    const open = (r) => ['Yangi', "Ko'rib chiqilmoqda"].includes(r.status);
    const users = {};
    rdoc.reports.filter(open).forEach((r) => {
      const k = reportKey(r.contentType, r.contentId);
      (users[k] = users[k] || new Set()).add(String(r.userId));
    });
    const reports = [...rdoc.reports].reverse().map((r) => {
      const k = reportKey(r.contentType, r.contentId);
      const loc = locateItem(doc, r.contentType, r.contentId);
      return {
        ...r,
        key: k,
        attention: open(r) && (users[k]?.size || 0) >= 3,
        reporters: users[k]?.size || 0,
        currentText: loc ? itemText(loc, r.contentType, r.contentId) : '',
        exists: Boolean(loc)
      };
    });
    reports.sort((a, b) => Number(b.attention) - Number(a.attention));
    res.json({ reports, newCount: rdoc.reports.filter((r) => r.status === 'Yangi').length });
  });

  app.patch('/api/admin/learning/reports/:id', ...admin, async (req, res) => {
    const rdoc = await reportStore.load();
    const r = rdoc.reports.find((x) => x.id === req.params.id);
    if (!r) return res.status(404).json({ error: 'Xabar topilmadi' });
    const status = req.body?.status;
    if (!['Yangi', "Ko'rib chiqilmoqda", 'Hal qilindi', 'Rad etildi'].includes(status)) return res.status(400).json({ error: "Holat noto'g'ri" });
    r.status = status;
    r.updatedAt = new Date().toISOString();
    reportStore.schedule(200);
    res.json({ success: true, report: r });
  });

  // ---- admin: single item read / edit ----
  app.get('/api/admin/learning/ielts/item', ...admin, async (req, res) => {
    const doc = await contentStore.load();
    const loc = locateItem(doc, String(req.query.type), String(req.query.id));
    if (!loc) return res.status(404).json({ error: 'Element topilmadi' });
    res.json({ kind: loc.kind, id: loc.baseId, item: loc.item });
  });

  app.put('/api/admin/learning/ielts/item', ...admin, async (req, res) => {
    const { type, id, data } = req.body || {};
    const doc = await contentStore.load();
    const loc = locateItem(doc, type, id);
    if (!loc) return res.status(404).json({ error: 'Element topilmadi' });
    if (!data || typeof data !== 'object') return res.status(400).json({ error: "Ma'lumot yo'q" });
    let next = { ...data, id: loc.baseId, reviewed: true };
    if (loc.kind === 'vocab') next = tools.autoRepairVocab(next, loc.category.vocab);
    const errors = loc.validate(next);
    if (errors.length) return res.status(422).json({ error: 'Avtomatik tekshiruvdan o\'tmadi', errors });
    loc.set(next);
    touch(doc);
    contentStore.schedule(200);
    const resolved = await resolveReportsFor(loc.kind, loc.baseId, 'Tahrirlandi');
    res.json({ success: true, item: next, resolved });
  });

  // ---- admin: regenerate one item with AI (Gemini), validated before it is stored ----
  const SHAPES = {
    phrase: '{"term": string, "meaningUz": string (natural Uzbek, Latin script), "example": string (8-16 words, first person, natural)}',
    vocab: '{"term": string, "pos": "adj"|"noun"|"verb"|"phrase", "meaningUz": string, "definitionEn": string (1 simple sentence), "example": string (natural, 10-20 words, contains the term), "synonym": string, "cluster": string (keep the same)}',
    tfng: '{"title": string, "passage": string (4-5 sentences), "statements": [{"text": string, "answer": "TRUE"|"FALSE"|"NOT GIVEN", "explanationUz": string}] (exactly 5, mixed answers, each answer must follow strictly from the passage)}',
    article: '{"bodyEn": string (150-200 words, B2-C1, 2-3 paragraphs separated by \\n\\n, balanced analysis), "highlights": [{"phrase": string (exact substring of bodyEn), "uz": string}] (6-8), "keyIdeas": [{"text": string, "forQuestions": [question numbers]}] (3-4)}'
  };

  async function geminiJson(prompt) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.startsWith('gen-lang-client')) throw Object.assign(new Error("AI sozlanmagan (GEMINI_API_KEY yo'q)"), { status: 503 });
    const model = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
    const controller = new AbortController();
    const to = setTimeout(() => controller.abort(), 40000);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          systemInstruction: { parts: [{ text: 'You write IELTS Speaking learning content for Uzbek learners. Return only valid JSON in the requested shape. Uzbek must be natural Latin-script Uzbek; English must be natural and spoken-style.' }] },
          generationConfig: { temperature: 0.6, responseMimeType: 'application/json' }
        })
      });
      if (!r.ok) throw Object.assign(new Error(`AI xatosi (${r.status})`), { status: 502 });
      const data = await r.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      return JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, ''));
    } finally {
      clearTimeout(to);
    }
  }

  app.post('/api/admin/learning/ielts/regenerate', ...admin, async (req, res) => {
    const { type, id, reason = '', comment = '', save = true } = req.body || {};
    const doc = await contentStore.load();
    const loc = locateItem(doc, type, id);
    if (!loc) return res.status(404).json({ error: 'Element topilmadi' });
    const context = loc.kind === 'phrase'
      ? `Part 1 topic: "${loc.topic.title}". Questions: ${(loc.topic.questions || []).map((q) => q.text).join(' | ')}. Other phrases in this topic (do not repeat): ${(loc.topic.vocab || []).filter((v) => v.id !== loc.baseId).map((v) => v.term).join(', ')}.`
      : loc.kind === 'vocab'
        ? `Part 2 category: "${loc.category.title}". Other words in the category (do not repeat): ${(loc.category.vocab || []).filter((v) => v.id !== loc.baseId).map((v) => v.term).join(', ')}. Level B2-C1 / Band 6.5-8.`
        : loc.kind === 'tfng'
          ? `Part 2 category: "${loc.category.title}". Use some of these words: ${(loc.category.vocab || []).slice(0, 20).map((v) => v.term).join(', ')}.`
          : `Part 3 topic: "${loc.topic.title}". Questions: ${(loc.topic.questions || []).map((q) => `${q.order}. ${q.text}`).join(' | ')}. Cover several viewpoints (pros/cons, young/old, past/present, individual/society, Uzbekistan). Neutral analysis, not a ready answer.`;
    const prompt =
      `Rewrite this ${loc.kind} item so that it fixes the reported problem.\n${context}\n` +
      `Reported problem: ${clampText(reason, 80)}${comment ? ` — "${clampText(comment, 300)}"` : ''}\n` +
      `Current item: ${JSON.stringify(loc.item)}\nReturn JSON exactly in this shape: ${SHAPES[loc.kind]}`;
    try {
      let next = null;
      let errors = [];
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const gen = await geminiJson(attempt ? `${prompt}\nYour previous answer failed these checks, fix them: ${errors.join('; ')}` : prompt);
        next = { ...loc.item, ...gen, id: loc.baseId, reviewed: true };
        if (loc.kind === 'vocab') { delete next.exampleGap; delete next.gapAnswer; next = tools.autoRepairVocab(next, loc.category.vocab); }
        if (loc.kind === 'article') next.readingTimeMin = Math.max(1, Math.round(tools.words(next.bodyEn) / 180));
        errors = loc.validate(next);
        if (!errors.length) break;
      }
      if (errors.length) return res.status(422).json({ error: "AI varianti avtomatik tekshiruvdan o'tmadi", errors, item: next });
      if (!save) return res.json({ success: true, item: next, saved: false });
      loc.set(next);
      touch(doc);
      contentStore.schedule(200);
      const resolved = await resolveReportsFor(loc.kind, loc.baseId, 'AI bilan qayta generatsiya qilindi');
      res.json({ success: true, item: next, saved: true, resolved });
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message || 'Qayta generatsiya qilinmadi' });
    }
  });

  app.get('/api/admin/learning/ielts/validate', ...admin, async (req, res) => {
    const doc = await contentStore.load();
    res.json(tools.validateIelts(doc.ielts || {}));
  });

  // server.js calls flushAll() from its SIGTERM/SIGINT handler
  const flushAll = () => Promise.all([contentStore.flush(), progressStore.flush(), reportStore.flush()]);
  return { flushAll, buildSeed };
};

module.exports.buildSeed = buildSeed;
module.exports.heuristicSpeechCheck = heuristicSpeechCheck;
