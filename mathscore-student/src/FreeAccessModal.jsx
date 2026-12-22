import React, { useEffect, useState } from 'react';

// Bepul foydalanish: forma -> Telegram bot -> bir martalik kod.
const STORAGE_KEY = 'free_access_request';
const FIELDS = [
  { name: 'firstName', label: 'Ism', placeholder: 'Azizbek', autoComplete: 'given-name' },
  { name: 'lastName', label: 'Familiya', placeholder: 'Aliyev', autoComplete: 'family-name' },
  { name: 'middleName', label: 'Sharif', placeholder: "Akmal o'g'li", autoComplete: 'additional-name' },
  { name: 'birthYear', label: "Tug'ilgan yil", placeholder: '2005', autoComplete: 'bday-year', inputMode: 'numeric', maxLength: 4 },
  { name: 'phone', label: 'Telefon raqam', placeholder: '+998 90 123 45 67', autoComplete: 'tel', type: 'tel', wide: true }
];
const INPUT_CLASS = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500';
const PRIMARY_CLASS = 'w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-default';

// Telegramga o'tib qaytganda sahifa qayta yuklansa ham kod kiritish oynasi yo'qolmaydi.
export function loadFreeRequest() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved?.requestId && new Date(saved.expiresAt) > new Date()) return saved;
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {}
  return null;
}

function saveFreeRequest(request) {
  try {
    if (request) localStorage.setItem(STORAGE_KEY, JSON.stringify(request));
    else localStorage.removeItem(STORAGE_KEY);
  } catch (e) {}
}

async function post(url, body) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch (e) {
    throw new Error("Internet aloqasini tekshirib, qayta urinib ko'ring.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Xatolik yuz berdi. Qayta urinib ko'ring."), data);
  return data;
}

export default function FreeAccessModal({ apiBase, onClose, onLogin }) {
  const [request, setRequest] = useState(loadFreeRequest);
  const [form, setForm] = useState({ firstName: '', lastName: '', middleName: '', birthYear: '', phone: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const resetRequest = () => {
    saveFreeRequest(null);
    setRequest(null);
    setCode('');
    setError('');
  };

  const handleStart = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setFieldErrors({});
    // Oyna bosish paytida ochiladi: so'rovdan keyin ochilsa, brauzer uni bloklaydi.
    // Telefonda esa Telegram ilovasi to'g'ridan-to'g'ri ochiladi va sayt sahifasi joyida qoladi.
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const botWindow = isMobile ? null : window.open('about:blank', '_blank');
    if (botWindow) botWindow.opener = null;
    try {
      const data = await post(`${apiBase}/api/auth/free/start`, form);
      saveFreeRequest(data);
      setRequest(data);
      if (isMobile) window.location.href = data.appUrl;
      else if (botWindow) botWindow.location.href = data.botUrl;
    } catch (err) {
      botWindow?.close();
      setError(err.fields ? '' : err.message);
      setFieldErrors(err.fields || {});
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await post(`${apiBase}/api/auth/free/verify`, { requestId: request.requestId, code });
      saveFreeRequest(null);
      onLogin(data);
    } catch (err) {
      if (err.code === 'REQUEST_EXPIRED') resetRequest();
      setCode('');
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 backdrop-blur-sm animate-fade-in">
      <div className="min-h-full flex items-center justify-center p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="free-access-title"
          data-testid="free-access-modal"
          className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-2xl flex flex-col gap-4 text-slate-900 dark:text-white"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id="free-access-title" className="text-lg font-black">Bepul foydalanish</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                {request ? 'Telegram botdan olingan kodni kiriting' : "Barcha maydonlarni to'ldiring"}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Yopish"
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          {error && (
            <p role="alert" className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs rounded-xl font-medium">{error}</p>
          )}

          {!request ? (
            <form onSubmit={handleStart} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {FIELDS.map(({ name, label, wide, ...input }) => (
                <div key={name} className={wide ? 'sm:col-span-2' : ''}>
                  <label htmlFor={`free-${name}`} className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {label} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    {...input}
                    id={`free-${name}`}
                    name={name}
                    required
                    value={form[name]}
                    onChange={(e) => setForm({ ...form, [name]: e.target.value })}
                    aria-invalid={Boolean(fieldErrors[name])}
                    aria-describedby={fieldErrors[name] ? `free-${name}-error` : undefined}
                    className={INPUT_CLASS}
                  />
                  {fieldErrors[name] && (
                    <p id={`free-${name}-error`} className="text-xs text-rose-600 dark:text-rose-400 font-medium mt-1">{fieldErrors[name]}</p>
                  )}
                </div>
              ))}
              <p className="sm:col-span-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Telegram ulangan raqamingizni yozing. «Kirish» bosilgach Telegram bot ochiladi va u sizga tasdiqlash kodini beradi.
              </p>
              <button type="submit" disabled={loading} className={`sm:col-span-2 ${PRIMARY_CLASS}`}>
                {loading ? 'Yuborilmoqda...' : 'Kirish'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerify} className="flex flex-col gap-3.5">
              <ol className="list-decimal pl-5 space-y-1 text-sm text-slate-600 dark:text-slate-300">
                <li>Telegram botda <strong>Start</strong> tugmasini bosing.</li>
                <li><strong>Telefon raqamni yuborish</strong> tugmasini bosing.</li>
                <li>Bot bergan 6 xonali kodni shu yerga kiriting.</li>
              </ol>
              <a
                href={request.botUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="free-open-bot"
                className="w-full py-3 rounded-xl bg-[#229ED9] hover:bg-[#1f8fc4] text-white font-bold text-sm text-center no-underline transition-colors"
              >
                Telegram botni ochish
              </a>
              <div>
                <label htmlFor="free-code" className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Tasdiqlash kodi</label>
                <input
                  id="free-code"
                  name="code"
                  type="text"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  title="6 xonali kod"
                  placeholder="000000"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className={`${INPUT_CLASS} text-center !text-xl font-bold tracking-[0.4em]`}
                />
              </div>
              <button type="submit" disabled={loading || code.length !== 6} className={PRIMARY_CLASS}>
                {loading ? 'Tekshirilmoqda...' : 'Tasdiqlash'}
              </button>
              <button
                type="button"
                onClick={resetRequest}
                className="text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 py-1 cursor-pointer"
              >
                Ma'lumotlarni o'zgartirish
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
