// IELTS Speaking content tools:
//  - enrichIelts(): fills derived/missing fields (emoji, cluster, exampleGap, distractors,
//    article paragraphs, reading time, key idea → question links) without touching admin edits.
//  - validateIelts() / validateItem(): automatic quality checks that replace human approval.
//    Fields that can be derived (exampleGap, distractors) are regenerated automatically when
//    they fail; anything else is reported so the admin can edit or regenerate it with AI.

const PART2_CLUSTERS = {
  person: ['Appearance', 'Personality', 'Relationship & feelings', 'Achievements & career'],
  place: ['Atmosphere', 'Appearance & architecture', 'Activities', 'Feelings & why it matters'],
  thing: ['Appearance & features', 'Function & use', 'Value & ownership', 'Feelings'],
  event: ['Atmosphere', 'What happened (sequence)', 'Emotions', 'Why memorable'],
  experience: ['Challenge & process', 'Emotions', 'Outcome & lessons', 'Time & frequency']
};
const VOCAB_TARGET = { person: 32, place: 28, thing: 28, event: 28, experience: 28 };
const POS = ['adj', 'noun', 'verb', 'phrase'];
const GAP = '____';

const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// tiny stable hash so derived choices (distractors) do not change between restarts
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// "go out of one's way" → regex that also matches "went out of her way" is not possible in general,
// so only the literal term (with someone/one's placeholders) is matched here; inflected forms come
// from content/phase3/enrich.json ("gaps").
function termRegex(term) {
  const body = escapeRe(term)
    .replace(/one's|someone's/gi, "\\w+'?s?")
    .replace(/someone/gi, '\\w+')
    .replace(/\s+/g, '\\s+');
  return new RegExp(`\\b${body}\\b`, 'i');
}

function deriveGap(v) {
  const re = termRegex(v.term || '');
  const m = String(v.example || '').match(re);
  if (!m) return null;
  return { exampleGap: v.example.replace(re, GAP), gapAnswer: m[0] };
}

function deriveDistractors(v, pool) {
  const others = pool.filter((x) => x.id !== v.id && x.term && norm(x.term) !== norm(v.term));
  const rank = (x) => hash(`${v.id}|${x.id}`);
  const same = others.filter((x) => x.pos === v.pos).sort((a, b) => rank(a) - rank(b));
  const rest = others.filter((x) => x.pos !== v.pos).sort((a, b) => rank(a) - rank(b));
  return [...same, ...rest].slice(0, 3).map((x) => x.term);
}

