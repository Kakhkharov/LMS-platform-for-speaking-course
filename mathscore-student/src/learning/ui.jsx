import React, { useEffect, useMemo, useRef, useState } from 'react';
import { trackRecording } from '../IdleLogout';
import { createPortal } from 'react-dom';
import { evaluateSpeech, getReportedKeys, onReportedChange, reportKey, sendReport } from './api';

// ---------------- icons ----------------
export const Icon = ({ name, className = '' }) => (
  <span className={`material-symbols-outlined ${className}`} aria-hidden="true">{name}</span>
);

// Bepul tarif qulfi — sidebar'dagi qulf bilan bir xil SVG
export const LockIcon = ({ className = 'w-3.5 h-3.5' }) => (
  <svg className={`${className} shrink-0 inline-block`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

// ---------------- text-to-speech ----------------
export function speak(text, { rate = 0.95, onEnd } = {}) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) {
    onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/_{2,}/g, ' blank '));
    u.lang = 'en-GB';
    u.rate = rate;
    const voices = window.speechSynthesis.getVoices() || [];
    const v = voices.find((x) => /en[-_]GB/i.test(x.lang)) || voices.find((x) => /en[-_]US/i.test(x.lang)) || voices.find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    u.onend = () => onEnd?.();
    u.onerror = () => onEnd?.();
    window.speechSynthesis.speak(u);
  } catch (e) {
    onEnd?.();
  }
}

export function TtsButton({ text, label = 'Tinglash', size = 'sm' }) {
  const [playing, setPlaying] = useState(false);
  const dim = size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  return (
    <button
      type="button"
      aria-label={`${label}: ${String(text).slice(0, 60)}`}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        setPlaying(true);
        speak(text, { onEnd: () => setPlaying(false) });
      }}
      className={`${dim} shrink-0 rounded-full flex items-center justify-center border transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
        playing ? 'bg-amber-500 text-black border-amber-500' : 'bg-surface-container border-outline-variant text-amber-600 dark:text-amber-400 hover:border-amber-400'
      }`}
    >
      <Icon name={playing ? 'graphic_eq' : 'volume_up'} className="text-[18px]" />
    </button>
  );
}

// ---------------- badges ----------------
export const BADGES = {
  yangi: { label: 'Yangi', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30' },
  doimiy: { label: 'Doimiy', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30' },
  eski: { label: 'Eski', cls: 'bg-slate-500/15 text-slate-500 dark:text-slate-400 border-slate-500/30' }
};
export const BADGE_ORDER = { yangi: 0, doimiy: 1, eski: 2 };

export function PeriodBadge({ badge }) {
  const b = BADGES[badge] || BADGES.doimiy;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wide ${b.cls}`}>
      {b.label}
    </span>
  );
}

export function Pill({ children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-container text-outline text-[10px] font-bold ${className}`}>
      {children}
    </span>
  );
}

