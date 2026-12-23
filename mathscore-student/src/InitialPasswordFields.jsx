import React, { useState } from 'react';

const RULES = [
  { label: 'Kamida 8 ta belgi', test: (p) => p.length >= 8 },
  { label: 'Kamida bitta kichik harf', test: (p) => /\p{Ll}/u.test(p) },
  { label: 'Kamida bitta katta harf', test: (p) => /\p{Lu}/u.test(p) },
  { label: 'Raqam', test: (p) => /\d/.test(p) },
  { label: 'Hozirgi paroldan boshqacha', test: (p, current) => p !== '' && p !== current.trim() }
];

export const EMPTY_PASSWORDS = { current: '', next: '' };

export function getPasswordFormError({ current, next }) {
  if (!current.trim()) return 'Hozirgi parolingizni kiriting.';
  const failed = RULES.find((r) => !r.test(next, current));
  if (failed) return `Yangi parol talabga mos emas: ${failed.label.toLowerCase()} bo'lishi kerak.`;
  return '';
}

// O'z parolini hali o'rnatmagan VIP talaba uchun majburiy bo'lim.
export default function InitialPasswordFields({ value, onChange, error }) {
  const [show, setShow] = useState(false);
  // Admin va talaba paneli bitta domenda: brauzer saqlangan admin parolini bu yerga o'zi yozib qo'ymasligi uchun
  // maydonlar bosilguncha readOnly turadi.
  const [unlocked, setUnlocked] = useState({ current: false, next: false });
  const inputClass = 'h-10 px-3 bg-surface-container rounded-lg border border-outline-variant text-xs font-medium focus:border-primary focus:outline-none text-on-surface w-full';
  const type = show ? 'text' : 'password';

  return (
    <section data-testid="initial-password-section" className="sm:col-span-2 rounded-xl border border-primary/40 bg-primary/5 p-4 space-y-4">
      <div>
        <h3 className="font-outfit text-sm font-bold text-on-surface">Parolni o'zgartirish (majburiy)</h3>
        <p className="text-[11px] text-outline font-medium mt-1 leading-relaxed">
          Platformadan foydalanish uchun o'zingizning yangi parolingizni o'rnating. Keyin faqat yangi parol bilan kirasiz, eski parol ishlamaydi. Hozirgi parolni eslay olmasangiz, hisobdan chiqib, kirish sahifasida «Unutdingizmi?» tugmasini bosing.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1.5 text-outline">
          <span>Hozirgi parol <span className="text-rose-500">*</span></span>
          <input
            data-testid="initial-password-current"
            type={type}
            name="initial-current"
            autoComplete="one-time-code"
            readOnly={!unlocked.current}
            onFocus={() => setUnlocked((u) => ({ ...u, current: true }))}
            value={value.current}
            onChange={(e) => onChange({ ...value, current: e.target.value })}
            placeholder="Platformaga kirgan parolingiz"
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-outline">
          <span>Yangi parol <span className="text-rose-500">*</span></span>
          <input
            data-testid="initial-password-new"
            type={type}
            name="initial-new"
            autoComplete="new-password"
            readOnly={!unlocked.next}
            onFocus={() => setUnlocked((u) => ({ ...u, next: true }))}
            value={value.next}
            onChange={(e) => onChange({ ...value, next: e.target.value })}
            placeholder="O'zingiz eslab qoladigan parol"
            className={inputClass}
          />
        </label>
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-semibold">
        {RULES.map((r) => {
          const ok = r.test(value.next, value.current);
          return (
            <li key={r.label} className={`flex items-center gap-1.5 ${ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-outline'}`}>
              <span className="material-symbols-outlined text-[15px]">{ok ? 'check_circle' : 'radio_button_unchecked'}</span>
              {r.label}
            </li>
          );
        })}
      </ul>
      <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-outline cursor-pointer select-none">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
        Parollarni ko'rsatish
      </label>
      {error && (
        <p role="alert" className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-bold">{error}</p>
      )}
    </section>
  );
}
