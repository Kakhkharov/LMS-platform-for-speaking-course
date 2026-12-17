// Shared data layer for Grammar + IELTS Speaking.
// - Content is cached in localStorage (instant first paint, works offline) and refreshed
//   in the background with an ETag check.
// - Progress is written locally first, then synced; failed writes are queued and retried
//   when the connection comes back, so exercises keep working through short outages.

const API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL !== undefined && import.meta.env?.VITE_API_URL !== '')
    ? import.meta.env.VITE_API_URL
    : ((typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
        ['5173', '5174', '5175'].includes(window.location.port))
        ? 'http://localhost:5000'
        : '');

const token = () => localStorage.getItem('student_token') || '';
const authHeaders = () => (token() ? { Authorization: `Bearer ${token()}` } : {});
// v2: eski (versiya raqamiga bog'langan) keshlar bekor qilinadi
// v3: drops copies cached while revalidation was broken by CORS
const CONTENT_KEY = (m) => `practise_learning_content_v3_${m}`;
const PROGRESS_KEY = 'practise_learning_progress';
const QUEUE_KEY = 'practise_learning_queue';

const readLS = (k, fb) => {
  try {
    const v = localStorage.getItem(k);
    return v ? JSON.parse(v) : fb;
  } catch (e) {
    return fb;
  }
};
const writeLS = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* quota */ }
};

// ---------------- content ----------------
try {
  if (typeof localStorage !== 'undefined') ['grammar', 'ielts'].forEach((m) => { localStorage.removeItem(`practise_learning_content_${m}`); localStorage.removeItem(`practise_learning_content_v2_${m}`); });
} catch (e) { /* ignore */ }

export function getCachedContent(module) {
  return readLS(CONTENT_KEY(module), null);
}

export async function fetchContent(module) {
  const cached = getCachedContent(module);
  // The ETag goes in the query string: a custom If-None-Match header triggers a CORS preflight
  // that the API used to reject, which left students stuck on an old cached copy.
  const qs = cached?.etag ? `?etag=${encodeURIComponent(cached.etag)}` : '';
  const res = await fetch(`${API_BASE}/api/learning/content/${module}${qs}`, { headers: authHeaders(), cache: 'no-store' });
  if (res.status === 304 && cached) return cached;
  if (!res.ok) throw new Error('content load failed');
  const data = await res.json();
  writeLS(CONTENT_KEY(module), data);
  return data;
}

// ---------------- progress ----------------
export function getLocalProgress() {
  return readLS(PROGRESS_KEY, { grammar: {}, ielts: {} });
}

export async function fetchProgress() {
  const local = getLocalProgress();
  if (!token()) return local;
  try {
    const res = await fetch(`${API_BASE}/api/learning/progress`, { headers: authHeaders() });
    if (!res.ok) return local;
    const remote = await res.json();
    // merge: newer lastActivity wins per topic
    const merged = { grammar: { ...(remote.grammar || {}) }, ielts: { ...(remote.ielts || {}) } };
    ['grammar', 'ielts'].forEach((m) => {
      Object.entries(local[m] || {}).forEach(([id, p]) => {
        const r = merged[m][id];
        if (!r || String(p.lastActivity || '') > String(r.lastActivity || '')) merged[m][id] = p;
      });
    });
    writeLS(PROGRESS_KEY, merged);
    flushQueue();
    return merged;
  } catch (e) {
    return local;
  }
}

export function saveProgress(module, topicId, patch) {
  const all = getLocalProgress();
  if (!all[module]) all[module] = {};
  const prev = all[module][topicId] || {};
  const next = {
    ...prev,
    ...patch,
    setScores: { ...(prev.setScores || {}), ...(patch.setScores || {}) },
    answers: { ...(prev.answers || {}), ...(patch.answers || {}) },
    vocabState: { ...(prev.vocabState || {}), ...(patch.vocabState || {}) },
    gameScores: { ...(prev.gameScores || {}) },
    mastered: Boolean(prev.mastered) || Boolean(patch.mastered),
    viewed: Boolean(prev.viewed) || Boolean(patch.viewed),
    lastActivity: new Date().toISOString()
  };
  Object.entries(patch.gameScores || {}).forEach(([g, v]) => {
    next.gameScores[g] = Math.max(Number(v) || 0, Number(prev.gameScores?.[g]) || 0);
  });
  all[module][topicId] = next;
  writeLS(PROGRESS_KEY, all);
  const queue = readLS(QUEUE_KEY, []);
  queue.push({ module, topicId, patch, at: Date.now() });
  writeLS(QUEUE_KEY, queue.slice(-200));
  flushQueue();
  return all;
}