// ---------------- chips + search ----------------
export function Chips({ options, value, onChange, ariaLabel }) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              active
                ? 'bg-amber-500 text-black border-amber-500 shadow-sm'
                : 'bg-surface border-outline-variant text-outline hover:text-on-surface hover:border-amber-400'
            }`}
          >
            {o.label}
            {o.locked && <span className="ml-1.5 text-amber-500 align-[-2px]"><LockIcon /></span>}
            {o.count !== undefined && <span className={`ml-1.5 ${active ? 'opacity-70' : 'opacity-60'}`}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder = 'Qidirish...' }) {
  return (
    <label className="relative block w-full sm:max-w-xs">
      <span className="sr-only">{placeholder}</span>
      <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-outline" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-amber-400"
      />
    </label>
  );
}

export function PageHeader({ icon, title, subtitle, onBack, right }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-outline-variant/60 pb-4">
      <div className="min-w-0">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex items-center gap-1 text-xs font-bold text-outline hover:text-amber-500 cursor-pointer"
          >
            <Icon name="arrow_back" className="text-[16px]" /> Orqaga
          </button>
        )}
        <h1 className="font-outfit text-2xl sm:text-3xl font-black text-on-surface tracking-tight flex items-center gap-2.5">
          {icon && <Icon name={icon} className="text-amber-500 text-[30px]" />}
          <span className="min-w-0">{title}</span>
        </h1>
        {subtitle && <p className="text-xs text-outline mt-1 font-medium">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function Toast({ text }) {
  if (!text) return null;
  return (
    <div role="status" className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-xl animate-fade-in">
      {text}
    </div>
  );
}

export function EmptyState({ icon = 'hourglass_empty', title, text }) {
  return (
    <div className="rounded-3xl border border-dashed border-outline-variant p-8 text-center space-y-2">
      <Icon name={icon} className="text-[36px] text-amber-500" />
      <p className="font-outfit font-black text-on-surface">{title}</p>
      {text && <p className="text-xs text-outline max-w-md mx-auto">{text}</p>}
    </div>
  );
}

// ---------------- highlighted sentence ----------------
export function Highlighted({ text, highlights = [], className = '' }) {
  const parts = useMemo(() => {
    const hs = (highlights || []).filter(Boolean).sort((a, b) => b.length - a.length);
    if (!hs.length) return [{ t: text, h: false }];
    const esc = hs.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(`(${esc.join('|')})`, 'g');
    return String(text).split(re).filter((s) => s !== '').map((s) => ({ t: s, h: hs.includes(s) }));
  }, [text, highlights]);
  return (
    <span className={className}>
      {parts.map((p, i) =>
        p.h ? (
          <mark key={i} className="bg-amber-400/25 text-amber-700 dark:text-amber-300 font-bold rounded px-0.5">{p.t}</mark>
        ) : (
          <React.Fragment key={i}>{p.t}</React.Fragment>
        )
      )}
    </span>
  );
}

// ---------------- answer checking ----------------
export const normalize = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[.!?,;:"]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function isCorrect(ex, value) {
  const candidates = [ex.answer, ...(Array.isArray(ex.accept) ? ex.accept : [])].filter((a) => a !== undefined && a !== null);
  if (ex.type === 'gapfill') {
    const given = (Array.isArray(value) ? value : String(value || '').split('|')).map(normalize);
    return candidates.some((c) => {
      const parts = String(c).split('|').map(normalize);
      return parts.length === given.length && parts.every((p, i) => p === given[i]);
    });
  }
  const v = normalize(Array.isArray(value) ? value.join(' ') : value);
  return candidates.some((c) => normalize(c) === v);
}

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export { shuffle };

// ---------------- speech recorder (record + transcript + AI feedback) ----------------
const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

export function SpeakRecorder({ prompt, target, checkPattern, sampleAnswer, minSeconds = 0, onResult, compact = false }) {
  const [state, setState] = useState('idle'); // idle | recording | evaluating | done
  const [transcript, setTranscript] = useState('');
  const [typed, setTyped] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [result, setResult] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [err, setErr] = useState('');
  const recRef = useRef(null);
  const mediaRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const finalRef = useRef('');

  useEffect(() => () => {
    try { recRef.current?.stop(); } catch (e) { /* noop */ }
    try { mediaRef.current?.stream?.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ }
    clearInterval(timerRef.current);
  }, []);

  const start = async () => {
    setErr('');
    setResult(null);
    setTranscript('');
    finalRef.current = '';
    setAudioUrl('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      trackRecording(mr);
      chunksRef.current = [];
      mr.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
      mediaRef.current = mr;
    } catch (e) {
      setErr("Mikrofonga ruxsat berilmadi. Javobni pastga yozib yuborishingiz mumkin.");
    }
    if (SR) {
      try {
        const rec = new SR();
        rec.lang = 'en-US';
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (ev) => {
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
            const r = ev.results[i];
            if (r.isFinal) finalRef.current += `${r[0].transcript} `;
            else interim += r[0].transcript;
          }
          setTranscript(`${finalRef.current}${interim}`.trim());
        };
        rec.onerror = () => {};
        rec.onend = () => {
          if (recRef.current === rec && mediaRef.current?.state === 'recording') {
            try { rec.start(); } catch (e) { /* noop */ }
          }
        };
        rec.start();
        recRef.current = rec;
      } catch (e) { /* no live transcript */ }
    }
    setSeconds(0);
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    setState('recording');
  };

  const stopAndEvaluate = async (textOverride) => {
    clearInterval(timerRef.current);
    const rec = recRef.current;
    recRef.current = null;
    try { rec?.stop(); } catch (e) { /* noop */ }
    try { if (mediaRef.current?.state === 'recording') mediaRef.current.stop(); } catch (e) { /* noop */ }
    const text = (textOverride ?? (transcript || finalRef.current || typed)).trim();
    setState('evaluating');
    const r = await evaluateSpeech({ transcript: text, target, prompt, checkPattern });
    setResult({ ...r, transcript: text });
    setState('done');
    onResult?.({ ...r, transcript: text });
  };

  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className={`rounded-2xl border border-outline-variant bg-surface-container/40 ${compact ? 'p-3' : 'p-4'} space-y-3`}>
      <div className="flex flex-wrap items-center gap-2">
        {state !== 'recording' ? (
          <button
            type="button"
            onClick={start}
            disabled={state === 'evaluating'}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs cursor-pointer disabled:opacity-50"
          >
            <Icon name="mic" className="text-[18px]" />
            {state === 'done' ? 'Qayta yozish' : 'Yozishni boshlash'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (seconds < minSeconds) return;
              stopAndEvaluate();
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 text-white font-black text-xs cursor-pointer ${seconds < minSeconds ? 'opacity-60' : ''}`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
            To'xtatish va tekshirish · {fmt(seconds)}
            {minSeconds > 0 && seconds < minSeconds && <span className="opacity-80">(kamida {fmt(minSeconds)})</span>}
          </button>
        )}
        {audioUrl && <audio src={audioUrl} controls className="h-9 max-w-full" />}
      </div>

      {state === 'recording' && (
        <p className="text-xs text-on-surface min-h-[1.5rem]">
          {transcript || <span className="text-outline">{SR ? 'Gapiring... matn shu yerda paydo bo\'ladi' : "Brauzeringiz ovozni matnga aylantirmaydi — gapirib bo'lgach, javobni pastga yozing."}</span>}
        </p>
      )}

      {(!SR || err) && state !== 'recording' && state !== 'done' && (
        <div className="space-y-2">
          <textarea
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            rows={3}
            placeholder="Javobingizni inglizcha yozing..."
            className="w-full p-3 rounded-xl bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-amber-400"
          />
          <button
            type="button"
            disabled={!typed.trim() || state === 'evaluating'}
            onClick={() => stopAndEvaluate(typed)}
            className="px-4 py-2 rounded-xl bg-surface-container border border-outline-variant text-xs font-bold text-on-surface cursor-pointer disabled:opacity-50"
          >
            Tekshirish
          </button>
        </div>
      )}
      {err && <p className="text-[11px] text-rose-500 font-semibold">{err}</p>}
      {state === 'evaluating' && <p className="text-xs text-outline">Tekshirilmoqda...</p>}

      {state === 'done' && result && (
        <div className={`rounded-xl p-3 border text-xs space-y-1.5 ${result.used ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-amber-500/40 bg-amber-500/10'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-on-surface flex items-center gap-1.5">
              <Icon name={result.used ? 'check_circle' : 'info'} className={`text-[18px] ${result.used ? 'text-emerald-500' : 'text-amber-500'}`} />
              {result.used ? 'Struktura ishlatildi' : 'Struktura topilmadi'}
            </span>
            <span className="font-black text-on-surface">{result.score}/100</span>
          </div>
          {result.transcript && <p className="text-outline italic">“{result.transcript}”</p>}
          <p className="text-on-surface">{result.feedbackUz}</p>
          {result.correctedSentence && (
            <p className="text-on-surface"><span className="font-bold">Yaxshiroq variant:</span> {result.correctedSentence}</p>
          )}
          {sampleAnswer && (
            <details className="pt-1">
              <summary className="cursor-pointer font-bold text-amber-600 dark:text-amber-400">Namuna javob</summary>
              <p className="mt-1 text-on-surface flex items-start gap-2"><TtsButton text={sampleAnswer} /> <span>{sampleAnswer}</span></p>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------- exercise runner ----------------
// Shows one question at a time with immediate feedback. Used by grammar sets and IELTS games.
export function ExerciseRunner({ exercises, initialAnswers = {}, onAnswer, onFinish, title, report }) {
  const [idx, setIdx] = useState(() => {
    const firstOpen = exercises.findIndex((e) => !initialAnswers[e.id]);
    return firstOpen === -1 ? 0 : firstOpen;
  });
  const [answers, setAnswers] = useState(initialAnswers);
  const [value, setValue] = useState(null);
  const [checked, setChecked] = useState(null); // { correct }
  const ex = exercises[idx];

  useEffect(() => {
    setValue(null);
    setChecked(answers[ex?.id] ? { correct: answers[ex.id].correct, value: answers[ex.id].value } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  if (!ex) return null;
  const total = exercises.length;
  const done = Object.keys(answers).filter((k) => exercises.some((e) => e.id === k)).length;

  const submit = (v) => {
    const correct = ex.type === 'speaking' ? Boolean(v?.used) : isCorrect(ex, v);
    const stored = ex.type === 'speaking' ? String(v?.transcript || '') : (Array.isArray(v) ? v.join(' | ') : String(v ?? ''));
    const next = { ...answers, [ex.id]: { value: stored, correct } };
    setAnswers(next);
    setChecked({ correct, value: stored });
    onAnswer?.(ex, stored, correct, next);
  };

  const goNext = () => {
    if (idx < total - 1) setIdx(idx + 1);
    else {
      const correctCount = exercises.filter((e) => answers[e.id]?.correct).length;
      onFinish?.({ correct: correctCount, total, percent: Math.round((correctCount / total) * 100), answers });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-[11px] font-bold text-outline">
        <span>{title}</span>
        <span>{idx + 1} / {total}</span>
      </div>
      <div className="h-1.5 rounded-full bg-surface-container overflow-hidden" aria-hidden="true">
        <div className="h-full bg-amber-500 transition-all" style={{ width: `${(done / total) * 100}%` }} />
      </div>

      <QuestionBody key={ex.id} ex={ex} value={value} setValue={setValue} locked={Boolean(checked)} onSubmit={submit} />

      {checked && ex.type !== 'speaking' && (
        <div
          role="alert"
          className={`rounded-2xl p-3 border text-xs space-y-1 ${checked.correct ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-rose-500/40 bg-rose-500/10'}`}
        >
          <p className="font-black text-on-surface flex items-center gap-1.5">
            <Icon name={checked.correct ? 'check_circle' : 'cancel'} className={`text-[18px] ${checked.correct ? 'text-emerald-500' : 'text-rose-500'}`} />
            {checked.correct ? "To'g'ri!" : "Noto'g'ri"}
          </p>
          {!checked.correct && (
            <p className="text-on-surface"><span className="font-bold">To'g'ri javob:</span> {String(ex.answer).replace(/\s*\|\s*/g, ' … ')}</p>
          )}
          {ex.explanationUz && <p className="text-outline">{ex.explanationUz}</p>}
          {report && report(ex) && <div className="pt-1"><ReportButton {...report(ex)} /></div>}
        </div>
      )}

      <div className="flex justify-between gap-2">
        <button
          type="button"
          disabled={idx === 0}
          onClick={() => setIdx(idx - 1)}
          className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-bold text-outline cursor-pointer disabled:opacity-40"
        >
          Oldingi
        </button>
        {checked ? (
          <button type="button" onClick={goNext} className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer">
            {idx < total - 1 ? 'Keyingi' : 'Natijani ko\'rish'}
          </button>
        ) : ex.type === 'speaking' ? (
          <button type="button" onClick={() => submit({ used: false, transcript: '' })} className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-bold text-outline cursor-pointer">
            O'tkazib yuborish
          </button>
        ) : null}
      </div>
    </div>
  );
}