function splitParagraphs(text) {
  return String(text || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

// ---------- enrichment (fill only what is missing) ----------
function enrichIelts(ielts, enrich = {}) {
  let changed = 0;
  const set = (obj, key, val) => {
    if (val === undefined || val === null) return;
    if (obj[key] === undefined || obj[key] === '' || (Array.isArray(obj[key]) && !obj[key].length)) { obj[key] = val; changed += 1; }
  };
  (ielts.topics || []).forEach((t) => {
    if (t.part === 1) set(t, 'emoji', (enrich.emoji || {})[t.id]);
    if (t.part === 3 && t.article) {
      const a = t.article;
      const e = (enrich.articles || {})[t.id];
      if (e && Array.isArray(e.paragraphs) && splitParagraphs(a.bodyEn).length < 2 && e.paragraphs.join(' ') === a.bodyEn) {
        a.bodyEn = e.paragraphs.join('\n\n');
        changed += 1;
      }
      if (e && Array.isArray(e.keyIdeas) && (a.keyIdeas || []).some((k) => typeof k === 'string')) {
        a.keyIdeas = (a.keyIdeas || []).map((k, i) => {
          if (typeof k !== 'string') return k;
          const m = e.keyIdeas.find((x) => x.text === k) || e.keyIdeas[i];
          return { text: k, forQuestions: (m && m.text === k ? m.forQuestions : []) || [] };
        });
        changed += 1;
      }
      set(a, 'readingTimeMin', Math.max(1, Math.round(words(a.bodyEn) / 180)));
    }
  });
  Object.entries(ielts.categories || {}).forEach(([catId, c]) => {
    const pool = c.vocab || [];
    pool.forEach((v) => {
      set(v, 'cluster', (enrich.clusters || {})[v.id]);
      if (!v.exampleGap) {
        const g = (enrich.gaps || {})[v.id] || deriveGap(v);
        if (g) { v.exampleGap = g.exampleGap; v.gapAnswer = g.gapAnswer; changed += 1; }
      }
      if (!Array.isArray(v.distractors) || v.distractors.length < 3) { v.distractors = deriveDistractors(v, pool); changed += 1; }
    });
    if (!c.clusters && PART2_CLUSTERS[catId]) { c.clusters = PART2_CLUSTERS[catId]; changed += 1; }
  });
  return changed;
}

// ---------- validation ----------
function validateVocabItem(v, catId, pool = []) {
  const e = [];
  ['id', 'term', 'pos', 'meaningUz', 'definitionEn', 'example', 'exampleGap', 'cluster'].forEach((k) => { if (!String(v[k] || '').trim()) e.push(`${k} bo'sh`); });
  if (v.pos && !POS.includes(v.pos)) e.push(`pos noto'g'ri: ${v.pos}`);
  if (PART2_CLUSTERS[catId] && v.cluster && !PART2_CLUSTERS[catId].includes(v.cluster)) e.push(`cluster noto'g'ri: ${v.cluster}`);
  if (v.exampleGap) {
    if ((v.exampleGap.match(/____/g) || []).length !== 1) e.push("exampleGap'da bitta ____ bo'lishi kerak");
    else if (v.gapAnswer && v.exampleGap.replace(GAP, v.gapAnswer) !== v.example) e.push("exampleGap misol gapga mos emas");
    else if (!v.gapAnswer && !termRegex(v.term).test(v.exampleGap.replace(GAP, v.term))) e.push('exampleGap da term joyi topilmadi');
  }
  if (!Array.isArray(v.distractors) || v.distractors.length !== 3) e.push("distractors 3 ta bo'lishi kerak");
  else {
    if (v.distractors.some((d) => norm(d) === norm(v.term))) e.push("distractors ichida to'g'ri javob bor");
    if (new Set(v.distractors.map(norm)).size !== 3) e.push('distractors takrorlangan');
  }
  const ex = words(v.example);
  if (ex < 6 || ex > 30) e.push(`misol gap uzunligi g'alati (${ex} so'z)`);
  if (pool.some((x) => x !== v && x.id !== v.id && norm(x.term) === norm(v.term))) e.push('kategoriya ichida takroriy so\'z');
  return e;
}

function validateTfng(p) {
  const e = [];
  if (!String(p.passage || '').trim()) e.push("matn bo'sh");
  const n = words(p.passage);
  if (n < 40 || n > 160) e.push(`matn uzunligi g'alati (${n} so'z)`);
  if (!Array.isArray(p.statements) || p.statements.length < 5) e.push("kamida 5 ta tasdiq kerak");
  (p.statements || []).forEach((s, i) => {
    if (!String(s.text || '').trim()) e.push(`${i + 1}-tasdiq bo'sh`);
    if (!['TRUE', 'FALSE', 'NOT GIVEN'].includes(String(s.answer || '').toUpperCase())) e.push(`${i + 1}-tasdiq javobi noto'g'ri: ${s.answer}`);
    if (!String(s.explanationUz || '').trim()) e.push(`${i + 1}-tasdiq izohi yo'q`);
  });
  const kinds = new Set((p.statements || []).map((s) => String(s.answer || '').toUpperCase()));
  if (kinds.size < 2) e.push('javoblar xilma-xil emas');
  return e;
}

function validatePhrase(v) {
  const e = [];
  ['id', 'term', 'meaningUz', 'example'].forEach((k) => { if (!String(v[k] || '').trim()) e.push(`${k} bo'sh`); });
  const n = words(v.example);
  if (v.example && (n < 6 || n > 20)) e.push(`misol gap uzunligi g'alati (${n} so'z)`);
  return e;
}

function validateArticle(a, topic) {
  const e = [];
  const n = words(a.bodyEn);
  const qn = (topic.questions || []).length;
  const min = qn <= 2 ? 120 : 150;
  if (n < min || n > 210) e.push(`maqola ${n} so'z (${min}-200 kerak)`);
  const paras = splitParagraphs(a.bodyEn).length;
  if (paras > 3) e.push(`${paras} ta paragraf (2-3 kerak)`);
  if (!Array.isArray(a.keyIdeas) || a.keyIdeas.length < 3 || a.keyIdeas.length > 4) e.push("3-4 ta asosiy g'oya kerak");
  (a.keyIdeas || []).forEach((k, i) => {
    if (typeof k === 'string') { e.push(`${i + 1}-g'oya savollarga bog'lanmagan`); return; }
    if (!String(k.text || '').trim()) e.push(`${i + 1}-g'oya bo'sh`);
    const bad = (k.forQuestions || []).filter((q) => !(topic.questions || []).some((x) => Number(x.order) === Number(q)));
    if (!(k.forQuestions || []).length) e.push(`${i + 1}-g'oya savollarga bog'lanmagan`);
    if (bad.length) e.push(`${i + 1}-g'oyada mavjud bo'lmagan savol: ${bad.join(', ')}`);
  });
  (a.highlights || []).forEach((h) => { if (h.phrase && !a.bodyEn.includes(h.phrase)) e.push(`"${h.phrase}" iborasi matnda yo'q`); });
  return e;
}

// Whole-module check. Returns { errors: [{type, id, messages}], stats }.
function validateIelts(ielts) {
  const errors = [];
  const push = (type, id, messages) => { if (messages.length) errors.push({ type, id, messages }); };
  const p1 = (ielts.topics || []).filter((t) => t.part === 1 && (t.status || 'published') === 'published');
  const allPhrases = new Map();
  p1.forEach((t) => {
    const n = (t.vocab || []).length;
    if (n < 3 || n > 4) push('topic', t.id, [`Part 1 mavzusida ${n} ta ibora (3-4 kerak)`]);
    if (!t.emoji) push('topic', t.id, ["emoji yo'q"]);
    (t.vocab || []).forEach((v) => {
      const msgs = validatePhrase(v);
      const k = norm(v.term);
      if (allPhrases.has(k) && allPhrases.get(k) !== t.id) msgs.push(`ibora ${allPhrases.get(k)} mavzusida ham bor`);
      allPhrases.set(k, t.id);
      push('phrase', v.id, msgs);
    });
  });
  Object.entries(ielts.categories || {}).forEach(([catId, c]) => {
    const n = (c.vocab || []).length;
    if (VOCAB_TARGET[catId] && n !== VOCAB_TARGET[catId]) push('category', catId, [`${n} ta so'z (${VOCAB_TARGET[catId]} kerak)`]);
    if ((c.tfng || []).length < 2) push('category', catId, ['kamida 2 ta T/F/NG matn kerak']);
    (c.vocab || []).forEach((v) => push('vocab', v.id, validateVocabItem(v, catId, c.vocab)));
    (c.tfng || []).forEach((p) => push('tfng', p.id, validateTfng(p)));
  });
  (ielts.topics || []).filter((t) => t.part === 3 && (t.status || 'published') === 'published').forEach((t) => {
    if (!t.article) push('article', t.id, ["maqola yo'q"]);
    else push('article', t.id, validateArticle(t.article, t));
  });
  return { ok: errors.length === 0, errors };
}

// Re-derive the fields the program can produce itself (auto "regeneration" for failing items).
function autoRepairVocab(v, pool) {
  const fresh = { ...v };
  delete fresh.exampleGap; delete fresh.gapAnswer; delete fresh.distractors;
  const g = deriveGap(fresh);
  if (g) { fresh.exampleGap = g.exampleGap; fresh.gapAnswer = g.gapAnswer; } else if (v.exampleGap && v.gapAnswer) { fresh.exampleGap = v.exampleGap; fresh.gapAnswer = v.gapAnswer; }
  fresh.distractors = deriveDistractors(fresh, pool);
  return fresh;
}

module.exports = {
  PART2_CLUSTERS,
  VOCAB_TARGET,
  enrichIelts,
  validateIelts,
  validateVocabItem,
  validateTfng,
  validatePhrase,
  validateArticle,
  autoRepairVocab,
  deriveGap,
  deriveDistractors,
  splitParagraphs,
  words
};
