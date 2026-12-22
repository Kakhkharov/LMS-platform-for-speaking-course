import React, { useEffect, useRef, useState } from 'react';

// Standart fon: S3 dagi qorli o'rmon videosi (tungi va kunduzgi rejim uchun alohida)
const DEFAULT_BASE = '/uploads/admin-bg-winter-';
const ACCEPT = 'video/mp4,video/webm,image/gif,image/webp,image/png,image/jpeg';
const MAX_MB = 60;

function getScene(background, darkMode) {
  if (background?.url) return { ...background, poster: undefined };
  const base = DEFAULT_BASE + (darkMode ? 'night' : 'day');
  return { url: `${base}.mp4`, type: 'video', poster: `${base}.jpg` };
}

export default function AdminBackground({ apiBase, background, darkMode }) {
  const videoRef = useRef(null);
  const scene = getScene(background, darkMode);

  // "Harakatni kamaytirish" yoqilgan qurilmada video birinchi kadrda turadi
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { if (reduce.matches) video.pause(); else video.play().catch(() => {}); };
    sync();
    reduce.addEventListener('change', sync);
    return () => reduce.removeEventListener('change', sync);
  }, [scene.url]);

  return (
    <div className={`animated-gradient-bg ${background?.url ? 'is-custom' : ''}`} aria-hidden="true">
      {scene.type === 'video' ? (
        <video
          key={scene.url}
          ref={videoRef}
          src={apiBase + scene.url}
          poster={scene.poster && apiBase + scene.poster}
          muted
          loop
          playsInline
          preload="auto"
        />
      ) : (
        <img key={scene.url} src={apiBase + scene.url} alt="" />
      )}
    </div>
  );
}

export function BackgroundManager({ apiBase, background, darkMode, onChange }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const inputRef = useRef(null);
  const scene = getScene(background, darkMode);

  const save = async (options, successText) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`${apiBase}/api/admin-background`, {
        ...options,
        headers: { Authorization: `Bearer ${localStorage.getItem('admin_token') || ''}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Fonni saqlab bo'lmadi. Qayta urinib ko'ring.");
      onChange(data.url ? data : null);
      setMessage({ ok: true, text: successText });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof TypeError ? "Server bilan ulanib bo'lmadi. Internetni tekshiring." : err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ACCEPT.split(',').includes(file.type)) {
      setMessage({ ok: false, text: 'MP4, WebM, GIF yoki rasm (JPG, PNG, WebP) tanlang.' });
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setMessage({ ok: false, text: `Fayl ${MAX_MB} MB dan katta. Kichikroq fayl tanlang.` });
      return;
    }
    const body = new FormData();
    body.append('adminBackground', file);
    save({ method: 'POST', body }, 'Yangi fon saqlandi.');
  };

  return (
    <section className="modern-card p-5 sm:p-6 flex flex-col md:flex-row gap-6" data-testid="admin-background">
      <div className="w-full md:w-72 shrink-0 aspect-video rounded-xl overflow-hidden bg-slate-800">
        {scene.type === 'video'
          ? <video key={scene.url} src={apiBase + scene.url} poster={scene.poster && apiBase + scene.poster} className="w-full h-full object-cover" autoPlay muted loop playsInline />
          : <img src={apiBase + scene.url} alt="Hozirgi fon" className="w-full h-full object-cover" />}
      </div>
      <div className="min-w-0 flex-1 flex flex-col items-start gap-3">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Admin panel foni</h3>
        <p className="text-sm text-slate-600 dark:text-slate-300 max-w-prose">
          Orqa fonda to'xtovsiz aylanadigan video yoki GIF. Ovozi o'chiriladi va barcha adminlarga ko'rinadi.
          MP4, WebM, GIF yoki rasm, {MAX_MB} MB gacha.
        </p>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Hozir: <span className="font-bold text-slate-900 dark:text-white break-all">{background?.name || "Qorli o'rmon (standart)"}</span>
        </p>
        <input ref={inputRef} type="file" accept={ACCEPT} onChange={handleFile} className="hidden" data-testid="admin-background-file" />
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="h-11 px-5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[20px]">upload</span>
            {busy ? 'Saqlanmoqda...' : 'Fonni almashtirish'}
          </button>
          {background?.url && (
            <button
              type="button"
              disabled={busy}
              onClick={() => save({ method: 'DELETE' }, 'Standart fon qaytarildi.')}
              className="h-11 px-5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-bold cursor-pointer disabled:opacity-60"
              data-testid="admin-background-reset"
            >
              Standart fonga qaytish
            </button>
          )}
        </div>
        {message && (
          <p role="status" className={`text-sm font-bold ${message.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{message.text}</p>
        )}
      </div>
    </section>
  );
}
