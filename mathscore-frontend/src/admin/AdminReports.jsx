// Admin "Xabarlar": content error reports sent by students (IELTS Speaking).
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
export async function reportsApi(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...authHeaders() },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error([data.error || `Xatolik (${res.status})`, ...(Array.isArray(data.errors) ? data.errors.map((e) => (typeof e === 'string' ? e : `${e.id}: ${(e.messages || []).join('; ')}`)) : [])].join(' — '));
    err.data = data;
    throw err;
  }
  return data;
}

export async function fetchNewReportsCount() {
  try {
    const r = await reportsApi('/api/admin/learning/reports/count');
    return r.new || 0;
  } catch (e) {
    return 0;
  }
}

const STATUSES = ['Yangi', "Ko'rib chiqilmoqda", 'Hal qilindi', 'Rad etildi'];
const STATUS_CLS = {
  Yangi: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  "Ko'rib chiqilmoqda": 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  'Hal qilindi': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  'Rad etildi': 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
};
const TYPE_LABEL = { phrase: 'Part 1 ibora', vocab: "Part 2 so'z", gameQuestion: "O'yin savoli", tfng: 'T/F/NG', article: 'Part 3 maqola', keyIdea: "Asosiy g'oya" };

const btn = (tone = 'default') => `px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50 ${
  tone === 'primary' ? 'bg-indigo-600 text-white hover:bg-indigo-500'
    : tone === 'danger' ? 'bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300'
      : tone === 'ai' ? 'bg-violet-600 text-white hover:bg-violet-500'
        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'}`;

function ItemEditor({ report, onClose, onSaved }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    reportsApi(`/api/admin/learning/ielts/item?type=${encodeURIComponent(report.contentType)}&id=${encodeURIComponent(report.contentId)}`)
      .then((r) => setText(JSON.stringify(r.item, null, 2)))
      .catch((e) => setError(e.message));
  }, [report]);
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const data = JSON.parse(text);
      const r = await reportsApi('/api/admin/learning/ielts/item', { method: 'PUT', body: { type: report.contentType, id: report.contentId, data } });
      onSaved(`Saqlandi. ${r.resolved || 0} ta xabar "Hal qilindi" holatiga o'tdi.`);
    } catch (e) {
      setError(e instanceof SyntaxError ? `JSON xato: ${e.message}` : e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[90] bg-black/60 flex items-center justify-center p-3" onClick={onClose}>
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl p-5 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-black text-sm text-slate-900 dark:text-white">Tahrirlash: {TYPE_LABEL[report.contentType]} · {report.contentId}</h3>
        <p className="text-[11px] text-slate-500">Saqlashdan oldin avtomatik tekshiruv ishlaydi (majburiy maydonlar, uzunlik, takrorlar, variantlar).</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={16} className="w-full font-mono text-[11px] p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100" />
        {error && <p className="text-xs font-bold text-rose-600 whitespace-pre-line">{error}</p>}
        <div className="flex gap-2">
          <button type="button" className={btn('primary')} disabled={busy || !text} onClick={save}>{busy ? 'Saqlanmoqda...' : 'Saqlash'}</button>
          <button type="button" className={btn()} onClick={onClose}>Bekor qilish</button>
        </div>
      </div>
    </div>
  );
}

