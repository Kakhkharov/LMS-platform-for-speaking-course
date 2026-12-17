import React, { useCallback, useEffect, useMemo, useState } from 'react';

const API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL !== undefined && import.meta.env?.VITE_API_URL !== '')
    ? import.meta.env.VITE_API_URL
    : ((typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
        ['5173', '5174', '5175'].includes(window.location.port))
        ? 'http://localhost:5000'
        : '');

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('admin_token') || localStorage.getItem('token') || ''}` });
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...authHeaders() },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const details = Array.isArray(data.errors) ? data.errors.slice(0, 8).map((e) => (typeof e === 'string' ? e : `${e.id}: ${(e.messages || []).join('; ')}`)) : [];
    throw new Error([data.error || `Xatolik (${res.status})`, ...details].join(' — '));
  }
  return data;
}

// AI regenerate of one IELTS item (validated on the server before it is stored)
function RegenButton({ type, id, notify, onDone, label = 'AI' }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      title="AI bilan qayta generatsiya qilish"
      onClick={async (e) => {
        e.stopPropagation();
        const comment = window.prompt("AI uchun izoh (ixtiyoriy): nimani o'zgartirish kerak?", '');
        if (comment === null) return;
        setBusy(true);
        try {
          const r = await api('/api/admin/learning/ielts/regenerate', { method: 'POST', body: { type, id, reason: 'Boshqa', comment } });
          notify(`Qayta generatsiya qilindi${r.resolved ? ` · ${r.resolved} ta xabar hal qilindi` : ''}`);
          onDone?.();
        } catch (err) { notify(err.message); } finally { setBusy(false); }
      }}
      className="ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-violet-600 text-white hover:bg-violet-500 cursor-pointer disabled:opacity-50 align-middle"
    >
      {busy ? '...' : `↻ ${label}`}
    </button>
  );
}

const BADGES = [
  { value: 'yangi', label: 'Yangi', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' },
  { value: 'doimiy', label: 'Doimiy', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300' },
  { value: 'eski', label: 'Eski', cls: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300' }
];
const CATEGORIES = [
  { value: 'person', label: 'Person' },
  { value: 'place', label: 'Place' },
  { value: 'thing', label: 'Thing' },
  { value: 'event', label: 'Time / Event' },
  { value: 'experience', label: 'Experience' }
];
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const TRACKS = [
  { value: 'core', label: 'Core Grammar' },
  { value: 'speaking', label: 'Grammar for Speaking' },
  { value: 'advanced', label: 'Advanced Structures' }
];

// ---- counting unreviewed items inside a topic ----
function unreviewedCount(t) {
  let n = t.reviewed === false ? 1 : 0;
  (t.exercises || []).forEach((e) => { if (e.reviewed === false) n += 1; });
  (t.vocab || []).forEach((v) => { if (v.reviewed === false) n += 1; });
  if (t.article && t.article.reviewed === false) n += 1;
  return n;
}

// ---- CSV ----
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...rest] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return rest.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] || '').trim()])));
}

// CSV rows -> import payload. Supported headers:
//   grammar exercises : topicId,set,type,prompt,options,answer,explanationUz   (options separated by |)
//   grammar topics    : id,trackId,level,title,descriptionUz,formula,icon,ruleUz,ruleEn
//   ielts questions   : topicId,question
//   ielts vocab       : topicId|category,term,meaningUz,example[,pos,definitionEn,synonym]
function csvToImport(module, rows, current) {
  const byId = Object.fromEntries((current.topics || []).map((t) => [t.id, JSON.parse(JSON.stringify(t))]));
  const categories = {};
  if (!rows.length) throw new Error("CSV bo'sh");
  const h = Object.keys(rows[0]);
  rows.forEach((r, i) => {
    if (h.includes('type') && h.includes('topicId')) {
      const t = byId[r.topicId];
      if (!t) throw new Error(`${i + 2}-qator: ${r.topicId} mavzusi topilmadi`);
      t.exercises = t.exercises || [];
      t.exercises.push({
        id: `${r.topicId}-csv-${Date.now().toString(36)}-${i}`,
        set: Number(r.set) || 1,
        type: r.type,
        prompt: r.prompt,
        ...(r.options ? { options: r.options.split('|').map((s) => s.trim()) } : {}),
        answer: r.answer,
        explanationUz: r.explanationUz,
        reviewed: true
      });
    } else if (h.includes('title') && h.includes('id')) {
      byId[r.id] = {
        ...(byId[r.id] || {}),
        id: r.id,
        trackId: r.trackId || 'core',
        level: r.level || 'B1',
        title: r.title,
        descriptionUz: r.descriptionUz,
        formula: r.formula,
        icon: r.icon || 'spellcheck',
        xpReward: 15,
        status: 'published',
        reviewed: true,
        lesson: { ...((byId[r.id] || {}).lesson || {}), ruleUz: r.ruleUz, ruleEn: r.ruleEn },
        exercises: (byId[r.id] || {}).exercises || []
      };
    } else if (h.includes('question') && h.includes('topicId')) {
      const t = byId[r.topicId];
      if (!t) throw new Error(`${i + 2}-qator: ${r.topicId} topilmadi`);
      t.questions = t.questions || [];
      t.questions.push({ order: t.questions.length + 1, text: r.question });
    } else if (h.includes('term')) {
      const item = { id: `v-${Date.now().toString(36)}-${i}`, term: r.term, meaningUz: r.meaningUz, example: r.example, pos: r.pos, definitionEn: r.definitionEn, synonym: r.synonym, reviewed: true };
      if (r.category) {
        categories[r.category] = categories[r.category] || { vocab: [...((current.categories || {})[r.category]?.vocab || [])] };
        categories[r.category].vocab.push(item);
      } else {
        const t = byId[r.topicId];
        if (!t) throw new Error(`${i + 2}-qator: ${r.topicId} topilmadi`);
        t.vocab = [...(t.vocab || []), item];
      }
    } else {
      throw new Error("CSV sarlavhalari tanilmadi. Yo'riqnomaga qarang.");
    }
  });
  const touched = Object.values(byId);
  return { topics: touched, categories: Object.keys(categories).length ? categories : null, mode: 'merge' };
}

// ---- small UI bits ----
const Btn = ({ children, onClick, tone = 'default', disabled, title, type = 'button' }) => {
  const tones = {
    default: 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400',
    primary: 'bg-indigo-600 text-white hover:bg-indigo-500',
    success: 'bg-emerald-600 text-white hover:bg-emerald-500',
    danger: 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 border border-rose-200 dark:border-rose-900 hover:bg-rose-100'
  };
  return (
    <button type={type} title={title} disabled={disabled} onClick={onClick} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 ${tones[tone]}`}>
      {children}
    </button>
  );
};
const inputCls = 'w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500';

