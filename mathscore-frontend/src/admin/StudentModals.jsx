import React, { useState } from 'react';

const inputClass = 'w-full p-3.5 bg-white/50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-sm focus:border-indigo-500 outline-none text-slate-900 dark:text-white';
const labelClass = 'text-xs font-bold text-slate-500 dark:text-slate-400 block';

const toDateInput = (date) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const tomorrow = () => toDateInput(new Date(Date.now() + 24 * 3600 * 1000));
const cleanEmail = (email) => String(email || '').replace(/\.archived\.\d+/, '');

// Oson o'qiladigan parol: 0/O, 1/l kabi chalkash belgilarsiz.
function generatePassword() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(6));
  return `PR-${Array.from(bytes, (n) => chars[n % chars.length]).join('')}`;
}

function ModalShell({ title, icon, onClose, testId, children }) {
  return (
    <div data-testid={testId} role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="modern-card admin-modal w-full max-w-md p-5 sm:p-7 space-y-5 max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <span className="material-symbols-outlined text-indigo-500">{icon}</span>
            <span>{title}</span>
          </h3>
          <button type="button" onClick={onClose} aria-label="Yopish" className="w-8 h-8 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center text-slate-900 dark:text-white cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700">
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function SubmitButton({ busy, busyLabel, children, testId }) {
  return (
    <button
      type="submit"
      disabled={busy}
      data-testid={testId}
      className="w-full p-3.5 text-white font-black rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 bg-indigo-500 shadow-indigo-500/30 hover:opacity-90 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
    >
      {busy && <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin inline-block" />}
      <span>{busy ? busyLabel : children}</span>
    </button>
  );
}

const ErrorNote = ({ text }) => text
  ? <p role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-bold">{text}</p>
  : null;

/**
 * Yangi talaba qo'shish yoki FREE talabani VIP tarifiga o'tkazish (student berilsa).
 * onSubmit xato bo'lsa Error tashlaydi, matni shu oynada ko'rsatiladi.
 */
export function StudentAccessModal({ student = null, courses = [], onClose, onSubmit }) {
  const isUpgrade = Boolean(student);
  const knownCourse = courses.some((c) => c.title === student?.course) ? student.course : '';
  const [form, setForm] = useState({
    name: student?.name || '',
    email: cleanEmail(student?.email),
    course: knownCourse,
    deadline: '',
    tariff: 'VIP',
    oneTimePassword: ''
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isVip = form.tariff === 'VIP';
  const set = (patch) => { setForm((prev) => ({ ...prev, ...patch })); setError(''); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const oneTimePassword = form.oneTimePassword.trim();
    if (isVip && oneTimePassword.length < 6) return setError("Bir martalik parol kamida 6 ta belgidan iborat bo'lishi kerak.");
    if (isVip && /\s/.test(oneTimePassword)) return setError("Bir martalik parolda bo'sh joy bo'lmasligi kerak.");
    setBusy(true);
    try {
      await onSubmit({ ...form, oneTimePassword: isVip ? oneTimePassword : undefined });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <ModalShell
      testId={isUpgrade ? 'vip-upgrade-modal' : 'add-student-modal'}
      title={isUpgrade ? "VIP tarifiga o'tkazish" : "Yangi Talaba Qo'shish"}
      icon={isUpgrade ? 'workspace_premium' : 'person_add'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="sm-name" className={labelClass}>Ism va familiya</label>
          <input id="sm-name" required value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ism Familiya" className={inputClass} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="sm-email" className={labelClass}>Email manzili</label>
          <input id="sm-email" type="email" required disabled={isUpgrade} value={form.email} onChange={(e) => set({ email: e.target.value })} placeholder="Email" className={`${inputClass} disabled:opacity-60 disabled:cursor-not-allowed`} />
        </div>
        {!isUpgrade && (
          <div className="space-y-1.5">
            <span className={labelClass}>Kurs tarifi</span>
            <div className="grid grid-cols-2 gap-3">
              {[
                { id: 'VIP', icon: 'workspace_premium', tone: 'text-amber-500', text: "Barcha bo'limlar ochiq" },
                { id: 'FREE', icon: 'lock', tone: 'text-slate-500', text: 'Library, Challenges, Topshiriqlar yopiq' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={form.tariff === t.id}
                  onClick={() => set({ tariff: t.id })}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    form.tariff === t.id
                      ? 'border-indigo-500 bg-indigo-500/10 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 dark:border-slate-700 bg-white/40 dark:bg-slate-900/40 hover:border-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-black text-xs text-slate-900 dark:text-white">
                    <span className={`material-symbols-outlined text-[17px] ${t.tone}`}>{t.icon}</span>
                    {t.id}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{t.text}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor="sm-course" className={labelClass}>Kurs</label>
          <select id="sm-course" required value={form.course} onChange={(e) => set({ course: e.target.value })} className={inputClass}>
            <option value="" disabled hidden>Kursni tanlang...</option>
            {courses.map((c) => <option key={c.id} value={c.title}>{c.title}</option>)}
          </select>
        </div>
        {isVip && (
          <>
            <div className="space-y-1.5">
              <label htmlFor="sm-deadline" className={labelClass}>Tugash muddati</label>
              <input id="sm-deadline" type="date" required min={tomorrow()} value={form.deadline} onChange={(e) => set({ deadline: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sm-password" className={labelClass}>Bir martalik kirish paroli</label>
              <div className="flex gap-2">
                <input
                  id="sm-password"
                  data-testid="one-time-password-input"
                  type="text"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  value={form.oneTimePassword}
                  onChange={(e) => set({ oneTimePassword: e.target.value })}
                  placeholder="Kamida 6 ta belgi"
                  className={`${inputClass} flex-1 min-w-0 font-mono`}
                />
                <button type="button" onClick={() => set({ oneTimePassword: generatePassword() })} className="px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer shrink-0">
                  Yaratish
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Talaba shu parol bilan kiradi va sozlamalarda o'zining yangi parolini o'rnatadi.
              </p>
            </div>
          </>
        )}
        <ErrorNote text={error} />
        <SubmitButton busy={busy} busyLabel="Saqlanmoqda..." testId="student-modal-submit">Saqlash</SubmitButton>
      </form>
    </ModalShell>
  );
}

/** Tugash muddatini uzaytirish (faqat VIP talabalar uchun). */
export function ExtendDeadlineModal({ student, onClose, onSubmit }) {
  const current = student.deadline ? new Date(student.deadline) : null;
  // Muddat o'tib ketgan bo'lsa bugundan, aks holda hozirgi muddatdan boshlab qo'shiladi.
  const base = current && current > new Date() ? current : new Date();
  const addMonths = (n) => {
    const d = new Date(base.getFullYear(), base.getMonth() + n, 1);
    d.setDate(Math.min(base.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return toDateInput(d);
  };
  const [deadline, setDeadline] = useState(addMonths(1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await onSubmit(deadline);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <ModalShell testId="extend-deadline-modal" title="Muddatni uzaytirish" icon="event_upcoming" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="text-sm text-slate-600 dark:text-slate-300">
          <p className="font-bold text-slate-900 dark:text-white">{student.name}</p>
          <p className="mt-0.5">Hozirgi muddat: {current ? current.toLocaleDateString('uz-UZ') : 'belgilanmagan'}</p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[1, 3, 6].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={deadline === addMonths(n)}
              onClick={() => { setDeadline(addMonths(n)); setError(''); }}
              className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                deadline === addMonths(n)
                  ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-500'
              }`}
            >
              +{n} oy
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ed-deadline" className={labelClass}>Yangi tugash muddati</label>
          <input id="ed-deadline" type="date" required min={toDateInput(new Date(base.getTime() + 24 * 3600 * 1000))} value={deadline} onChange={(e) => { setDeadline(e.target.value); setError(''); }} className={inputClass} />
        </div>
        <ErrorNote text={error} />
        <SubmitButton busy={busy} busyLabel="Saqlanmoqda..." testId="extend-deadline-submit">Muddatni uzaytirish</SubmitButton>
      </form>
    </ModalShell>
  );
}
