import React, { useLayoutEffect, useRef } from 'react';

// Raqam doim "+998 90 123 45 67" ko'rinishida saqlanadi; talaba faqat operator kodidan boshlab yozadi.
const toLocalDigits = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  const local = digits.startsWith('998') && (digits.length >= 12 || String(value).trim().startsWith('+998')) ? digits.slice(3) : digits;
  return local.slice(0, 9);
};

const formatLocal = (d) => [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ');

export const isFullUzPhone = (value) => /^\+998 \d{2} \d{3} \d{2} \d{2}$/.test(String(value || '').trim());

export default function PhoneInput({ value, onChange, id, className = '', testId = 'phone-input' }) {
  const inputRef = useRef(null);
  const caretDigits = useRef(null);
  const stored = String(value || '').trim();
  // O'zbekiston raqami bo'lmagan eski yozuvlar bo'sh ko'rinadi va qayta kiritiladi.
  const local = stored.startsWith('+') && !stored.startsWith('+998') ? '' : formatLocal(toLocalDigits(stored));

  // Formatlashdan keyin kursor yozilayotgan raqam yonida qoladi.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (caretDigits.current === null || !el || document.activeElement !== el) return;
    let pos = 0;
    let left = caretDigits.current;
    while (pos < local.length && left > 0) {
      if (/\d/.test(local[pos])) left -= 1;
      pos += 1;
    }
    el.setSelectionRange(pos, pos);
    caretDigits.current = null;
  });

  const handleChange = (e) => {
    const raw = e.target.value;
    const digits = toLocalDigits(raw);
    const removed = raw.replace(/\D/g, '').length - digits.length;
    const before = raw.slice(0, e.target.selectionStart ?? raw.length).replace(/\D/g, '').length;
    caretDigits.current = Math.min(digits.length, removed === 3 ? Math.max(0, before - 3) : before);
    onChange(digits ? `+998 ${formatLocal(digits)}` : '');
  };

  return (
    <div className={`flex items-center ${className}`}>
      <span className="shrink-0 pr-2 mr-2 border-r border-current/20 select-none font-bold">+998</span>
      <input
        ref={inputRef}
        id={id}
        data-testid={testId}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        required
        value={local}
        onChange={handleChange}
        placeholder="90 123 45 67"
        aria-label="Telefon raqami, +998 dan keyingi qismi"
        className="flex-1 min-w-0 h-full bg-transparent outline-none border-0 p-0 font-bold tracking-wide placeholder:opacity-50"
      />
    </div>
  );
}