export default function AdminReports({ onCountChange }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [status, setStatus] = useState('open');
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [check, setCheck] = useState(null);

  const notify = (t) => { setMsg(t); setTimeout(() => setMsg(''), 5000); };
  const load = useCallback(async () => {
    try {
      const r = await reportsApi('/api/admin/learning/reports');
      setData(r);
      setError('');
      onCountChange?.(r.newCount || 0);
    } catch (e) {
      setError(e.message);
    }
  }, [onCountChange]);
  useEffect(() => { load(); }, [load]);

  const list = useMemo(() => (data?.reports || []).filter((r) => (
    status === 'all' ? true : status === 'open' ? ['Yangi', "Ko'rib chiqilmoqda"].includes(r.status) : r.status === status
  )), [data, status]);
  const attention = list.filter((r) => r.attention);
  const rest = list.filter((r) => !r.attention);

  const setReportStatus = async (r, s) => {
    try {
      await reportsApi(`/api/admin/learning/reports/${r.id}`, { method: 'PATCH', body: { status: s } });
      load();
    } catch (e) { notify(e.message); }
  };
  const regenerate = async (r) => {
    if (!window.confirm(`"${TYPE_LABEL[r.contentType]}" elementi AI bilan qayta yaratilsinmi? Yangi variant avtomatik tekshiruvdan o'tgach darhol saytda ko'rinadi.`)) return;
    setBusyId(r.id);
    try {
      const res = await reportsApi('/api/admin/learning/ielts/regenerate', { method: 'POST', body: { type: r.contentType, id: r.contentId, reason: r.reason, comment: r.comment } });
      notify(`Qayta generatsiya qilindi. ${res.resolved || 0} ta xabar "Hal qilindi" holatiga o'tdi.`);
      load();
    } catch (e) { notify(e.message); } finally { setBusyId(null); }
  };
  const runCheck = async () => {
    try { setCheck(await reportsApi('/api/admin/learning/ielts/validate')); } catch (e) { notify(e.message); }
  };

  const Card = ({ r }) => (
    <div className={`rounded-2xl border p-3 space-y-2 bg-white dark:bg-slate-900 ${r.attention ? 'border-rose-400 dark:border-rose-800' : 'border-slate-200 dark:border-slate-800'}`}>
      <div className="flex flex-wrap items-center gap-2">
        {r.attention && <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-600 text-white">Diqqat talab qiladi · {r.reporters} kishi</span>}
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">{TYPE_LABEL[r.contentType] || r.contentType}</span>
        <span className="text-[10px] text-slate-400 font-mono">{r.contentId}</span>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${STATUS_CLS[r.status] || ''}`}>{r.status}</span>
        <span className="ml-auto text-[10px] text-slate-400">{new Date(r.createdAt).toLocaleString('uz-UZ')}</span>
      </div>
      <p className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-line rounded-xl bg-slate-50 dark:bg-slate-950 p-2.5">{r.currentText || r.contentText || <i className="text-slate-400">Element o'chirilgan</i>}</p>
      <p className="text-xs text-slate-700 dark:text-slate-200"><b>Sabab:</b> {r.reason}{r.comment ? <> · <b>Izoh:</b> {r.comment}</> : null}</p>
      <p className="text-[11px] text-slate-500">Foydalanuvchi: {r.userName || r.userId}{r.resolution ? ` · ${r.resolution}` : ''}</p>
      <div className="flex flex-wrap gap-1.5 items-center">
        <button type="button" className={btn()} disabled={!r.exists} onClick={() => setEditing(r)}>Tahrirlash</button>
        <button type="button" className={btn('ai')} disabled={!r.exists || busyId === r.id} onClick={() => regenerate(r)}>{busyId === r.id ? 'AI ishlamoqda...' : 'AI bilan qayta generatsiya qilish'}</button>
        <button type="button" className={btn('danger')} disabled={r.status === 'Rad etildi'} onClick={() => setReportStatus(r, 'Rad etildi')}>Rad etish</button>
        <select aria-label="Holat" value={r.status} onChange={(e) => setReportStatus(r, e.target.value)} className="ml-auto text-[11px] px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
    </div>
  );

  return (
    <div className="space-y-4 pb-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2"><span className="material-symbols-outlined text-rose-500">flag</span> Xabarlar</h1>
          <p className="text-xs text-slate-500 mt-0.5">Talabalar IELTS Speaking kontentidagi xatolar haqida yuborgan xabarlar. 3 va undan ortiq kishi xabar bergan elementlar tepada.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={btn()} onClick={runCheck}>Kontentni avtomatik tekshirish</button>
          <button type="button" className={btn()} onClick={load}>Yangilash</button>
        </div>
      </div>
      {msg && <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold whitespace-pre-line">{msg}</div>}
      {error && <div className="px-3 py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold">{error}</div>}
      {check && (
        <div className={`rounded-2xl border p-3 text-xs ${check.ok ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200' : 'border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-100'}`}>
          {check.ok ? 'Avtomatik tekshiruv: barcha IELTS kontenti talablarga mos.' : (
            <>
              <p className="font-bold mb-1">Avtomatik tekshiruv: {check.errors.length} ta muammo</p>
              <ul className="space-y-0.5 max-h-48 overflow-y-auto">{check.errors.map((e) => <li key={`${e.type}-${e.id}`}><b>{e.type} {e.id}:</b> {e.messages.join('; ')}</li>)}</ul>
            </>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {[{ v: 'open', l: 'Ochiq' }, ...STATUSES.map((s) => ({ v: s, l: s })), { v: 'all', l: 'Hammasi' }].map((o) => (
          <button key={o.v} type="button" onClick={() => setStatus(o.v)} className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${status === o.v ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
            {o.l} ({(data?.reports || []).filter((r) => (o.v === 'all' ? true : o.v === 'open' ? ['Yangi', "Ko'rib chiqilmoqda"].includes(r.status) : r.status === o.v)).length})
          </button>
        ))}
      </div>
      {!data && !error ? <p className="text-xs text-slate-500">Yuklanmoqda...</p> : list.length === 0 ? (
        <p className="text-xs text-slate-500 py-8 text-center">Bu bo'limda xabar yo'q.</p>
      ) : (
        <div className="space-y-2">
          {attention.length > 0 && <p className="text-xs font-black text-rose-600">Diqqat talab qiladi</p>}
          {attention.map((r) => <Card key={r.id} r={r} />)}
          {attention.length > 0 && rest.length > 0 && <p className="text-xs font-black text-slate-600 dark:text-slate-300 pt-2">Boshqa xabarlar</p>}
          {rest.map((r) => <Card key={r.id} r={r} />)}
        </div>
      )}
      {editing && <ItemEditor report={editing} onClose={() => setEditing(null)} onSaved={(m) => { setEditing(null); notify(m); load(); }} />}
    </div>
  );
}