// ---- quick-add forms (no code required) ----
function lines(s) { return String(s || '').split('\n').map((x) => x.trim()).filter(Boolean); }
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function GrammarForm({ onSave, onCancel }) {
  const [f, setF] = useState({ title: '', trackId: 'core', level: 'B1', formula: '', descriptionUz: '', icon: 'spellcheck', ruleUz: '', ruleEn: '', whenToUse: '', examples: '', mistakes: '', exercises: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const build = () => {
    const id = `${f.trackId}-${f.trackId === 'core' ? `${f.level.toLowerCase()}-` : ''}${slug(f.title)}`;
    const exercises = lines(f.exercises).map((l, i) => {
      const [setNo, type, prompt, options, answer, explanationUz] = l.split('|').map((x) => x.trim());
      return { id: `${id}-s${setNo}-${i + 1}`, set: Number(setNo) || 1, type, prompt, ...(options ? { options: options.split(';').map((x) => x.trim()) } : {}), answer, explanationUz };
    });
    return {
      id, trackId: f.trackId, level: f.level, title: f.title.trim(), descriptionUz: f.descriptionUz, formula: f.formula, icon: f.icon || 'spellcheck', order: 99, xpReward: 15, status: 'published', reviewed: true,
      lesson: {
        ruleUz: f.ruleUz, ruleEn: f.ruleEn, whenToUse: lines(f.whenToUse),
        examples: lines(f.examples).map((l) => { const [en, uz, hl] = l.split('|').map((x) => x.trim()); return { en, uz, highlight: hl ? [hl] : [] }; }),
        commonMistakes: lines(f.mistakes).map((l) => { const [wrong, right, noteUz] = l.split('|').map((x) => x.trim()); return { wrong, right, noteUz }; })
      },
      exercises
    };
  };
  return (
    <div className="space-y-3">
      <div className="grid sm:grid-cols-3 gap-2">
        <input className={inputCls} placeholder="Sarlavha (Present Perfect)" value={f.title} onChange={set('title')} />
        <select className={inputCls} value={f.trackId} onChange={set('trackId')}>{TRACKS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
        <select className={inputCls} value={f.level} onChange={set('level')}>{[...LEVELS, 'Band 7', 'Band 8', 'Band 9'].map((l) => <option key={l}>{l}</option>)}</select>
        <input className={inputCls} placeholder="Formula (have/has + V3)" value={f.formula} onChange={set('formula')} />
        <input className={inputCls} placeholder="Ikonka (Material Symbols nomi)" value={f.icon} onChange={set('icon')} />
        <input className={inputCls} placeholder="Qisqa tavsif (o'zbekcha)" value={f.descriptionUz} onChange={set('descriptionUz')} />
      </div>
      <textarea className={inputCls} rows={2} placeholder="Qoida (o'zbekcha, 1 gap)" value={f.ruleUz} onChange={set('ruleUz')} />
      <textarea className={inputCls} rows={2} placeholder="Rule (English, 1 sentence)" value={f.ruleEn} onChange={set('ruleEn')} />
      <textarea className={inputCls} rows={2} placeholder="Qachon ishlatiladi — har qatorda bitta punkt" value={f.whenToUse} onChange={set('whenToUse')} />
      <textarea className={inputCls} rows={3} placeholder="Misollar — har qatorda: English | O'zbekcha | ajratiladigan qism" value={f.examples} onChange={set('examples')} />
      <textarea className={inputCls} rows={2} placeholder="Odatiy xatolar — har qatorda: noto'g'ri | to'g'ri | sabab" value={f.mistakes} onChange={set('mistakes')} />
      <textarea className={inputCls} rows={4} placeholder={"Mashqlar — har qatorda: set | type | savol | variantlar (; bilan) | javob | izoh\n1 | mcq | She ___ here since 2019. | lives;has lived;lived | has lived | since bilan Present Perfect\n2 | errorcorrection | I have seen him yesterday. | | I saw him yesterday. | yesterday — Past Simple"} value={f.exercises} onChange={set('exercises')} />
      <p className="text-[10px] text-slate-500">Turlar: mcq, gapfill (savolda ___), errorcorrection, transform, reorder, speaking. Gapfill'da bir nechta bo'sh joy javoblari | bilan emas, " / " bilan... aniqroq tahrir uchun saqlagandan keyin JSON tahrirlovchidan foydalaning.</p>
      <div className="flex gap-2"><Btn tone="primary" disabled={!f.title.trim()} onClick={() => onSave(build())}>Saqlash</Btn><Btn onClick={onCancel}>Bekor qilish</Btn></div>
    </div>
  );
}

function IeltsForm({ onSave, onCancel, existing }) {
  const [f, setF] = useState({ part: '1', number: '', title: '', badge: 'yangi', period: 'September 2026 - April 2027', category: 'person', questions: '', prompt: '', bullets: '', vocab: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const part = Number(f.part);
  const build = () => {
    const number = Number(f.number) || (Math.max(0, ...existing.filter((t) => t.part === part).map((t) => t.number || 0)) + 1);
    const t = { id: `p${part}-${number}`, part, number, title: f.title.trim(), badge: f.badge, period: f.period, status: 'published', reviewed: true, order: number, needsReview: [] };
    if (part === 2) {
      t.cueCard = { prompt: f.prompt.trim(), bullets: lines(f.bullets) };
      t.category = f.category;
      t.linkedTopicId = `p3-${number}`;
      t.shortTitle = t.cueCard.prompt.replace(/^Describe\s+((an|a|the)\s+)?/i, '').replace(/\.$/, '');
    } else {
      t.questions = lines(f.questions).map((q, i) => ({ order: i + 1, text: q.replace(/^\d+\.\s*/, '') }));
      if (part === 3) t.linkedTopicId = `p2-${number}`;
    }
    if (part === 1) t.vocab = lines(f.vocab).map((l, i) => { const [term, meaningUz, example] = l.split('|').map((x) => x.trim()); return { id: `${t.id}-v${i + 1}`, term, meaningUz, example, reviewed: true }; });
    return t;
  };
  return (
    <div className="space-y-3">
      <div className="grid sm:grid-cols-3 gap-2">
        <select className={inputCls} value={f.part} onChange={set('part')}><option value="1">Part 1</option><option value="2">Part 2</option><option value="3">Part 3</option></select>
        <input className={inputCls} placeholder="Raqam (bo'sh = keyingisi)" value={f.number} onChange={set('number')} />
        <input className={inputCls} placeholder="Mavzu nomi" value={f.title} onChange={set('title')} />
        <select className={inputCls} value={f.badge} onChange={set('badge')}>{BADGES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</select>
        <input className={inputCls} placeholder="Davr (📅 qatori)" value={f.period} onChange={set('period')} />
        {part === 2 && <select className={inputCls} value={f.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>}
      </div>
      {part === 2 ? (
        <>
          <input className={inputCls} placeholder="Describe a person you ..." value={f.prompt} onChange={set('prompt')} />
          <textarea className={inputCls} rows={4} placeholder="You should say — har qatorda bitta punkt" value={f.bullets} onChange={set('bullets')} />
        </>
      ) : (
        <textarea className={inputCls} rows={5} placeholder="Savollar — har qatorda bitta" value={f.questions} onChange={set('questions')} />
      )}
      {part === 1 && <textarea className={inputCls} rows={3} placeholder="So'z/iboralar — har qatorda: Ibora | O'zbekcha ma'nosi | Example" value={f.vocab} onChange={set('vocab')} />}
      <div className="flex gap-2"><Btn tone="primary" disabled={!f.title.trim()} onClick={() => onSave(build())}>Saqlash</Btn><Btn onClick={onCancel}>Bekor qilish</Btn></div>
    </div>
  );
}

function JsonEditor({ value, onSave, onCancel, title }) {
  const [text, setText] = useState(() => JSON.stringify(value, null, 2));
  const [err, setErr] = useState('');
  return (
    <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3" onClick={onCancel}>
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h3 className="font-black text-sm text-slate-900 dark:text-white">{title}</h3><Btn onClick={onCancel}>Yopish</Btn></div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} className="w-full h-[65vh] font-mono text-[11px] p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100" />
        {err && <p className="text-xs text-rose-500 font-bold">{err}</p>}
        <div className="flex gap-2">
          <Btn tone="primary" onClick={() => { try { onSave(JSON.parse(text)); } catch (e) { setErr(`JSON xato: ${e.message}`); } }}>Saqlash</Btn>
          <Btn onClick={onCancel}>Bekor qilish</Btn>
        </div>
      </div>
    </div>
  );
}

// ---- preview of a topic for review (what students will see) ----
function TopicPreview({ t, module, notify, onChanged }) {
  if (module === 'grammar') {
    const l = t.lesson || {};
    return (
      <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5 pt-2">
        <p><b>Formula:</b> {t.formula}</p>
        {l.ruleUz && <p><b>Qoida:</b> {l.ruleUz}</p>}
        {(l.examples || []).slice(0, 6).map((e, i) => <p key={i}>• {e.en} <span className="text-slate-400">— {e.uz}</span></p>)}
        <p className="text-slate-400">{(t.exercises || []).length} ta mashq (set 1: {(t.exercises || []).filter((e) => Number(e.set) === 1).length}, set 2: {(t.exercises || []).filter((e) => Number(e.set) === 2).length}, set 3: {(t.exercises || []).filter((e) => Number(e.set) === 3).length})</p>
      </div>
    );
  }
  return (
    <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5 pt-2">
      {t.cueCard && <p><b>{t.cueCard.prompt}</b> — {(t.cueCard.bullets || []).join(' · ')}</p>}
      {(t.questions || []).map((q) => <p key={q.order}>{q.order}. {q.text}</p>)}
      {t.emoji && <p><b>Emoji:</b> {t.emoji}</p>}
      {(t.vocab || []).map((v) => <p key={v.id || v.term}>• <b>{v.term}</b> — {v.meaningUz} <span className="text-slate-400">({v.example})</span>{v.id && <RegenButton type="phrase" id={v.id} notify={notify} onDone={onChanged} />}</p>)}
      {t.article && (
        <>
          <p className="whitespace-pre-line"><b>Maqola ({t.article.readingTimeMin || 1} daqiqa):</b> <RegenButton type="article" id={t.id} notify={notify} onDone={onChanged} label="Maqolani AI bilan qayta yaratish" /><br />{t.article.bodyEn}</p>
          {(t.article.keyIdeas || []).map((k, i) => <p key={i}>💡 {typeof k === 'string' ? k : k.text} {typeof k !== 'string' && (k.forQuestions || []).length > 0 && <span className="text-indigo-500 font-bold">(Savol {k.forQuestions.join(', ')})</span>}</p>)}
        </>
      )}
    </div>
  );
}

function CategoryPanel({ cat, onChanged, notify }) {
  const [edit, setEdit] = useState(null);
  const [open, setOpen] = useState(false);
  const pending = 0;
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="text-xs font-black text-slate-900 dark:text-white">{cat.title}</p>
        <p className="text-[11px] text-slate-500">{(cat.vocab || []).length} so'z · {(cat.tfng || []).length} TFNG matn {pending > 0 && <span className="text-amber-600 font-bold">· {pending} tekshirilmagan</span>}</p>
      </div>
      <div className="flex gap-1.5">
        <Btn onClick={() => setOpen(!open)}>{open ? 'Yopish' : "Ro'yxat"}</Btn>
        <Btn onClick={() => setEdit({ vocab: cat.vocab || [], tfng: cat.tfng || [] })}>So'zlar / TFNG (JSON)</Btn>
      </div>
      {open && (
        <div className="w-full text-[11px] text-slate-600 dark:text-slate-300 space-y-1 max-h-80 overflow-y-auto pt-1">
          {(cat.vocab || []).map((v) => (
            <p key={v.id}>• <b>{v.term}</b> <span className="text-slate-400">[{v.cluster || '—'}]</span> — {v.meaningUz}<RegenButton type="vocab" id={v.id} notify={notify} onDone={onChanged} /></p>
          ))}
          {(cat.tfng || []).map((p) => (
            <p key={p.id}>📄 <b>{p.title || p.id}</b> ({(p.statements || []).length} tasdiq)<RegenButton type="tfng" id={p.id} notify={notify} onDone={onChanged} /></p>
          ))}
        </div>
      )}
      {edit && (
        <JsonEditor
          title={`${cat.title}: so'zlar va TFNG matnlari`}
          value={edit}
          onCancel={() => setEdit(null)}
          onSave={async (v) => { await api(`/api/admin/learning/ielts/categories/${cat.id}`, { method: 'PUT', body: v }); setEdit(null); notify('Saqlandi'); onChanged(); }}
        />
      )}
    </div>
  );
}

export default function AdminLearning() {
  const [module, setModule] = useState('grammar');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [filter, setFilter] = useState({ q: '', track: 'all', level: 'all', part: 'all', badge: 'all', onlyPending: false, onlyFlags: false });
  const [expanded, setExpanded] = useState(null);
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');

  const notify = (t) => { setMsg(t); setTimeout(() => setMsg(''), 3500); };
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api(`/api/admin/learning/${module}`));
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [module]);
  useEffect(() => { load(); }, [load]);

  const topics = useMemo(() => {
    const list = data?.topics || [];
    const q = filter.q.trim().toLowerCase();
    return list
      .filter((t) => (module === 'grammar'
        ? (filter.track === 'all' || t.trackId === filter.track) && (filter.level === 'all' || t.level === filter.level)
        : (filter.part === 'all' || String(t.part) === filter.part) && (filter.badge === 'all' || t.badge === filter.badge)))
      .filter((t) => !filter.onlyPending || unreviewedCount(t) > 0)
      .filter((t) => !filter.onlyFlags || (t.needsReview || []).length > 0)
      .filter((t) => !q || JSON.stringify([t.title, t.id, t.formula, t.questions, t.cueCard]).toLowerCase().includes(q))
      .sort((a, b) => (module === 'ielts' ? (a.part - b.part) || (a.number - b.number) : String(a.trackId).localeCompare(b.trackId) || String(a.level).localeCompare(b.level) || (a.order || 0) - (b.order || 0)));
  }, [data, filter, module]);

  const allTopics = data?.topics || [];
  const pendingTotal = allTopics.reduce((a, t) => a + unreviewedCount(t), 0) +
    Object.values(data?.categories || {}).reduce((a, c) => a + [...(c.vocab || []), ...(c.tfng || [])].filter((x) => x.reviewed === false).length, 0);
  const flagsTotal = allTopics.filter((t) => (t.needsReview || []).length).length;

  const patch = async (t, body, note) => {
    try {
      await api(`/api/admin/learning/${module}/topics/${encodeURIComponent(t.id)}`, { method: 'PATCH', body });
      if (note) notify(note);
      load();
    } catch (e) { notify(e.message); }
  };

  const runImport = async (text, fileName = '') => {
    try {
      let payload;
      const trimmed = text.trim();
      if (fileName.endsWith('.csv') || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
        payload = csvToImport(module, parseCsv(trimmed), data);
      } else {
        const parsed = JSON.parse(trimmed);
        payload = Array.isArray(parsed) ? { topics: parsed, mode: 'merge' } : { topics: parsed.topics || [], categories: parsed.categories || null, mode: parsed.mode || 'merge' };
      }
      const r = await api(`/api/admin/learning/${module}/import`, { method: 'POST', body: payload });
      notify(`Import: ${r.added} ta yangi, ${r.updated} ta yangilandi${(r.warnings || []).length ? ` · ogohlantirish: ${r.warnings.map((w) => `${w.id}: ${w.messages.join('; ')}`).join(' | ')}` : ''}`);
      setImportOpen(false);
      setImportText('');
      load();
    } catch (e) { notify(`Import xatosi: ${e.message}`); }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `practise-${module}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const sel = (k, opts) => (
    <select className={`${inputCls.replace('w-full', 'w-auto')}`} value={filter[k]} onChange={(e) => setFilter({ ...filter, [k]: e.target.value })}>
      {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );

  return (
    <div className="space-y-4 pb-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2"><span className="material-symbols-outlined text-indigo-500">school</span> O'quv kontenti</h1>
          <p className="text-xs text-slate-500 mt-0.5">{module === 'grammar' ? "Grammar: tekshirish, tasdiqlash, qo'shish, import. Tekshirilmagan kontent studentlarga ko'rinmaydi." : "IELTS Speaking: tahrirlash, AI bilan qayta yaratish, import. Tasdiqlash bosqichi yo'q — har bir o'zgarish saqlashdan oldin avtomatik tekshiriladi va darhol saytda ko'rinadi."}</p>
        </div>
        <div className="flex gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
          {[{ v: 'grammar', l: 'Grammar' }, { v: 'ielts', l: 'IELTS Speaking' }].map((m) => (
            <button key={m.v} type="button" onClick={() => { setModule(m.v); setExpanded(null); }} className={`px-4 py-1.5 rounded-xl text-xs font-black cursor-pointer ${module === m.v ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-sm' : 'text-slate-500'}`}>{m.l}</button>
          ))}
        </div>
      </div>

      {msg && <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold">{msg}</div>}
      {error && <div className="px-3 py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold">{error}</div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3"><p className="text-[10px] font-bold text-slate-500">Mavzular</p><p className="text-xl font-black text-slate-900 dark:text-white">{allTopics.length}</p></div>
        {module === 'grammar' ? <button type="button" onClick={() => setFilter({ ...filter, onlyPending: !filter.onlyPending })} className={`text-left rounded-2xl border p-3 cursor-pointer ${filter.onlyPending ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'}`}><p className="text-[10px] font-bold text-amber-600">Tekshirish navbati</p><p className="text-xl font-black text-slate-900 dark:text-white">{pendingTotal}</p></button> : (
          <button type="button" onClick={async () => { try { const r = await api('/api/admin/learning/ielts/validate'); notify(r.ok ? "Avtomatik tekshiruv: hammasi talablarga mos" : `Avtomatik tekshiruv: ${r.errors.length} ta muammo — ${r.errors.slice(0, 5).map((e) => `${e.id}: ${e.messages.join('; ')}`).join(' | ')}`); } catch (e) { notify(e.message); } }} className="text-left rounded-2xl border p-3 cursor-pointer bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-400"><p className="text-[10px] font-bold text-indigo-600">Avtomatik tekshiruv</p><p className="text-sm font-black text-slate-900 dark:text-white">Tekshirish</p></button>
        )}
        <button type="button" onClick={() => setFilter({ ...filter, onlyFlags: !filter.onlyFlags })} className={`text-left rounded-2xl border p-3 cursor-pointer ${filter.onlyFlags ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/30' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'}`}><p className="text-[10px] font-bold text-rose-600">"Tekshirish kerak" belgisi</p><p className="text-xl font-black text-slate-900 dark:text-white">{flagsTotal}</p></button>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap gap-1.5 items-center">
          <Btn tone="primary" onClick={() => setAdding(true)}>+ Yangi mavzu</Btn>
          <Btn onClick={() => setImportOpen(true)}>Import</Btn>
          <Btn onClick={exportJson}>Export</Btn>
        </div>
      </div>

      {module === 'grammar' && pendingTotal > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-amber-800 dark:text-amber-200 font-semibold">{pendingTotal} ta element AI yordamida tayyorlangan va hali tasdiqlanmagan. Ko'rib chiqing (mavzuni oching) va tasdiqlang.</p>
          <Btn tone="success" onClick={async () => {
            if (!window.confirm(`Ushbu bo'limdagi barcha ${pendingTotal} ta tekshirilmagan elementni tasdiqlaysizmi? Ular darhol studentlarga ko'rinadi.`)) return;
            const r = await api(`/api/admin/learning/${module}/approve`, { method: 'POST', body: {} });
            notify(`${r.approved} ta element tasdiqlandi`);
            load();
          }}>Barchasini tasdiqlash</Btn>
        </div>
      )}

      {module === 'ielts' && data?.categories && (
        <div className="space-y-2">
          <p className="text-xs font-black text-slate-700 dark:text-slate-200">Part 2 kategoriyalari</p>
          <div className="grid md:grid-cols-2 gap-2">
            {Object.values(data.categories).map((c) => <CategoryPanel key={c.id} cat={c} onChanged={load} notify={notify} />)}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 items-center">
        <input className={`${inputCls} max-w-xs`} placeholder="Qidirish..." value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
        {module === 'grammar' ? (
          <>
            {sel('track', [{ value: 'all', label: 'Barcha treklar' }, ...TRACKS])}
            {sel('level', [{ value: 'all', label: 'Barcha darajalar' }, ...LEVELS.map((l) => ({ value: l, label: l })), ...['Band 7', 'Band 8', 'Band 9'].map((l) => ({ value: l, label: l }))])}
          </>
        ) : (
          <>
            {sel('part', [{ value: 'all', label: 'Barcha Part' }, { value: '1', label: 'Part 1' }, { value: '2', label: 'Part 2' }, { value: '3', label: 'Part 3' }])}
            {sel('badge', [{ value: 'all', label: 'Barcha badge' }, ...BADGES])}
          </>
        )}
        <span className="text-[11px] text-slate-500">{topics.length} ta</span>
      </div>

      {loading && !data ? <p className="text-xs text-slate-500">Yuklanmoqda...</p> : (
        <div className="space-y-2">
          {topics.map((t) => {
            const pend = unreviewedCount(t);
            const isOpen = expanded === t.id;
            return (
              <div key={t.id} className={`rounded-2xl border bg-white dark:bg-slate-900 p-3 ${(t.needsReview || []).length ? 'border-rose-300 dark:border-rose-900' : 'border-slate-200 dark:border-slate-800'}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setExpanded(isOpen ? null : t.id)} className="flex-1 min-w-[200px] text-left cursor-pointer">
                    <p className="text-xs font-black text-slate-900 dark:text-white">
                      {module === 'ielts' ? `Part ${t.part} · #${t.number} — ` : `${t.level} · `}{t.title}
                      {t.status === 'draft' && <span className="ml-1.5 text-[10px] text-slate-400">(qoralama)</span>}
                    </p>
                    <p className="text-[10px] text-slate-500">{t.id}{module === 'grammar' ? ` · ${t.trackId}` : ` · ${t.period}`}</p>
                  </button>
                  {module === 'ielts' ? null : pend > 0 ? <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">{pend} tekshirilmagan</span> : <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">✓ tasdiqlangan</span>}
                  {module === 'ielts' && (
                    <select aria-label="Badge" className={`text-[10px] font-black px-2 py-1 rounded-full border-0 cursor-pointer ${BADGES.find((b) => b.value === t.badge)?.cls || ''}`} value={t.badge} onChange={(e) => patch(t, { badge: e.target.value }, 'Badge yangilandi')}>
                      {BADGES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                    </select>
                  )}
                  {module === 'ielts' && t.part === 2 && (
                    <select aria-label="Kategoriya" className={`${inputCls.replace('w-full', 'w-auto')} py-1`} value={t.category || ''} onChange={(e) => patch(t, { category: e.target.value }, 'Kategoriya o\'zgartirildi')}>
                      {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                    </select>
                  )}
                  {module === 'grammar' && pend > 0 && <Btn tone="success" onClick={() => patch(t, { reviewedAll: true }, 'Tasdiqlandi')}>Tasdiqlash</Btn>}
                  <Btn onClick={() => patch(t, { status: t.status === 'draft' ? 'published' : 'draft' }, t.status === 'draft' ? 'Nashr qilindi' : 'Qoralamaga olindi')}>{t.status === 'draft' ? 'Nashr qilish' : 'Yashirish'}</Btn>
                  <Btn onClick={() => setEditing(t)}>Tahrirlash</Btn>
                  <Btn tone="danger" onClick={async () => { if (window.confirm(`"${t.title}" o'chirilsinmi? (S3 da zaxira olinadi)`)) { await api(`/api/admin/learning/${module}/topics/${encodeURIComponent(t.id)}`, { method: 'DELETE' }); notify("O'chirildi"); load(); } }}>O'chirish</Btn>
                </div>
                {(t.needsReview || []).length > 0 && (
                  <div className="mt-2 px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 text-[11px] text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-2">
                    <span><b>Tekshirish kerak:</b> {t.needsReview.join(' ')}</span>
                    <button type="button" className="font-bold underline cursor-pointer" onClick={() => patch(t, { needsReview: [] }, 'Belgi olib tashlandi')}>Tekshirildi</button>
                  </div>
                )}
                {isOpen && <TopicPreview t={t} module={module} notify={notify} onChanged={load} />}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <JsonEditor
          title={`Tahrirlash: ${editing.title}`}
          value={editing}
          onCancel={() => setEditing(null)}
          onSave={async (v) => {
            try {
              await api(`/api/admin/learning/${module}/topics/${encodeURIComponent(editing.id)}`, { method: 'PUT', body: v });
              setEditing(null);
              notify('Saqlandi');
              load();
            } catch (e) { notify(e.message); }
          }}
        />
      )}

      {adding && (
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3" onClick={() => setAdding(false)}>
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl p-5 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-black text-sm text-slate-900 dark:text-white">Yangi mavzu — {module === 'grammar' ? 'Grammar' : 'IELTS Speaking'}</h3>
            {module === 'grammar' ? (
              <GrammarForm onCancel={() => setAdding(false)} onSave={async (t) => { try { await api('/api/admin/learning/grammar/topics', { method: 'POST', body: t }); setAdding(false); notify("Qo'shildi"); load(); } catch (e) { notify(e.message); } }} />
            ) : (
              <IeltsForm existing={allTopics} onCancel={() => setAdding(false)} onSave={async (t) => { try { await api('/api/admin/learning/ielts/topics', { method: 'POST', body: t }); setAdding(false); notify("Qo'shildi"); load(); } catch (e) { notify(e.message); } }} />
            )}
          </div>
        </div>
      )}

      {importOpen && (
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3" onClick={() => setImportOpen(false)}>
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl p-5 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-black text-sm text-slate-900 dark:text-white">Import (JSON yoki CSV)</h3>
            <div className="text-[11px] text-slate-500 space-y-1">
              <p><b>JSON:</b> mavzular massivi yoki {'{ "topics": [...], "categories": {...}, "mode": "merge" }'}. Bir xil id'li mavzular yangilanadi.</p>
              <p><b>CSV sarlavhalari:</b></p>
              <p className="font-mono">topicId,set,type,prompt,options,answer,explanationUz — grammar mashqlari (variantlar | bilan)</p>
              <p className="font-mono">id,trackId,level,title,descriptionUz,formula,icon,ruleUz,ruleEn — grammar mavzulari</p>
              <p className="font-mono">topicId,question — IELTS savollari</p>
              <p className="font-mono">topicId yoki category,term,meaningUz,example,pos,definitionEn,synonym — so'zlar</p>
            </div>
            <input type="file" accept=".json,.csv" className="text-xs" onChange={async (e) => { const f = e.target.files?.[0]; if (f) runImport(await f.text(), f.name.toLowerCase()); }} />
            <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={10} placeholder="...yoki shu yerga joylang" className="w-full font-mono text-[11px] p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100" />
            <div className="flex gap-2">
              <Btn tone="primary" disabled={!importText.trim()} onClick={() => runImport(importText)}>Import qilish</Btn>
              <Btn onClick={async () => { const r = await api('/api/admin/learning/reseed', { method: 'POST' }); notify(`Seed'dan ${r.added} ta element qo'shildi`); setImportOpen(false); load(); }}>Seed fayllardan yangilash</Btn>
              <Btn onClick={() => setImportOpen(false)}>Yopish</Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
