import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, award, fetchContent, fetchProgress, flushPendingAwards, getCachedContent, getLocalProgress, isDue, saveProgress } from './api';
import { Chips, EmptyState, ExerciseRunner, Highlighted, Icon, PageHeader, Pill, SearchBox, Toast, TtsButton, shuffle } from './ui';

const MASTERY = 80;
const BASE_XP = 15;
const BONUS_XP = 10;
const SET_INFO = {
  1: { title: '1-set · Tanlash va to\'ldirish', short: 'Set 1' },
  2: { title: '2-set · Tuzatish va qayta tuzish', short: 'Set 2' },
  3: { title: "3-set · Say it (ovozli)", short: 'Say it' }
};

const setsOf = (topic) => [1, 2, 3].filter((s) => (topic.exercises || []).some((e) => Number(e.set) === s));

export function topicStatus(topic, p) {
  if (p?.mastered) return { key: 'mastered', label: "O'zlashtirildi", percent: 100 };
  const sets = setsOf(topic);
  const scores = sets.map((s) => Number(p?.setScores?.[s]) || 0);
  const answered = Object.keys(p?.answers || {}).length;
  if (!answered && !scores.some(Boolean)) return { key: 'new', label: 'Boshlanmagan', percent: 0 };
  const total = (topic.exercises || []).length || 1;
  const percent = Math.min(99, Math.round((answered / total) * 100));
  return { key: 'progress', label: `Jarayonda · ${percent}%`, percent };
}