function QuestionBody({ ex, value, setValue, locked, onSubmit }) {
  const inputCls = 'w-full px-3 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-amber-400 disabled:opacity-70';
  const checkBtn = (disabled, v) => (
    <button
      type="button"
      disabled={disabled || locked}
      onClick={() => onSubmit(v)}
      className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer disabled:opacity-40"
    >
      Tekshirish
    </button>
  );
  const typeLabel = {
    mcq: 'Variantni tanlang',
    gapfill: "Bo'sh joyni to'ldiring",
    errorcorrection: 'Xatoni toping va gapni tuzating',
    transform: "Gapni qayta tuzing",
    reorder: "So'zlarni tartibga soling",
    speaking: 'Say it — ovoz chiqarib ayting',
    tfng: 'True / False / Not Given'
  }[ex.type] || '';

  if (ex.type === 'mcq' || ex.type === 'tfng') {
    const options = ex.options || ['TRUE', 'FALSE', 'NOT GIVEN'];
    return (
      <div className="space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">{typeLabel}</p>
        <p className="text-base font-bold text-on-surface leading-relaxed">{ex.prompt}</p>
        <div className="grid gap-2" role="radiogroup">
          {options.map((o) => {
            const isAnswer = normalize(o) === normalize(ex.answer);
            const picked = value === o;
            let cls = 'border-outline-variant bg-surface hover:border-amber-400';
            if (locked && isAnswer) cls = 'border-emerald-500 bg-emerald-500/10';
            else if (locked && picked) cls = 'border-rose-500 bg-rose-500/10';
            return (
              <button
                key={o}
                type="button"
                role="radio"
                aria-checked={picked}
                disabled={locked}
                onClick={() => { setValue(o); onSubmit(o); }}
                className={`text-left px-4 py-3 rounded-xl border text-sm font-semibold text-on-surface transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${cls}`}
              >
                {o}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (ex.type === 'gapfill') {
    const pieces = String(ex.prompt).split('___');
    const vals = Array.isArray(value) ? value : Array(pieces.length - 1).fill('');
    return (
      <div className="space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">{typeLabel}</p>
        <p className="text-base font-semibold text-on-surface leading-loose">
          {pieces.map((p, i) => (
            <React.Fragment key={i}>
              {p}
              {i < pieces.length - 1 && (
                <input
                  aria-label={`${i + 1}-bo'sh joy`}
                  disabled={locked}
                  value={vals[i] || ''}
                  onChange={(e) => {
                    const n = [...vals];
                    n[i] = e.target.value;
                    setValue(n);
                  }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && vals.every((x) => x && x.trim())) onSubmit(vals); }}
                  className="inline-block mx-1 w-32 sm:w-40 px-2 py-1 rounded-lg bg-surface border-b-2 border-amber-500 text-sm text-on-surface focus:outline-none disabled:opacity-70"
                />
              )}
            </React.Fragment>
          ))}
        </p>
        {checkBtn(!vals.every((x) => x && x.trim()), vals)}
      </div>
    );
  }

  if (ex.type === 'reorder') {
    const picked = Array.isArray(value) ? value : [];
    const words = ex.words || String(ex.answer).split(' ');
    const pool = words.map((w, i) => ({ w, i })).filter((x) => !picked.some((p) => p.i === x.i));
    return (
      <div className="space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">{typeLabel}</p>
        {ex.prompt && <p className="text-sm text-outline">{ex.prompt}</p>}
        <div className="min-h-[52px] p-3 rounded-xl border-2 border-dashed border-amber-500/50 flex flex-wrap gap-2">
          {picked.map((p) => (
            <button key={p.i} type="button" disabled={locked} onClick={() => setValue(picked.filter((x) => x.i !== p.i))} className="px-3 py-1.5 rounded-lg bg-amber-500 text-black text-sm font-bold cursor-pointer">
              {p.w}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {pool.map((x) => (
            <button key={x.i} type="button" disabled={locked} onClick={() => setValue([...picked, x])} className="px-3 py-1.5 rounded-lg bg-surface-container border border-outline-variant text-sm font-bold text-on-surface cursor-pointer hover:border-amber-400">
              {x.w}
            </button>
          ))}
        </div>
        {checkBtn(pool.length > 0, picked.map((p) => p.w).join(' '))}
      </div>
    );
  }

  if (ex.type === 'speaking') {
    return (
      <div className="space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">{typeLabel}</p>
        <div className="flex items-start gap-2">
          <TtsButton text={ex.prompt} />
          <p className="text-base font-bold text-on-surface leading-relaxed">{ex.prompt}</p>
        </div>
        {ex.promptUz && <p className="text-xs text-outline">{ex.promptUz}</p>}
        {ex.target && <Pill>Struktura: {ex.target}</Pill>}
        <SpeakRecorder
          prompt={ex.prompt}
          target={ex.target}
          checkPattern={ex.checkPattern}
          sampleAnswer={ex.sampleAnswer}
          onResult={(r) => onSubmit(r)}
        />
      </div>
    );
  }

  // errorcorrection / transform: free text
  const v = typeof value === 'string' ? value : (ex.type === 'errorcorrection' ? ex.prompt : '');
  return (
    <div className="space-y-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">{typeLabel}</p>
      <p className="text-base font-semibold text-on-surface leading-relaxed">{ex.prompt}</p>
      <input
        aria-label="Javob"
        disabled={locked}
        value={v}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && v.trim()) onSubmit(v); }}
        className={inputCls}
      />
      {checkBtn(!v.trim(), v)}
    </div>
  );
}

// ---------------- "Xato haqida xabar berish" ----------------
export const REPORT_REASONS = ["Tarjima noto'g'ri", "Misol gap xato yoki g'alati", "Ibora noto'g'ri ishlatilgan", 'Imlo yoki grammatika xatosi', 'Boshqa'];

export function useReported(type, id) {
  const key = reportKey(type, id);
  const [on, setOn] = useState(() => getReportedKeys().has(key));
  useEffect(() => {
    setOn(getReportedKeys().has(key));
    return onReportedChange(() => setOn(getReportedKeys().has(key)));
  }, [key]);
  return on;
}

// type: phrase | vocab | gameQuestion | tfng | article | keyIdea
export function ReportButton({ type, id, className = '' }) {
  const reported = useReported(type, id);
  const [open, setOpen] = useState(false);
  if (reported) {
    return (
      <span className={`inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 ${className}`}>
        <Icon name="check" className="text-[14px]" />Xabar yuborildi
      </span>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        title="Xato haqida xabar berish"
        className={`inline-flex items-center gap-1 text-[10px] font-bold text-outline hover:text-rose-500 rounded-md px-1 py-0.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${className}`}
      >
        <span aria-hidden="true">🚩</span>Xato haqida xabar berish
      </button>
      {open && <ReportModal type={type} id={id} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReportModal({ type, id, onClose }) {
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | done
  const [error, setError] = useState('');
  const firstRef = useRef(null);
  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    if (state !== 'done') return undefined;
    const t = setTimeout(onClose, 1600);
    return () => clearTimeout(t);
  }, [state, onClose]);
  const submit = async () => {
    if (!reason) { setError('Sababni tanlang'); return; }
    setState('sending');
    setError('');
    try {
      await sendReport({ contentType: type, contentId: id, reason, comment: comment.trim() });
      setState('done');
    } catch (e) {
      setError(e.message);
      setState('idle');
    }
  };
  const body = (
    <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-3 bg-black/60" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="report-title" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-3xl bg-surface border border-outline-variant shadow-2xl p-5 space-y-4 font-sans">
        {state === 'done' ? (
          <div className="py-6 text-center space-y-2">
            <Icon name="check_circle" className="text-emerald-500 text-[40px]" />
            <p className="font-black text-on-surface">Rahmat! Xabaringiz qabul qilindi.</p>
          </div>
        ) : (
          <>
            <h2 id="report-title" className="font-outfit font-black text-lg text-on-surface flex items-center gap-2"><span aria-hidden="true">🚩</span>Xato haqida xabar berish</h2>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Sabab">
              {REPORT_REASONS.map((r, i) => (
                <button
                  key={r}
                  ref={i === 0 ? firstRef : undefined}
                  type="button"
                  role="radio"
                  aria-checked={reason === r}
                  onClick={() => setReason(r)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${reason === r ? 'bg-amber-500 text-black border-amber-500' : 'border-outline-variant text-on-surface hover:border-amber-400'}`}
                >
                  {r}
                </button>
              ))}
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-outline">Izoh (ixtiyoriy)</span>
              <textarea
                value={comment}
                maxLength={300}
                rows={3}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Qanday xato ekanini qisqacha yozing..."
                className="w-full px-3 py-2 rounded-xl bg-surface-container/50 border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-amber-400 resize-none"
              />
              <span className="block text-right text-[10px] text-outline">{comment.length}/300</span>
            </label>
            {error && <p className="text-xs font-bold text-rose-500" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-bold text-on-surface cursor-pointer">Bekor qilish</button>
              <button type="button" disabled={state === 'sending'} onClick={submit} className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer disabled:opacity-50">
                {state === 'sending' ? 'Yuborilmoqda...' : 'Yuborish'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
  return createPortal(body, document.body);
}

// one-letter typo tolerance (Levenshtein distance <= 1)
export function withinOneEdit(a, b) {
  a = normalize(a); b = normalize(b);
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; let j = 0; let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (a.length < b.length) j += 1;
    else { i += 1; j += 1; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
