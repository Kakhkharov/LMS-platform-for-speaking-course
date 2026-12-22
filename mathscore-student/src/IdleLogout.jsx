import React, { useEffect, useRef, useState } from 'react';

// 10 daqiqa harakatsizlikdan keyin avtomatik chiqish. Admin va student panel uchun bir xil fayl.
// Oxirgi faollik vaqti localStorage'da turadi, shuning uchun bir nechta oyna bitta hisobda yuradi.
export const IDLE_LIMIT_MS = 10 * 60 * 1000;
const WARNING_MS = 60 * 1000;
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'touchmove'];

const stampKey = (tokenKey) => `${tokenKey}_last_active`;
const readStamp = (tokenKey) => Number(localStorage.getItem(stampKey(tokenKey))) || 0;
const writeStamp = (tokenKey) => localStorage.setItem(stampKey(tokenKey), String(Date.now()));

// Sahifa ochilganda, sessiya tiklanishidan oldin chaqiriladi: muddati o'tgan bo'lsa token o'chiriladi.
export function dropIdleSession(tokenKey) {
  try {
    const last = readStamp(tokenKey);
    if (!localStorage.getItem(tokenKey) || !last || Date.now() - last < IDLE_LIMIT_MS) return false;
    localStorage.removeItem(tokenKey);
    return true;
  } catch {
    return false;
  }
}

// Ovoz yozilayotgan payt ham faollik hisoblanadi.
const recorders = new Set();
export function trackRecording(recorder) {
  recorders.add(recorder);
  recorder.addEventListener('stop', () => recorders.delete(recorder), { once: true });
}

// Boshqa domendagi iframe va PDF ichini brauzer ko'rsatmaydi, ular uchun oldindan ogohlantirish chiqadi.
function frameDocuments() {
  return [...document.querySelectorAll('iframe')].flatMap((frame) => {
    try { return frame.contentDocument ? [frame.contentDocument] : []; } catch { return []; }
  });
}

function isMediaActive() {
  if ([...recorders].some((r) => r.state === 'recording')) return true;
  return [document, ...frameDocuments()].some((doc) =>
    doc.defaultView?.speechSynthesis?.speaking ||
    [...doc.querySelectorAll('audio, video')].some((m) => !m.paused && !m.ended && !(m.muted && m.loop))
  );
}

export default function IdleLogout({ tokenKey, active, expiredOnLoad = false, onLogout }) {
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [notice, setNotice] = useState(expiredOnLoad);
  const logoutRef = useRef(onLogout);
  useEffect(() => { logoutRef.current = onLogout; });

  useEffect(() => {
    if (!active) return undefined;
    let done = false;
    let lastWrite = 0;
    let lastPoint = '';
    const watched = new Set();
    writeStamp(tokenKey);
    setNotice(false);

    const check = () => {
      if (done) return;
      const left = IDLE_LIMIT_MS - (Date.now() - readStamp(tokenKey));
      if (left <= 0) {
        done = true;
        setSecondsLeft(null);
        setNotice(true);
        logoutRef.current();
      } else {
        setSecondsLeft(left <= WARNING_MS ? Math.ceil(left / 1000) : null);
      }
    };
    const onActivity = (e) => {
      if (e.type === 'pointermove') {
        // Sahifa o'zgarganda brauzer sichqoncha qimirlamasa ham hodisa yuborishi mumkin
        const point = `${e.screenX},${e.screenY}`;
        const moved = lastPoint && point !== lastPoint;
        lastPoint = point;
        if (!moved) return;
      }
      if (Date.now() - lastWrite < 1000) return;
      check(); // kompyuter uyqudan turganda muddat avval tekshiriladi
      if (done) return;
      lastWrite = Date.now();
      writeStamp(tokenKey);
      setSecondsLeft(null);
    };
    const watch = (doc) => {
      if (watched.has(doc)) return;
      watched.add(doc);
      EVENTS.forEach((name) => doc.addEventListener(name, onActivity, { capture: true, passive: true }));
    };
    const tick = () => {
      frameDocuments().forEach(watch);
      if (isMediaActive()) writeStamp(tokenKey);
      check();
    };

    watch(document);
    const timer = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      watched.forEach((doc) => EVENTS.forEach((name) => doc.removeEventListener(name, onActivity, { capture: true })));
      setSecondsLeft(null);
    };
  }, [active, tokenKey]);

  if (active && secondsLeft !== null) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4" data-testid="idle-warning">
        <div role="alertdialog" aria-modal="true" aria-labelledby="idle-title" className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 text-center shadow-2xl">
          <h2 id="idle-title" className="text-lg font-bold text-slate-900 dark:text-white">Shu yerdamisiz?</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Harakat bo'lmasa, {secondsLeft} soniyadan keyin tizimdan chiqasiz.
          </p>
          <button
            type="button"
            onClick={() => { writeStamp(tokenKey); setSecondsLeft(null); }}
            className="mt-5 w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer"
          >
            Davom etish
          </button>
        </div>
      </div>
    );
  }

  if (!active && notice) {
    return (
      <div role="status" data-testid="idle-notice" className="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] w-max max-w-[92vw] flex items-center gap-3 rounded-xl bg-slate-900 text-white border border-slate-700 px-4 py-3 text-sm shadow-xl">
        <span>10 daqiqa harakat bo'lmagani uchun tizimdan chiqdingiz.</span>
        <button type="button" onClick={() => setNotice(false)} aria-label="Yopish" className="cursor-pointer font-bold">×</button>
      </div>
    );
  }
  return null;
}