function StatusPill({ status }) {
  const cls = status.key === 'mastered'
    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
    : status.key === 'progress'
      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
      : 'bg-surface-container text-outline';
  return <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${cls}`}>{status.key === 'mastered' ? '✓ ' : ''}{status.label}</span>;
}

function TopicCard({ topic, progress, recommended, locked = false, onOpen }) {
  const st = topicStatus(topic, progress);
  const count = (topic.exercises || []).length;
  return (
    <button
      type="button"
      onClick={() => onOpen(topic)}
      className={`text-left rounded-3xl p-5 border bg-surface hover:border-amber-400 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-4 group focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
        recommended ? 'border-amber-500 ring-1 ring-amber-500/40' : 'border-outline-variant'
      }`}
    >
      <div className="space-y-3 w-full">
        <div className="flex items-start justify-between gap-2">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Icon name={topic.icon || 'spellcheck'} className="text-[22px]" />
          </div>
          <div className="flex flex-wrap justify-end items-center gap-1.5">
            {recommended && <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-black">Tavsiya etiladi</span>}
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-surface-container text-outline">{topic.level}</span>
          </div>
        </div>
        <div>
          <h3 className="font-outfit font-black text-base text-on-surface group-hover:text-amber-600 transition-colors">{topic.title}</h3>
          <p className="text-xs text-outline mt-1 leading-relaxed line-clamp-2">{topic.descriptionUz}</p>
        </div>
        {topic.formula && (
          <p className="font-mono text-[11px] px-2.5 py-1.5 rounded-lg bg-surface-container text-on-surface truncate" title={topic.formula}>{topic.formula}</p>
        )}
      </div>
      <div className="w-full pt-3 border-t border-outline-variant/50 flex items-center justify-between gap-2 text-xs font-bold">
        <span className="text-amber-600 dark:text-amber-400">{count} mashq · +{topic.xpReward || BASE_XP} XP</span>
        {locked ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <Icon name="lock" className="text-[14px]" /> VIP
          </span>
        ) : <StatusPill status={st} />}
      </div>
    </button>
  );
}

// ---------------- lesson page ----------------
function LessonView({ topic, progress, onBack, onProgress, onStatsUpdate, onNext, nextTopic }) {
  const lesson = topic.lesson || {};
  const sets = setsOf(topic);
  const [step, setStep] = useState(progress?.step && progress.step !== 'result' ? progress.step : 'learn'); // learn | set-1 | set-2 | set-3 | result | retry
  const [result, setResult] = useState(null);
  const [toast, setToast] = useState('');
  const answers = progress?.answers || {};

  const flash = (t) => { setToast(t); setTimeout(() => setToast(''), 3200); };

  const persist = (patch) => onProgress(topic.id, { ...patch, step: patch.step ?? step });

  const finishTopic = async (setScores) => {
    const allSets = sets.map((s) => Number(setScores[s]) || 0);
    const mastered = allSets.length > 0 && allSets.every((v) => v >= MASTERY);
    const perfect = allSets.length > 0 && allSets.every((v) => v === 100);
    let xpGained = 0;
    if (mastered && !progress?.mastered) {
      const r = await award({ type: 'grammar', eventKey: `grammar_v2_${topic.id}`, xp: topic.xpReward || BASE_XP, coins: 5, meta: { topicId: topic.id, title: topic.title } });
      if (r?.userStats) onStatsUpdate?.(r.userStats, r.alreadyAwarded ? null : r.awarded, topic.title);
      if (r && !r.alreadyAwarded) xpGained += r.awarded?.xp || 0;
      persist({ mastered: true, masteredAt: new Date().toISOString(), nextReviewDate: addDays(3), reviewStage: 1, step: 'result' });
    }
    if (perfect) {
      const r = await award({ type: 'grammar', eventKey: `grammar_v2_bonus_${topic.id}`, xp: BONUS_XP, meta: { topicId: topic.id, bonus: true } });
      if (r?.userStats && !r.alreadyAwarded) {
        onStatsUpdate?.(r.userStats, r.awarded, `${topic.title} · 100%`);
        xpGained += r.awarded?.xp || 0;
      }
    }
    if (xpGained) flash(`+${xpGained} XP qo'shildi!`);
    return { mastered, perfect, xpGained };
  };

  const onSetFinish = async (setNo, r) => {
    const setScores = { ...(progress?.setScores || {}), [setNo]: r.percent };
    const nextSet = sets.find((s) => s > setNo);
    const allDone = !nextSet;
    persist({ setScores, percent: Math.round(sets.reduce((a, s) => a + (Number(setScores[s]) || 0), 0) / sets.length), step: allDone ? 'result' : `set-${nextSet}` });
    if (allDone) {
      const fin = await finishTopic(setScores);
      setResult({ setScores, ...fin });
      setStep('result');
    } else {
      setStep(`set-${nextSet}`);
    }
  };

  const mistakes = (topic.exercises || []).filter((e) => answers[e.id] && !answers[e.id].correct);

  const stepper = (
    <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Dars bosqichlari">
      {[{ id: 'learn', label: 'Qoida' }, ...sets.map((s) => ({ id: `set-${s}`, label: SET_INFO[s].short })), { id: 'result', label: 'Natija' }].map((s) => {
        const active = step === s.id || (step === 'retry' && s.id === 'result');
        const score = s.id.startsWith('set-') ? progress?.setScores?.[s.id.slice(4)] : undefined;
        return (
          <button
            key={s.id}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => { setStep(s.id); if (s.id === 'result') setResult((r) => r || { setScores: progress?.setScores || {}, mastered: progress?.mastered }); }}
            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold border cursor-pointer ${
              active ? 'bg-amber-500 text-black border-amber-500' : 'bg-surface border-outline-variant text-outline hover:text-on-surface'
            }`}
          >
            {s.label}{score !== undefined ? ` · ${score}%` : ''}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-5 animate-fade-in pb-16">
      <Toast text={toast} />
      <PageHeader
        icon={topic.icon || 'spellcheck'}
        title={topic.title}
        subtitle={`${topic.level}${topic.purpose ? ` · ${topic.purpose}` : ''} · ~10 daqiqa · +${topic.xpReward || BASE_XP} XP`}
        onBack={onBack}
      />
      {stepper}

      {step === 'learn' && (
        <div className="space-y-5">
          {/* 1. Rule */}
          <section className="rounded-3xl border border-outline-variant bg-surface p-5 space-y-3" aria-labelledby="rule-h">
            <h2 id="rule-h" className="font-outfit font-black text-lg text-on-surface flex items-center gap-2"><Icon name="menu_book" className="text-amber-500" /> 1. Qoida</h2>
            {lesson.ruleUz && <p className="text-sm text-on-surface leading-relaxed">{lesson.ruleUz}</p>}
            {lesson.ruleEn && <p className="text-sm text-outline leading-relaxed italic">{lesson.ruleEn}</p>}
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 space-y-1.5">
              <p className="text-[11px] font-black uppercase tracking-wide text-amber-600 dark:text-amber-400">Formula</p>
              <p className="font-mono text-sm sm:text-base font-bold text-on-surface">{topic.formula}</p>
              {(lesson.formulaLines || []).map((f, i) => <p key={i} className="font-mono text-xs text-on-surface/80">{f}</p>)}
            </div>
            {lesson.whenToUse?.length > 0 && (
              <div>
                <p className="text-xs font-black text-on-surface mb-1.5">Qachon ishlatiladi:</p>
                <ul className="space-y-1">
                  {lesson.whenToUse.map((w, i) => (
                    <li key={i} className="text-sm text-on-surface flex gap-2"><span className="text-amber-500">•</span><span>{w}</span></li>
                  ))}
                </ul>
              </div>
            )}
            {lesson.watchOutEn && <p className="text-xs text-outline"><span className="font-bold text-rose-500">Watch out:</span> {lesson.watchOutEn}</p>}
            {lesson.ieltsParts?.length > 0 && <div className="flex gap-1.5">{lesson.ieltsParts.map((p) => <Pill key={p}>IELTS {p}</Pill>)}</div>}
          </section>

          {/* 2. Examples */}
          <section className="rounded-3xl border border-outline-variant bg-surface p-5 space-y-3" aria-labelledby="ex-h">
            <h2 id="ex-h" className="font-outfit font-black text-lg text-on-surface flex items-center gap-2"><Icon name="format_quote" className="text-amber-500" /> 2. Misollar</h2>
            <ul className="space-y-2.5">
              {(lesson.examples || []).map((e, i) => (
                <li key={i} className="flex items-start gap-3 p-3 rounded-2xl bg-surface-container/50">
                  <TtsButton text={e.en} />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm sm:text-base text-on-surface leading-relaxed"><Highlighted text={e.en} highlights={e.highlight} /></p>
                    <p className="text-xs text-outline">{e.uz}</p>
                  </div>
                  {e.tag && <Pill className="ml-auto shrink-0 hidden sm:inline-flex">{e.tag}</Pill>}
                </li>
              ))}
            </ul>
          </section>

          {/* 3. Common mistakes */}
          {lesson.commonMistakes?.length > 0 && (
            <section className="rounded-3xl border border-outline-variant bg-surface p-5 space-y-3" aria-labelledby="mis-h">
              <h2 id="mis-h" className="font-outfit font-black text-lg text-on-surface flex items-center gap-2"><Icon name="report" className="text-amber-500" /> 3. Odatiy xatolar</h2>
              <ul className="space-y-2.5">
                {lesson.commonMistakes.map((m, i) => (
                  <li key={i} className="p-3 rounded-2xl bg-surface-container/50 space-y-1 text-sm">
                    <p className="text-rose-500 line-through decoration-2">✗ {m.wrong}</p>
                    <p className="text-emerald-600 dark:text-emerald-400 font-bold">✓ {m.right}</p>
                    <p className="text-xs text-outline">{m.noteUz}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Band booster (Advanced track) */}
          {lesson.bandBooster?.length > 0 && (
            <section className="rounded-3xl border border-amber-500/40 bg-amber-500/5 p-5 space-y-3" aria-labelledby="bb-h">
              <h2 id="bb-h" className="font-outfit font-black text-lg text-on-surface flex items-center gap-2"><Icon name="rocket_launch" className="text-amber-500" /> Band booster</h2>
              {lesson.bandBooster.map((b, i) => (
                <div key={i} className="grid sm:grid-cols-2 gap-2">
                  <div className="p-3 rounded-2xl bg-surface border border-outline-variant">
                    <p className="text-[10px] font-black text-outline mb-1">BAND 6</p>
                    <p className="text-sm text-on-surface">{b.band6}</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-surface border border-emerald-500/40">
                    <p className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 mb-1 flex items-center justify-between">BAND 8 <TtsButton text={b.band8} /></p>
                    <p className="text-sm text-on-surface font-semibold">{b.band8}</p>
                  </div>
                  {b.noteUz && <p className="sm:col-span-2 text-xs text-outline">{b.noteUz}</p>}
                </div>
              ))}
            </section>
          )}

          {sets.length > 0 ? (
            <button type="button" onClick={() => { setStep(`set-${sets[0]}`); persist({ step: `set-${sets[0]}` }); }} className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-black text-sm cursor-pointer">
              4. Mashqlarni boshlash →
            </button>
          ) : (
            <p className="text-xs text-outline">Bu mavzu uchun mashqlar hali qo'shilmagan.</p>
          )}
        </div>
      )}

      {step.startsWith('set-') && (() => {
        const setNo = Number(step.slice(4));
        const list = (topic.exercises || []).filter((e) => Number(e.set) === setNo);
        return (
          <section className="rounded-3xl border border-outline-variant bg-surface p-5">
            <ExerciseRunner
              key={step}
              title={SET_INFO[setNo]?.title}
              exercises={list}
              initialAnswers={Object.fromEntries(list.filter((e) => answers[e.id]).map((e) => [e.id, answers[e.id]]))}
              onAnswer={(ex, value, correct) => persist({ answers: { [ex.id]: { value, correct } } })}
              onFinish={(r) => onSetFinish(setNo, r)}
            />
          </section>
        );
      })()}

      {step === 'retry' && mistakes.length > 0 && (
        <section className="rounded-3xl border border-outline-variant bg-surface p-5">
          <ExerciseRunner
            key="retry"
            title="Xatolarni qayta ishlash"
            exercises={mistakes}
            onAnswer={(ex, value, correct) => persist({ answers: { [ex.id]: { value, correct } } })}
            onFinish={async () => {
              // recompute set scores from the merged answers
              const merged = getLocalProgress().grammar?.[topic.id]?.answers || {};
              const setScores = {};
              sets.forEach((s) => {
                const list = (topic.exercises || []).filter((e) => Number(e.set) === s);
                setScores[s] = Math.round((list.filter((e) => merged[e.id]?.correct).length / list.length) * 100);
              });
              persist({ setScores, step: 'result' });
              const fin = await finishTopic(setScores);
              setResult({ setScores, ...fin });
              setStep('result');
            }}
          />
        </section>
      )}

      {(step === 'result' || (step === 'retry' && mistakes.length === 0)) && (() => {
        const setScores = result?.setScores || progress?.setScores || {};
        const overall = sets.length ? Math.round(sets.reduce((a, s) => a + (Number(setScores[s]) || 0), 0) / sets.length) : 0;
        const mastered = result?.mastered ?? progress?.mastered;
        return (
          <section className="rounded-3xl border border-outline-variant bg-surface p-5 sm:p-6 space-y-5" aria-labelledby="res-h">
            <div className="text-center space-y-2">
              <div className={`w-16 h-16 mx-auto rounded-3xl flex items-center justify-center ${mastered ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'}`}>
                <Icon name={mastered ? 'workspace_premium' : 'trending_up'} className="text-[34px]" />
              </div>
              <h2 id="res-h" className="font-outfit font-black text-2xl text-on-surface">{overall}%</h2>
              <p className="text-sm text-outline">
                {mastered ? "Mavzu o'zlashtirildi! 3 va 7 kundan keyin takrorlash uchun qaytadi." : `O'zlashtirish uchun har bir setda kamida ${MASTERY}% kerak.`}
              </p>
              {result?.xpGained > 0 && <p className="text-sm font-black text-amber-500">+{result.xpGained} XP</p>}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {sets.map((s) => (
                <div key={s} className="rounded-2xl bg-surface-container/60 p-3 text-center">
                  <p className="text-[10px] font-bold text-outline">{SET_INFO[s].short}</p>
                  <p className={`font-black text-lg ${Number(setScores[s]) >= MASTERY ? 'text-emerald-500' : 'text-on-surface'}`}>{Number(setScores[s]) || 0}%</p>
                </div>
              ))}
            </div>
            {mistakes.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-black text-on-surface">Xatolar ({mistakes.length})</p>
                <ul className="space-y-1.5">
                  {mistakes.map((m) => (
                    <li key={m.id} className="text-xs p-2.5 rounded-xl bg-rose-500/5 border border-rose-500/20">
                      <p className="text-on-surface">{m.prompt}</p>
                      {m.type !== 'speaking' && <p className="text-emerald-600 dark:text-emerald-400 font-bold">→ {String(m.answer).replace(/\s*\|\s*/g, ' … ')}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              {mistakes.length > 0 && (
                <button type="button" onClick={() => setStep('retry')} className="flex-1 px-5 py-3 rounded-2xl border border-amber-500 text-amber-600 dark:text-amber-400 font-black text-sm cursor-pointer">
                  Xatolarni qayta ishlash
                </button>
              )}
              {nextTopic && (
                <button type="button" onClick={onNext} className="flex-1 px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-black text-sm cursor-pointer">
                  Keyingi dars: {nextTopic.title} →
                </button>
              )}
            </div>
          </section>
        );
      })()}
    </div>
  );
}

// ---------------- spaced review (3 quick questions) ----------------
function ReviewView({ topics, progress, onBack, onDone }) {
  const due = topics.filter((t) => progress[t.id]?.mastered && isDue(progress[t.id]?.nextReviewDate));
  const [i, setI] = useState(0);
  const topic = due[i];
  const items = useMemo(() => {
    if (!topic) return [];
    const pool = (topic.exercises || []).filter((e) => ['mcq', 'gapfill', 'errorcorrection', 'transform', 'reorder'].includes(e.type));
    return shuffle(pool).slice(0, 3).map((e) => ({ ...e, id: `review-${e.id}` }));
  }, [topic]);
  if (!topic) {
    return (
      <div className="space-y-4">
        <PageHeader icon="replay" title="Takrorlash" onBack={onBack} />
        <EmptyState icon="task_alt" title="Bugun takrorlash yo'q" text="O'zlashtirilgan mavzular 3 va 7 kundan keyin shu yerda paydo bo'ladi." />
      </div>
    );
  }
  return (
    <div className="space-y-4 animate-fade-in">
      <PageHeader icon="replay" title={`Takrorlash: ${topic.title}`} subtitle={`${i + 1} / ${due.length} mavzu · 3 ta tezkor savol`} onBack={onBack} />
      <section className="rounded-3xl border border-outline-variant bg-surface p-5">
        <ExerciseRunner
          key={topic.id}
          title={topic.formula}
          exercises={items}
          onFinish={(r) => {
            const stage = Number(progress[topic.id]?.reviewStage) || 1;
            const ok = r.percent >= 66;
            onDone(topic.id, {
              reviewStage: ok ? stage + 1 : stage,
              nextReviewDate: ok ? (stage >= 2 ? null : addDays(7)) : addDays(1)
            });
            if (i < due.length - 1) setI(i + 1);
            else onBack();
          }}
        />
      </section>
    </div>
  );
}

// ---------------- hub ----------------
// FREE tarifda yopiq treklar (VIP berilgach ochiladi)
const PREMIUM_TRACKS = ['advanced'];

export default function GrammarHub({ onStatsUpdate, isFree = false, onPremiumRequired }) {
  const [content, setContent] = useState(() => getCachedContent('grammar'));
  const [progress, setProgress] = useState(() => getLocalProgress().grammar || {});
  const [loading, setLoading] = useState(!getCachedContent('grammar'));
  const [error, setError] = useState('');
  const [track, setTrackRaw] = useState(() => {
    const saved = sessionStorage.getItem('grammar_track') || 'core';
    return isFree && PREMIUM_TRACKS.includes(saved) ? 'core' : saved;
  });
  const isTrackLocked = useCallback((id) => isFree && PREMIUM_TRACKS.includes(id), [isFree]);
  const setTrack = useCallback((id) => {
    if (isTrackLocked(id)) { onPremiumRequired?.('Advanced Grammar Structures'); return; }
    setTrackRaw(id);
  }, [isTrackLocked, onPremiumRequired]);
  // tarif FREE ga o'zgarsa, yopiq trekdan chiqaramiz
  useEffect(() => { if (isTrackLocked(track)) setTrackRaw('core'); }, [isTrackLocked, track]);
  const [level, setLevel] = useState(() => sessionStorage.getItem('grammar_level') || 'B1');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(null);
  const [reviewMode, setReviewMode] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchContent('grammar')
      .then((d) => { if (alive) { setContent(d); setError(''); } })
      .catch(() => { if (alive && !getCachedContent('grammar')) setError("Kontentni yuklab bo'lmadi. Internetni tekshiring."); })
      .finally(() => alive && setLoading(false));
    fetchProgress().then((p) => alive && setProgress(p.grammar || {}));
    flushPendingAwards(onStatsUpdate);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { sessionStorage.setItem('grammar_track', track); }, [track]);
  useEffect(() => { sessionStorage.setItem('grammar_level', level); }, [level]);

  const onProgress = useCallback((topicId, patch) => {
    const all = saveProgress('grammar', topicId, patch);
    setProgress({ ...(all.grammar || {}) });
  }, []);

  const topics = useMemo(() => [...(content?.topics || [])].sort((a, b) => (a.order || 0) - (b.order || 0)), [content]);
  const tracks = content?.tracks || [];
  const visibleLevels = (content?.levels || ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']).filter((l) => !(content?.hiddenLevels || ['C2']).includes(l));

  const listFor = useCallback((tr, lv) => topics.filter((t) => t.trackId === tr && (tr !== 'core' || t.level === lv)), [topics]);
  // Tanlangan trek/daraja bo'sh bo'lsa (masalan, sessiyada C1 saqlanib qolgan), mavzusi bor birinchisiga o'tamiz
  useEffect(() => {
    if (!topics.length) return;
    if (!topics.some((t) => t.trackId === track)) {
      const firstTrack = tracks.find((tr) => topics.some((t) => t.trackId === tr.id));
      if (firstTrack) setTrack(firstTrack.id);
      return;
    }
    if (track === 'core' && !topics.some((t) => t.trackId === 'core' && t.level === level)) {
      const firstLevel = visibleLevels.find((l) => topics.some((t) => t.trackId === 'core' && t.level === l));
      if (firstLevel) setLevel(firstLevel);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topics, track]);

  const current = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return topics.filter((t) => `${t.title} ${t.formula} ${t.descriptionUz} ${t.level} ${t.purpose || ''}`.toLowerCase().includes(q));
    }
    return listFor(track, level);
  }, [topics, query, track, level, listFor]);

  const recommended = useMemo(() => {
    const list = listFor(track, level);
    return list.find((t) => topicStatus(t, progress[t.id]).key === 'progress') || list.find((t) => !progress[t.id]?.mastered) || null;
  }, [listFor, track, level, progress]);

  const reviewTopics = topics.filter((t) => !isTrackLocked(t.trackId));
  const dueCount = reviewTopics.filter((t) => progress[t.id]?.mastered && isDue(progress[t.id]?.nextReviewDate)).length;

  const openTopicSafe = (t) => {
    if (isTrackLocked(t.trackId)) { onPremiumRequired?.('Advanced Grammar Structures'); return; }
    setOpenId(t.id);
  };
  const openTopic = topics.find((t) => t.id === openId && !isTrackLocked(t.trackId));
  if (openTopic) {
    const siblings = openTopic.trackId === 'core' ? listFor('core', openTopic.level) : listFor(openTopic.trackId);
    const nextTopic = siblings[siblings.findIndex((t) => t.id === openTopic.id) + 1] || null;
    return (
      <LessonView
        key={openTopic.id}
        topic={openTopic}
        progress={progress[openTopic.id]}
        onBack={() => setOpenId(null)}
        onProgress={onProgress}
        onStatsUpdate={onStatsUpdate}
        nextTopic={nextTopic}
        onNext={() => nextTopic && openTopicSafe(nextTopic)}
      />
    );
  }
  if (reviewMode) {
    return <ReviewView topics={reviewTopics} progress={progress} onBack={() => setReviewMode(false)} onDone={onProgress} />;
  }

  const trackMeta = tracks.find((t) => t.id === track);
  return (
    <div className="space-y-6 animate-fade-in font-sans pb-16">
      <PageHeader
        icon="spellcheck"
        title="Grammar"
        subtitle="Darajalar bo'yicha qoidalar, misollar va mashqlar — har bir dars ~10 daqiqa"
        right={<SearchBox value={query} onChange={setQuery} placeholder="Grammatik mavzu qidirish..." />}
      />

      {dueCount > 0 && (
        <button type="button" onClick={() => setReviewMode(true)} className="w-full text-left rounded-2xl p-4 border border-amber-500/50 bg-amber-500/10 flex items-center gap-3 cursor-pointer hover:bg-amber-500/15">
          <Icon name="replay" className="text-amber-500 text-[26px]" />
          <div className="flex-1">
            <p className="font-black text-sm text-on-surface">Takrorlash navbati: {dueCount} ta mavzu</p>
            <p className="text-xs text-outline">Har biri uchun 3 ta tezkor savol</p>
          </div>
          <Icon name="arrow_forward" className="text-amber-500" />
        </button>
      )}

      {!query && (
        <div className="space-y-3">
          <Chips
            ariaLabel="Treklar"
            value={track}
            onChange={setTrack}
            options={tracks.map((t) => ({ value: t.id, label: t.name, locked: isTrackLocked(t.id), count: topics.filter((x) => x.trackId === t.id).length }))}
          />
          {trackMeta?.nameUz && <p className="text-xs text-outline">{trackMeta.nameUz}</p>}
          {track === 'core' && (
            <Chips
              ariaLabel="Darajalar"
              value={level}
              onChange={setLevel}
              options={visibleLevels.map((l) => ({ value: l, label: l, count: topics.filter((x) => x.trackId === 'core' && x.level === l).length }))}
            />
          )}
        </div>
      )}

      {loading && !content ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[0, 1, 2].map((i) => <div key={i} className="h-56 rounded-3xl bg-surface-container animate-pulse" />)}
        </div>
      ) : error ? (
        <EmptyState icon="wifi_off" title={error} />
      ) : current.length === 0 ? (
        <EmptyState
          icon={query ? 'search_off' : 'hourglass_empty'}
          title={query ? 'Hech narsa topilmadi' : 'Tez orada'}
          text={query ? "Boshqa so'z bilan qidirib ko'ring." : "Bu bo'lim uchun darslar tayyorlanmoqda."}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {current.map((t) => (
            <TopicCard key={t.id} topic={t} progress={progress[t.id]} recommended={!query && recommended?.id === t.id} locked={isTrackLocked(t.trackId)} onOpen={openTopicSafe} />
          ))}
        </div>
      )}
    </div>
  );
}