let flushing = false;
export async function flushQueue() {
  if (flushing || !token() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  flushing = true;
  try {
    let queue = readLS(QUEUE_KEY, []);
    while (queue.length) {
      const item = queue[0];
      const res = await fetch(`${API_BASE}/api/learning/progress/${item.module}/${encodeURIComponent(item.topicId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(item.patch)
      });
      if (!res.ok && res.status !== 400 && res.status !== 404) break;
      queue = readLS(QUEUE_KEY, []).slice(1);
      writeLS(QUEUE_KEY, queue);
    }
  } catch (e) {
    /* offline: try again later */
  } finally {
    flushing = false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => flushQueue());
}

// ---------------- XP / gamification (existing endpoint) ----------------
const PENDING_AWARDS = 'practise_learning_pending_awards';

export async function award({ type, eventKey, xp, coins = 0, meta = null }) {
  if (!token()) return null;
  try {
    const res = await fetch(`${API_BASE}/api/gamification/award`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ type, eventKey, xp, coins, meta })
    });
    if (res.ok) return await res.json();
  } catch (e) {
    const pending = readLS(PENDING_AWARDS, []);
    if (!pending.some((p) => p.eventKey === eventKey)) pending.push({ type, eventKey, xp, coins, meta });
    writeLS(PENDING_AWARDS, pending);
  }
  return null;
}

export async function flushPendingAwards(onStats) {
  const pending = readLS(PENDING_AWARDS, []);
  if (!pending.length || !token()) return;
  writeLS(PENDING_AWARDS, []);
  for (const p of pending) {
    const r = await award(p);
    if (r?.userStats && onStats) onStats(r.userStats, r.alreadyAwarded ? null : r.awarded, 'XP');
  }
}

// ---------------- speaking evaluation ----------------
export async function evaluateSpeech({ transcript, target, prompt, checkPattern }) {
  try {
    const res = await fetch(`${API_BASE}/api/learning/evaluate-speech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ transcript, target, prompt, checkPattern })
    });
    if (res.ok) return await res.json();
  } catch (e) { /* offline -> local check */ }
  let used = false;
  try { used = checkPattern ? new RegExp(checkPattern, 'i').test(transcript || '') : false; } catch (e) { used = false; }
  const words = String(transcript || '').trim().split(/\s+/).filter(Boolean).length;
  return {
    used,
    score: (used ? 50 : 0) + (words >= 4 ? 30 : 0) + (words >= 12 ? 20 : 0),
    feedbackUz: used ? "Strukturani ishlatdingiz (oflayn tekshiruv)." : "Struktura topilmadi (oflayn tekshiruv). Qayta urinib ko'ring.",
    engine: 'offline'
  };
}

// ---------------- spaced repetition helpers ----------------
export const DAY = 24 * 3600 * 1000;
export const addDays = (n) => new Date(Date.now() + n * DAY).toISOString();
export const isDue = (iso) => Boolean(iso) && new Date(iso).getTime() <= Date.now();

export { API_BASE };

// ---------------- content error reports ("Xato haqida xabar berish") ----------------
const REPORTED_KEY = 'practise_reported_items';
const REPORT_EVENT = 'practise-reported-change';
export const reportKey = (type, id) => `${type}:${id}`;
export function getReportedKeys() {
  return new Set(readLS(REPORTED_KEY, []));
}
function markReported(key) {
  const s = getReportedKeys();
  s.add(key);
  writeLS(REPORTED_KEY, [...s]);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(REPORT_EVENT));
}
export function onReportedChange(fn) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(REPORT_EVENT, fn);
  return () => window.removeEventListener(REPORT_EVENT, fn);
}
export async function syncReportedKeys() {
  if (!token()) return;
  try {
    const res = await fetch(`${API_BASE}/api/learning/reports/mine`, { headers: authHeaders() });
    if (!res.ok) return;
    const j = await res.json();
    const merged = new Set([...getReportedKeys(), ...(j.keys || [])]);
    writeLS(REPORTED_KEY, [...merged]);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(REPORT_EVENT));
  } catch (e) { /* offline */ }
}
export async function sendReport({ contentType, contentId, reason, comment }) {
  if (!token()) throw new Error('Xabar yuborish uchun tizimga kiring');
  const res = await fetch(`${API_BASE}/api/learning/reports`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ contentType, contentId, reason, comment })
  });
  const j = await res.json().catch(() => ({}));
  if (res.ok || res.status === 409) markReported(reportKey(contentType, contentId));
  if (!res.ok) throw new Error(j.error || 'Xabar yuborilmadi');
  return j;
}
