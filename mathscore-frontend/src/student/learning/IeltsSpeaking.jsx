import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DAY, addDays, award, fetchContent, fetchProgress, flushPendingAwards, getCachedContent, getLocalProgress, isDue, saveProgress, syncReportedKeys } from './api';
import { BADGE_ORDER, Chips, EmptyState, ExerciseRunner, Icon, LockIcon, PageHeader, PeriodBadge, Pill, ReportButton, SearchBox, SpeakRecorder, Toast, TtsButton, normalize, shuffle, withinOneEdit } from './ui';

const GAME_XP = 15;
const GAME_BONUS_XP = 5;
const SR_DAYS = [1, 3, 7];
const today = () => new Date().toISOString().slice(0, 10);

const sortTopics = (list) =>
  [...list].sort((a, b) => (BADGE_ORDER[a.badge] ?? 1) - (BADGE_ORDER[b.badge] ?? 1) || (a.number || 0) - (b.number || 0));

function useFilters(list, fields) {
  const [badge, setBadge] = useState('all');
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortTopics(list).filter((t) => (badge === 'all' || t.badge === badge) && (!q || fields(t).toLowerCase().includes(q)));
  }, [list, badge, query, fields]);
  const counts = useMemo(() => ({
    all: list.length,
    yangi: list.filter((t) => t.badge === 'yangi').length,
    doimiy: list.filter((t) => t.badge === 'doimiy').length,
    eski: list.filter((t) => t.badge === 'eski').length
  }), [list]);
  const bar = (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <Chips
        ariaLabel="Davr bo'yicha filtr"
        value={badge}
        onChange={setBadge}
        options={[
          { value: 'all', label: 'Hammasi', count: counts.all },
          { value: 'yangi', label: 'Yangi', count: counts.yangi },
          { value: 'doimiy', label: 'Doimiy', count: counts.doimiy },
          { value: 'eski', label: 'Eski', count: counts.eski }
        ]}
      />
      <SearchBox value={query} onChange={setQuery} placeholder="Mavzu yoki savol qidirish..." />
    </div>
  );
  return { filtered, bar };
}

// ======================= LANDING =======================
function Landing({ data, onNavigate, lockedPages = [], freeTrialPages = [] }) {
  const t = data?.topics || [];
  const cards = [
    { page: 'ielts-part1', icon: 'chat', title: 'Speaking Part 1', text: "Qisqa savollar · mavzuga oid so'z va iboralar", stat: `${t.filter((x) => x.part === 1).length} mavzu` },
    { page: 'ielts-part2', icon: 'style', title: 'Speaking Part 2', text: "Cue card'lar · kategoriya so'zlari · 5 ta o'yin", stat: `${t.filter((x) => x.part === 2).length} cue card` },
    { page: 'ielts-part3', icon: 'forum', title: 'Speaking Part 3', text: "Muhokama savollari · mini-maqolalar · g'oyalar", stat: `${t.filter((x) => x.part === 3).length} mavzu` }
  ];
  return (
    <div className="space-y-6 animate-fade-in pb-16">
      <PageHeader icon="record_voice_over" title="IELTS Speaking" subtitle="Imtihonda so'nggi paytlarda tushayotgan savollar, ularga mos so'z va g'oyalar" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {cards.map((c) => (
          <button
            key={c.page}
            type="button"
            onClick={() => onNavigate(c.page)}
            className="text-left rounded-3xl p-6 border border-outline-variant bg-surface hover:border-amber-400 hover:shadow-lg transition-all cursor-pointer group flex flex-col gap-5 min-h-[200px] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <Icon name={c.icon} className="text-[30px]" />
            </div>
            <div className="flex-1">
              <h2 className="font-outfit font-black text-xl text-on-surface group-hover:text-amber-500">{c.title}</h2>
              <p className="text-xs text-outline mt-1">{c.text}</p>
            </div>
            <div className="flex items-center justify-between text-xs font-bold text-amber-600 dark:text-amber-400">
              <span>{c.stat}</span>
              {lockedPages.includes(c.page) ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15"><LockIcon /> VIP</span>
              ) : freeTrialPages.includes(c.page) ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15"><Icon name="timer" className="text-[16px]" /> 5 daqiqa bepul (umumiy)</span>
              ) : (
                <Icon name="arrow_forward" className="text-[18px] group-hover:translate-x-1 transition-transform" />
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

// ======================= PART 1 =======================
function Part1List({ topics, progress, onOpen }) {
  const fields = useCallback((t) => `${t.title} ${(t.questions || []).map((q) => q.text).join(' ')}`, []);
  const { filtered, bar } = useFilters(topics, fields);
  return (
    <div className="space-y-5 animate-fade-in pb-16">
      <PageHeader icon="chat" title="Speaking Part 1" subtitle="Mavzuni tanlang: savollar va foydali iboralar" />
      {bar}
      {filtered.length === 0 ? <EmptyState icon="search_off" title="Hech narsa topilmadi" /> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((t) => (
            <button key={t.id} type="button" onClick={() => onOpen(t.id)} className="text-left rounded-3xl p-5 border border-outline-variant bg-surface hover:border-amber-400 transition-all cursor-pointer flex flex-col gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold text-outline">#{t.number}</span>
                <PeriodBadge badge={t.badge} />
              </div>
              <h3 className="font-outfit font-black text-base text-on-surface">{t.emoji && <span className="mr-1.5" aria-hidden="true">{t.emoji}</span>}{t.title}</h3>
              <div className="flex items-center justify-between text-xs font-bold mt-auto">
                <span className="text-amber-600 dark:text-amber-400">{(t.questions || []).length} savol{t.vocab?.length ? ` · ${t.vocab.length} ibora` : ''}</span>
                {progress[t.id]?.viewed && <span className="text-emerald-500 flex items-center gap-1"><Icon name="check_circle" className="text-[16px]" />Ko'rilgan</span>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Part1Topic({ topic, progress, onBack, onViewed, onPractise }) {
  return (
    <div className="space-y-5 animate-fade-in pb-16">
      <PageHeader icon="chat" title={topic.title} subtitle={`Part 1 · #${topic.number} · ${topic.period}`} onBack={onBack} right={<PeriodBadge badge={topic.badge} />} />
      <section className="rounded-3xl border border-outline-variant bg-surface p-5 space-y-3">
        <h2 className="font-outfit font-black text-lg text-on-surface">Savollar</h2>
        <ol className="space-y-2">
          {(topic.questions || []).map((q) => (
            <li key={q.order} className="flex items-start gap-3 p-3 rounded-2xl bg-surface-container/50">
              <span className="text-[11px] font-black text-amber-500 mt-1.5 w-16 shrink-0">Question {q.order}</span>
              <p className="text-sm text-on-surface flex-1 pt-1">{q.text}</p>
              <TtsButton text={q.text} />
            </li>
          ))}
        </ol>
      </section>
      <section className="rounded-3xl border border-outline-variant bg-surface p-5 space-y-3">
        <div>
          <h2 className="font-outfit font-black text-lg text-on-surface">Mavzuga oid so'z va iboralar</h2>
          <p className="text-sm font-bold text-amber-600 dark:text-amber-400 mt-0.5">{topic.emoji && <span className="mr-1.5" aria-hidden="true">{topic.emoji}</span>}{topic.title}</p>
        </div>
        {(topic.vocab || []).length === 0 ? (
          <p className="text-xs text-outline">Bu mavzu uchun iboralar tez orada qo'shiladi.</p>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {topic.vocab.map((v) => (
              <li key={v.id || v.term} className="flex flex-col gap-2 p-4 rounded-2xl bg-surface-container/50 border border-outline-variant/50">
                <div className="flex items-start gap-2">
                  <p className="text-sm text-on-surface flex-1 min-w-0"><b>{v.term}</b> — {v.meaningUz}</p>
                  <TtsButton text={v.term} label="Iborani tinglash" />
                </div>
                <div className="flex items-start gap-2">
                  <p className="text-xs text-outline flex-1 min-w-0"><span className="font-bold text-on-surface/80">Example:</span> {v.example}</p>
                  <TtsButton text={v.example} label="Misolni tinglash" />
                </div>
                {v.id && <div className="mt-auto"><ReportButton type="phrase" id={v.id} /></div>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          disabled={progress?.viewed}
          onClick={onViewed}
          className="flex-1 px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-black text-sm cursor-pointer disabled:bg-emerald-600 disabled:text-white disabled:cursor-default"
        >
          {progress?.viewed ? "✓ Ko'rib chiqildi" : "Ko'rib chiqdim (+5 XP)"}
        </button>
        <button type="button" onClick={() => onPractise(topic.title, (topic.questions || []).map((q) => q.text))} className="flex-1 px-5 py-3 rounded-2xl border border-amber-500 text-amber-600 dark:text-amber-400 font-black text-sm cursor-pointer">
          Speaking practise'da mashq qilish
        </button>
      </div>
    </div>
  );
}

// ======================= PART 2 =======================
function CueCard({ topic }) {
  return (
    // certificate-paper: dark mode/dizayn rang almashtirishlaridan himoyalangan oq "qog'oz" karta (fon #FFFDF9, matn #18181B)
    <div className="certificate-paper bg-[#FFFDF9] text-[#18181B] rounded-2xl border-2 border-on-surface/15 p-5 sm:p-6 shadow-sm font-serif">
      <p className="text-[10px] font-sans font-black tracking-widest text-slate-500 mb-3">IELTS SPEAKING · PART 2 · CANDIDATE TASK CARD</p>
      <p className="text-base sm:text-lg font-bold leading-snug">{topic.cueCard?.prompt}</p>
      <p className="mt-3 text-sm">You should say:</p>
      <ul className="mt-1 space-y-1 text-sm list-disc pl-6">
        {(topic.cueCard?.bullets || []).map((b, i) => <li key={i}>{b}</li>)}
      </ul>
      <p className="mt-4 text-[11px] font-sans text-slate-500">You will have to talk about the topic for 1 to 2 minutes. You have one minute to think about what you are going to say.</p>
    </div>
  );
}

function Part2Categories({ data, onOpen }) {
  const cats = Object.values(data.categories || {}).sort((a, b) => (a.order || 0) - (b.order || 0));
  return (
    <div className="space-y-5 animate-fade-in pb-16">
      <PageHeader icon="style" title="Speaking Part 2" subtitle="Kategoriyani tanlang: cue card'lar va so'zlar" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {cats.map((c) => {
          const cards = (data.topics || []).filter((t) => t.part === 2 && t.category === c.id);
          const fresh = cards.filter((t) => t.badge === 'yangi').length;
          return (
            <button key={c.id} type="button" onClick={() => onOpen(c.id)} className="text-left rounded-3xl p-6 border border-outline-variant bg-surface hover:border-amber-400 hover:shadow-md transition-all cursor-pointer group flex flex-col gap-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
              <div className="flex items-start justify-between">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center"><Icon name={c.icon} className="text-[26px]" /></div>
                {fresh > 0 && <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">{fresh} yangi</span>}
              </div>
              <h2 className="font-outfit font-black text-lg text-on-surface group-hover:text-amber-500">{c.title}</h2>
              <div className="flex gap-2 text-xs font-bold">
                <Pill>{cards.length} cue card</Pill>
                <Pill>{(c.vocab || []).length} so'z</Pill>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CategoryPage({ data, catId, progress, onBack, onOpenCard, onSaveCat, onStatsUpdate, flash }) {
  const cat = data.categories[catId];
  const [tab, setTab] = useState(() => sessionStorage.getItem(`ielts_cat_tab_${catId}`) || 'cards');
  const [game, setGame] = useState(null);
  useEffect(() => { sessionStorage.setItem(`ielts_cat_tab_${catId}`, tab); }, [tab, catId]);
  const cards = (data.topics || []).filter((t) => t.part === 2 && t.category === catId);
  const fields = useCallback((t) => `${t.title} ${t.shortTitle} ${t.cueCard?.prompt}`, []);
  const { filtered, bar } = useFilters(cards, fields);
  const catProgress = progress[`cat-${catId}`] || {};

  if (!cat) return null;
  if (game) {
    return (
      <GameHost
        game={game}
        cat={cat}
        cards={cards}
        catProgress={catProgress}
        onSave={onSaveCat}
        onBack={() => setGame(null)}
        onStatsUpdate={onStatsUpdate}
        flash={flash}
      />
    );
  }
  return (
    <div className="space-y-5 animate-fade-in pb-16">
      <PageHeader icon={cat.icon} title={cat.title} subtitle={`Part 2 · ${cards.length} cue card · ${(cat.vocab || []).length} so'z`} onBack={onBack} />
      <Chips ariaLabel="Bo'limlar" value={tab} onChange={setTab} options={[{ value: 'cards', label: "Cue card'lar", count: cards.length }, { value: 'words', label: "So'zlar", count: (cat.vocab || []).length }]} />
      {tab === 'cards' ? (
        <>
          {bar}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {filtered.map((t) => (
              <button key={t.id} type="button" onClick={() => onOpenCard(t.id)} className="text-left rounded-3xl p-5 border border-outline-variant bg-surface hover:border-amber-400 transition-all cursor-pointer flex flex-col gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-bold text-outline">#{t.number}</span>
                  <PeriodBadge badge={t.badge} />
                </div>
                <h3 className="font-outfit font-black text-base text-on-surface">{t.shortTitle || t.title}</h3>
                {progress[t.id]?.viewed && <span className="text-xs text-emerald-500 font-bold">✓ Ko'rilgan</span>}
              </button>
            ))}
          </div>
        </>
      ) : (
        <WordsTab cat={cat} catProgress={catProgress} onGame={setGame} />
      )}
    </div>
  );
}

const vocabStateOf = (catProgress, id) => catProgress?.vocabState?.[id]?.state || 'new';

function WordsTab({ cat, catProgress, onGame }) {
  const vocab = cat.vocab || [];
  const [q, setQ] = useState('');
  const [cluster, setCluster] = useState('all');
  const [openId, setOpenId] = useState(null);
  if (!vocab.length) return <EmptyState title="So'zlar tez orada qo'shiladi" text="Bu kategoriya uchun so'zlar tayyorlanmoqda." />;
  const counts = { new: 0, learning: 0, mastered: 0 };
  vocab.forEach((v) => { counts[vocabStateOf(catProgress, v.id)] += 1; });
  const due = vocab.filter((v) => isDue(catProgress?.vocabState?.[v.id]?.nextReviewDate)).length;
  const games = [
    { id: 'flash', icon: 'style', title: 'Flashcards', text: 'Bilaman / Yana takrorlayman' },
    { id: 'mcq', icon: 'quiz', title: 'Multiple choice', text: "Ta'rif, bo'sh joy, ma'no · 10 savol" },
    { id: 'match', icon: 'join', title: 'Matching', text: '6 juftlik har raundda' },
    { id: 'gap', icon: 'edit_note', title: 'Fill in the gap', text: "Yozish yoki so'z banki" },
    { id: 'tfng', icon: 'fact_check', title: 'True / False / Not Given', text: `${(cat.tfng || []).length} ta matn`, disabled: !(cat.tfng || []).length },
    { id: 'useit', icon: 'mic', title: 'Use it', text: "5 so'z bilan 1-2 daqiqalik javob" }
  ];
  const clusters = cat.clusters || [...new Set(vocab.map((v) => v.cluster).filter(Boolean))];
  const list = vocab.filter((v) => (cluster === 'all' || v.cluster === cluster) && (!q || `${v.term} ${v.meaningUz} ${v.definitionEn}`.toLowerCase().includes(q.toLowerCase())));
  const stateCls = { new: 'bg-surface-container text-outline', learning: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', mastered: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' };
  const stateLabel = { new: 'Yangi', learning: "O'rganilmoqda", mastered: "O'zlashtirildi" };
  const pct = Math.round((counts.mastered / vocab.length) * 100);
  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-outline-variant bg-surface p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-outline">O'zlashtirildi</p>
            <p className="font-outfit font-black text-2xl text-on-surface">{counts.mastered}<span className="text-outline text-base">/{vocab.length}</span></p>
          </div>
          <div className="flex gap-2 text-[11px] font-bold">
            <span className={`px-2.5 py-1 rounded-full ${stateCls.new}`}>Yangi {counts.new}</span>
            <span className={`px-2.5 py-1 rounded-full ${stateCls.learning}`}>O'rganilmoqda {counts.learning}</span>
          </div>
          <button
            type="button"
            disabled={!due}
            onClick={() => onGame('review')}
            className="px-4 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer disabled:bg-surface-container disabled:text-outline disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            <Icon name="replay" className="text-[18px]" />Takrorlash{due ? ` (${due})` : ''}
          </button>
        </div>
        <div className="h-2 rounded-full bg-surface-container overflow-hidden" aria-hidden="true"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {games.map((g) => (
          <button key={g.id} type="button" disabled={g.disabled} onClick={() => onGame(g.id)} className="text-left rounded-2xl p-4 border border-outline-variant bg-surface hover:border-amber-400 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex flex-col gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
            <Icon name={g.icon} className="text-amber-500 text-[24px]" />
            <p className="font-black text-sm text-on-surface">{g.title}</p>
            <p className="text-[11px] text-outline">{g.text}</p>
            <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400 mt-auto">+{GAME_XP} XP{catProgress?.gameScores?.[g.id] !== undefined ? ` · eng yaxshi ${catProgress.gameScores[g.id]}%` : ''}</p>
          </button>
        ))}
      </div>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <Chips
          ariaLabel="Klaster bo'yicha filtr"
          value={cluster}
          onChange={setCluster}
          options={[{ value: 'all', label: 'Hammasi', count: vocab.length }, ...clusters.map((c) => ({ value: c, label: c, count: vocab.filter((v) => v.cluster === c).length }))]}
        />
        <SearchBox value={q} onChange={setQ} placeholder="So'z qidirish..." />
      </div>
      {list.length === 0 ? <EmptyState icon="search_off" title="Hech narsa topilmadi" /> : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {list.map((v) => {
            const st = vocabStateOf(catProgress, v.id);
            const open = openId === v.id;
            return (
              <li key={v.id} className={`rounded-2xl border bg-surface transition-colors ${open ? 'border-amber-400' : 'border-outline-variant'}`}>
                <div className="flex items-center gap-2 p-3 sm:p-4">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : v.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-lg"
                  >
                    <span className="font-black text-on-surface">{v.term}</span> <span className="text-[10px] font-bold text-outline">{v.pos}</span>
                    {v.cluster && <span className="block text-[10px] text-outline mt-0.5">{v.cluster}</span>}
                  </button>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${stateCls[st]}`}>{stateLabel[st]}</span>
                  <TtsButton text={v.term} />
                  <Icon name={open ? 'expand_less' : 'expand_more'} className="text-outline text-[20px] shrink-0" />
                </div>
                {open && (
                  <div className="px-4 pb-4 space-y-1.5 border-t border-outline-variant/60 pt-3">
                    <p className="text-sm font-bold text-on-surface">{v.meaningUz}</p>
                    <p className="text-xs text-outline italic">{v.definitionEn}</p>
                    <div className="flex items-start gap-2">
                      <p className="text-xs text-on-surface/80 flex-1">“{v.example}”</p>
                      <TtsButton text={v.example} label="Misolni tinglash" />
                    </div>
                    <ReportButton type="vocab" id={v.id} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ---------- games ----------
async function finishGame({ cat, gameId, percent, onSave, onStatsUpdate, flash }) {
  onSave({ gameScores: { [gameId]: percent } });
  if (percent < 50) {
    flash(`Natija: ${percent}%. XP uchun kamida 50% kerak.`);
    return;
  }
  let gained = 0;
  const r = await award({ type: 'ielts', eventKey: `ielts_game_${cat.id}_${gameId}_${today()}`, xp: GAME_XP, meta: { category: cat.id, game: gameId, percent } });
  if (r?.userStats) onStatsUpdate?.(r.userStats, r.alreadyAwarded ? null : r.awarded, `${cat.title} · ${gameId}`);
  if (r && !r.alreadyAwarded) gained += r.awarded?.xp || 0;
  if (percent === 100) {
    const b = await award({ type: 'ielts', eventKey: `ielts_game_${cat.id}_${gameId}_${today()}_bonus`, xp: GAME_BONUS_XP, meta: { bonus: true } });
    if (b?.userStats && !b.alreadyAwarded) { onStatsUpdate?.(b.userStats, b.awarded, '100% bonus'); gained += b.awarded?.xp || 0; }
  }
  flash(gained ? `Natija: ${percent}% · +${gained} XP` : `Natija: ${percent}% (bugungi XP olingan)`);
}

function GameHost({ game, cat, cards, catProgress, onSave, onBack, onStatsUpdate, flash }) {
  const titles = { flash: 'Flashcards', review: 'Takrorlash', mcq: 'Multiple choice', match: 'Matching', gap: 'Fill in the gap', tfng: 'True / False / Not Given', useit: 'Use it' };
  // review uses the flashcards XP slot, so it cannot be farmed separately
  const done = (percent) => finishGame({ cat, gameId: game === 'review' ? 'flash' : game, percent, onSave, onStatsUpdate, flash });
  const finish = (p) => { done(p); onBack(); };
  return (
    <div className="space-y-5 animate-fade-in pb-16">
      <PageHeader icon="sports_esports" title={titles[game]} subtitle={cat.title} onBack={onBack} />
      <section className="rounded-3xl border border-outline-variant bg-surface p-4 sm:p-5">
        {(game === 'flash' || game === 'review') && <Flashcards cat={cat} catProgress={catProgress} onlyDue={game === 'review'} onSave={onSave} onDone={finish} />}
        {game === 'mcq' && <McqGame cat={cat} onDone={finish} />}
        {game === 'match' && <MatchGame cat={cat} onDone={finish} />}
        {game === 'gap' && <GapGame cat={cat} onDone={finish} />}
        {game === 'tfng' && <TfngGame cat={cat} onDone={finish} />}
        {game === 'useit' && <UseItGame cat={cat} cards={cards} onDone={finish} />}
      </section>
    </div>
  );
}

function Flashcards({ cat, catProgress, onSave, onDone, onlyDue = false }) {
  const deck = useMemo(() => {
    const vs = catProgress?.vocabState || {};
    const all = cat.vocab || [];
    const due = all.filter((v) => isDue(vs[v.id]?.nextReviewDate));
    if (onlyDue) return due.slice(0, 20);
    const fresh = all.filter((v) => !vs[v.id]);
    const learning = all.filter((v) => vs[v.id]?.state === 'learning' && !isDue(vs[v.id]?.nextReviewDate));
    return [...due, ...shuffle(fresh), ...learning].slice(0, 12);
    // deck is fixed for the session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat]);
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const v = deck[i];
  if (!v) {
    return onlyDue
      ? <EmptyState icon="task_alt" title="Hozircha takrorlanadigan so'z yo'q" text="So'zlar 1, 3 va 7 kundan keyin shu yerda qaytadi." />
      : <EmptyState icon="task_alt" title="Hamma so'zlar o'zlashtirilgan!" text="Takrorlash vaqti kelganda bu yerda paydo bo'ladi." />;
  }
  const answer = (knows) => {
    const prev = catProgress?.vocabState?.[v.id] || { stage: 0 };
    const stage = knows ? Math.min(3, (prev.stage || 0) + 1) : 0;
    const state = knows && stage >= 3 ? 'mastered' : 'learning';
    const nextReviewDate = knows ? addDays(SR_DAYS[Math.min(stage, 3) - 1] || 7) : new Date(Date.now() + DAY / 24).toISOString();
    onSave({ vocabState: { [v.id]: { state, stage, nextReviewDate } } });
    const k = known + (knows ? 1 : 0);
    setKnown(k);
    setFlipped(false);
    if (i < deck.length - 1) setI(i + 1);
    else onDone(Math.round((k / deck.length) * 100));
  };
  return (
    <div className="space-y-4 max-w-xl mx-auto">
      <p className="text-xs font-bold text-outline text-center">{i + 1} / {deck.length}</p>
      <button
        type="button"
        onClick={() => setFlipped(!flipped)}
        aria-label="Kartani aylantirish"
        className="w-full min-h-[220px] rounded-3xl border-2 border-amber-500/50 bg-surface-container/40 p-6 flex flex-col items-center justify-center text-center gap-3 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      >
        {!flipped ? (
          <>
            <p className="font-outfit font-black text-2xl sm:text-3xl text-on-surface">{v.term}</p>
            <p className="text-xs text-outline">{v.pos} · bosib ma'nosini ko'ring</p>
          </>
        ) : (
          <>
            <p className="text-lg font-black text-on-surface">{v.meaningUz}</p>
            <p className="text-sm text-outline italic">{v.definitionEn}</p>
            <p className="text-sm text-on-surface">“{v.example}”</p>
          </>
        )}
      </button>
      <div className="flex justify-center items-center gap-3"><TtsButton text={v.term} size="lg" />{flipped && <ReportButton type="vocab" id={v.id} />}</div>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => answer(false)} className="py-3 rounded-2xl border border-outline-variant text-sm font-black text-on-surface cursor-pointer">Yana takrorlayman</button>
        <button type="button" onClick={() => answer(true)} className="py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black cursor-pointer">Bilaman</button>
      </div>
    </div>
  );
}

const optionsFor = (v, vocab) => {
  const ds = (v.distractors && v.distractors.length >= 3 ? v.distractors : shuffle(vocab.filter((x) => x.id !== v.id)).slice(0, 3).map((x) => x.term)).slice(0, 3);
  return shuffle([v.term, ...ds]);
};

// 10 questions, three kinds mixed: definition → word, gap (exampleGap), word → Uzbek meaning
function buildMcq(cat) {
  const vocab = cat.vocab || [];
  return shuffle(vocab).slice(0, 10).map((v, n) => {
    const kind = n % 3;
    const base = { id: `mcq-${v.id}`, vocabId: v.id, type: 'mcq', explanationUz: `${v.term} — ${v.meaningUz}` };
    if (kind === 1 && v.exampleGap) {
      return { ...base, prompt: `Bo'sh joyni to'ldiring: ${v.exampleGap}`, options: optionsFor(v, vocab), answer: v.term };
    }
    if (kind === 2) {
      const byTerm = (t) => vocab.find((x) => x.term === t);
      const wrong = (v.distractors || []).map((t) => byTerm(t)?.meaningUz).filter(Boolean);
      const fill = shuffle(vocab.filter((x) => x.id !== v.id && !wrong.includes(x.meaningUz))).map((x) => x.meaningUz);
      const opts = [...new Set([...wrong, ...fill])].slice(0, 3);
      return { ...base, prompt: `“${v.term}” qaysi ma'noni bildiradi?`, options: shuffle([v.meaningUz, ...opts]), answer: v.meaningUz };
    }
    return { ...base, prompt: `Which word or phrase means: “${v.definitionEn}”?`, options: optionsFor(v, vocab), answer: v.term };
  });
}

const gameReport = (ex) => (ex.vocabId ? { type: 'gameQuestion', id: ex.vocabId } : null);

function McqGame({ cat, onDone }) {
  const items = useMemo(() => buildMcq(cat), [cat]);
  return <ExerciseRunner title="Multiple choice" exercises={items} report={gameReport} onFinish={(r) => onDone(r.percent)} />;
}

const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

function MatchGame({ cat, onDone }) {
  const rounds = useMemo(() => {
    const all = shuffle(cat.vocab || []).slice(0, 12);
    const out = [];
    for (let k = 0; k < all.length; k += 6) out.push(all.slice(k, k + 6));
    return out.filter((r) => r.length >= 3);
  }, [cat]);
  const [round, setRound] = useState(0);
  const [left, setLeft] = useState(null);
  const [matched, setMatched] = useState([]);
  const [wrong, setWrong] = useState(0);
  const [wrongFlash, setWrongFlash] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (result) return undefined;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [result]);
  const pairs = rounds[round] || [];
  const useDef = round % 2 === 1;
  const rightSide = useMemo(() => shuffle(pairs), [pairs]);
  const totalPairs = rounds.reduce((a, r) => a + r.length, 0);

  const pickRight = (v) => {
    if (!left) return;
    if (left.id === v.id) {
      const m = [...matched, v.id];
      setMatched(m);
      setLeft(null);
      if (m.length === pairs.length) {
        setTimeout(() => {
          if (round < rounds.length - 1) { setRound(round + 1); setMatched([]); }
          else setResult(Math.max(0, Math.round(((totalPairs - wrong) / totalPairs) * 100)));
        }, 500);
      }
    } else {
      setWrong(wrong + 1);
      setWrongFlash(v.id);
      setTimeout(() => setWrongFlash(null), 500);
    }
  };
  if (result !== null) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl bg-surface-container/50 p-4 text-center">
          <p className="font-outfit font-black text-3xl text-on-surface">{result}%</p>
          <p className="text-xs text-outline">Vaqt: {fmtTime(seconds)} · xatolar: {wrong}</p>
        </div>
        <ul className="space-y-2">
          {rounds.flat().map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs p-2.5 rounded-xl border border-outline-variant">
              <b className="text-on-surface">{v.term}</b><span className="text-outline flex-1 min-w-0">{v.meaningUz}</span>
              <ReportButton type="gameQuestion" id={v.id} />
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => onDone(result)} className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-black text-sm cursor-pointer">Yakunlash</button>
      </div>
    );
  }
  const btn = 'w-full text-left px-3 py-2.5 rounded-xl border text-sm font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-outline">
        <span>Raund {round + 1} / {rounds.length} · xatolar: {wrong} · {useDef ? "so'z ↔ ta'rif" : "so'z ↔ o'zbekcha ma'no"}</span>
        <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400"><Icon name="timer" className="text-[16px]" />{fmtTime(seconds)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <div className="space-y-2">
          {pairs.map((v) => (
            <button key={v.id} type="button" disabled={matched.includes(v.id)} onClick={() => setLeft(v)} className={`${btn} ${matched.includes(v.id) ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 opacity-60' : left?.id === v.id ? 'border-amber-500 bg-amber-500/15 text-on-surface' : 'border-outline-variant bg-surface text-on-surface hover:border-amber-400'}`}>
              {v.term}
            </button>
          ))}
        </div>
        <div className="space-y-2">
          {rightSide.map((v) => (
            <button key={v.id} type="button" disabled={matched.includes(v.id)} onClick={() => pickRight(v)} className={`${btn} text-xs ${matched.includes(v.id) ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 opacity-60' : wrongFlash === v.id ? 'border-rose-500 bg-rose-500/10 text-on-surface animate-shake' : 'border-outline-variant bg-surface text-on-surface hover:border-amber-400'}`}>
              {useDef ? v.definitionEn : v.meaningUz}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// Fill in the gap: type the answer (first letter given, one small typo allowed) or pick from a word bank
function GapGame({ cat, onDone }) {
  const [mode, setMode] = useState(null);
  const items = useMemo(() => shuffle((cat.vocab || []).filter((v) => v.exampleGap)).slice(0, 10), [cat]);
  const bank = useMemo(() => shuffle(items.map((v) => v.gapAnswer || v.term)), [items]);
  const [i, setI] = useState(0);
  const [value, setValue] = useState('');
  const [checked, setChecked] = useState(null);
  const [score, setScore] = useState(0);
  const [used, setUsed] = useState([]);
  if (!mode) {
    return (
      <div className="space-y-4 max-w-xl mx-auto text-center">
        <p className="text-sm font-bold text-on-surface">Rejimni tanlang</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button type="button" onClick={() => setMode('type')} className="rounded-2xl border border-outline-variant p-4 text-left hover:border-amber-400 cursor-pointer">
            <Icon name="keyboard" className="text-amber-500 text-[24px]" />
            <p className="font-black text-sm text-on-surface mt-1">Yozish</p>
            <p className="text-[11px] text-outline">Birinchi harf beriladi, kichik imlo xatosiga ruxsat bor</p>
          </button>
          <button type="button" onClick={() => setMode('bank')} className="rounded-2xl border border-outline-variant p-4 text-left hover:border-amber-400 cursor-pointer">
            <Icon name="view_module" className="text-amber-500 text-[24px]" />
            <p className="font-black text-sm text-on-surface mt-1">So'z banki</p>
            <p className="text-[11px] text-outline">Javobni berilgan so'zlar ichidan tanlaysiz</p>
          </button>
        </div>
      </div>
    );
  }
  const v = items[i];
  if (!v) return <EmptyState title="Mashq uchun so'z topilmadi" />;
  const answer = v.gapAnswer || v.term;
  const check = (given) => {
    if (checked) return;
    const exact = normalize(given) === normalize(answer) || normalize(given) === normalize(v.term);
    const typo = !exact && mode === 'type' && withinOneEdit(given, answer);
    const ok = exact || typo;
    setChecked({ ok, typo, given });
    if (ok) setScore((x) => x + 1);
    if (mode === 'bank') setUsed((u) => [...u, given]);
  };
  const next = () => {
    if (i < items.length - 1) { setI(i + 1); setValue(''); setChecked(null); }
    else onDone(Math.round((score / items.length) * 100));
  };
  const [before, after] = v.exampleGap.split('____');
  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div className="flex justify-between text-[11px] font-bold text-outline"><span>{mode === 'type' ? 'Yozish' : "So'z banki"}</span><span>{i + 1} / {items.length}</span></div>
      <p className="text-base text-on-surface leading-relaxed rounded-2xl bg-surface-container/50 p-4">
        {before}
        <span className={`inline-block min-w-[90px] border-b-2 px-1 font-black ${checked ? (checked.ok ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400' : 'border-rose-500 text-rose-500') : 'border-amber-500 text-amber-600 dark:text-amber-400'}`}>
          {checked ? (checked.ok ? answer : checked.given || '—') : (mode === 'type' ? `${answer[0]}…` : '\u00a0')}
        </span>
        {after}
      </p>
      {!checked && mode === 'type' && (
        <form onSubmit={(e) => { e.preventDefault(); if (value.trim()) check(value.trim()); }} className="flex gap-2">
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={`${answer[0]}...`}
            aria-label="Javob"
            autoComplete="off"
            className="flex-1 px-3 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-amber-400"
          />
          <button type="submit" className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer">Tekshirish</button>
        </form>
      )}
      {!checked && mode === 'bank' && (
        <div className="flex flex-wrap gap-2">
          {bank.map((w) => (
            <button key={w} type="button" disabled={used.includes(w)} onClick={() => check(w)} className="px-3 py-1.5 rounded-full text-xs font-bold border border-outline-variant text-on-surface hover:border-amber-400 cursor-pointer disabled:opacity-30">{w}</button>
          ))}
        </div>
      )}
      {checked && (
        <div role="alert" className={`rounded-2xl p-3 border text-xs space-y-1 ${checked.ok ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-rose-500/40 bg-rose-500/10'}`}>
          <p className="font-black text-on-surface">{checked.ok ? (checked.typo ? "To'g'ri (kichik imlo xatosi bor)" : "To'g'ri!") : "Noto'g'ri"}</p>
          {(!checked.ok || checked.typo) && <p className="text-on-surface"><span className="font-bold">To'g'ri yozilishi:</span> {answer}</p>}
          <p className="text-outline">{v.term} — {v.meaningUz}</p>
          <ReportButton type="gameQuestion" id={v.id} />
        </div>
      )}
      {checked && <div className="flex justify-end"><button type="button" onClick={next} className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer">{i < items.length - 1 ? 'Keyingi' : "Natijani ko'rish"}</button></div>}
    </div>
  );
}

function TfngGame({ cat, onDone }) {
  const [pi, setPi] = useState(0);
  const passages = cat.tfng || [];
  const p = passages[pi];
  const items = useMemo(() => (p?.statements || []).map((s, n) => ({ id: `${p.id}-${n}`, reportId: `${p.id}#${n}`, type: 'tfng', prompt: s.text, answer: s.answer, explanationUz: s.explanationUz })), [p]);
  if (!p) return null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {passages.map((x, n) => (
          <button key={x.id} type="button" onClick={() => setPi(n)} className={`px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${n === pi ? 'bg-amber-500 text-black border-amber-500' : 'border-outline-variant text-outline'}`}>{x.title || `Matn ${n + 1}`}</button>
        ))}
      </div>
      <div className="rounded-2xl bg-surface-container/50 p-4 text-sm text-on-surface leading-relaxed flex gap-3">
        <TtsButton text={p.passage} />
        <p>{p.passage}</p>
      </div>
      <ExerciseRunner key={p.id} title={p.title} exercises={items} report={(ex) => ({ type: 'tfng', id: ex.reportId })} onFinish={(r) => onDone(r.percent)} />
    </div>
  );
}

const escapeTerm = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/one's|someone's/gi, "\\w+'?s?").replace(/someone/gi, '\\w+').replace(/\s+/g, '\\s+');

function UseItGame({ cat, cards, onDone }) {
  const [chosen, setChosen] = useState([]);
  const [cardId, setCardId] = useState(() => sortTopics(cards)[0]?.id);
  const [started, setStarted] = useState(false);
  const card = cards.find((c) => c.id === cardId);
  const vocab = cat.vocab || [];
  const pattern = chosen.length ? `(${chosen.map((id) => escapeTerm(vocab.find((v) => v.id === id)?.term || '')).join('|')})` : '';
  if (!started) {
    return (
      <div className="space-y-4">
        <p className="text-sm font-bold text-on-surface">1) 5 ta so'z tanlang ({chosen.length}/5)</p>
        <div className="flex flex-wrap gap-2">
          {vocab.map((v) => {
            const on = chosen.includes(v.id);
            return (
              <button key={v.id} type="button" onClick={() => setChosen(on ? chosen.filter((x) => x !== v.id) : chosen.length < 5 ? [...chosen, v.id] : chosen)} className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${on ? 'bg-amber-500 text-black border-amber-500' : 'border-outline-variant text-on-surface hover:border-amber-400'}`}>
                {v.term}
              </button>
            );
          })}
        </div>
        <label className="block space-y-1">
          <span className="text-sm font-bold text-on-surface">2) Cue card tanlang</span>
          <select value={cardId} onChange={(e) => setCardId(e.target.value)} className="w-full px-3 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm text-on-surface">
            {sortTopics(cards).map((c) => <option key={c.id} value={c.id}>#{c.number} {c.shortTitle}</option>)}
          </select>
        </label>
        <button type="button" disabled={chosen.length !== 5 || !card} onClick={() => setStarted(true)} className="px-5 py-3 rounded-2xl bg-amber-500 text-black font-black text-sm cursor-pointer disabled:opacity-40">Boshlash</button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {card && <CueCard topic={card} />}
      <div className="flex flex-wrap gap-1.5">{chosen.map((id) => <Pill key={id}>{vocab.find((v) => v.id === id)?.term}</Pill>)}</div>
      <p className="text-xs text-outline">1-2 daqiqa gapiring va tanlangan 5 ta so'zdan foydalaning.</p>
      <SpeakRecorder
        prompt={card?.cueCard?.prompt}
        target={`these expressions: ${chosen.map((id) => vocab.find((v) => v.id === id)?.term).join(', ')}`}
        checkPattern={pattern}
        minSeconds={60}
        onResult={(r) => {
          let usedCount = 0;
          chosen.forEach((id) => {
            const t = vocab.find((v) => v.id === id)?.term || '';
            try { if (new RegExp(escapeTerm(t), 'i').test(r.transcript || '')) usedCount += 1; } catch (e) { /* noop */ }
          });
          const percent = r.engine === 'ai' ? Math.max(r.score, usedCount * 20) : usedCount * 20;
          setTimeout(() => onDone(Math.min(100, percent)), 2500);
        }}
      />
    </div>
  );
}

function Part2Card({ topic, onBack, onPart3, onPractise, onViewed }) {
  useEffect(() => { onViewed(topic.id); }, [topic.id, onViewed]);
  return (
    <div className="space-y-5 animate-fade-in pb-16">
      <PageHeader icon="style" title={topic.shortTitle || topic.title} subtitle={`Part 2 · #${topic.number} · ${topic.period}`} onBack={onBack} right={<PeriodBadge badge={topic.badge} />} />
      <CueCard topic={topic} />
      <div className="flex justify-start"><TtsButton text={`${topic.cueCard?.prompt} You should say: ${(topic.cueCard?.bullets || []).join('. ')}`} size="lg" label="Cue card'ni tinglash" /></div>
      <div className="flex flex-col sm:flex-row gap-2">
        <button type="button" onClick={onPart3} className="flex-1 px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-black text-sm cursor-pointer">Part 3 savollarini ko'rish</button>
        <button type="button" onClick={() => onPractise(topic.shortTitle || topic.title, [`${topic.cueCard?.prompt} You should say: ${(topic.cueCard?.bullets || []).join('; ')}.`])} className="flex-1 px-5 py-3 rounded-2xl border border-amber-500 text-amber-600 dark:text-amber-400 font-black text-sm cursor-pointer">
          Speaking practise'da mashq qilish
        </button>
      </div>
    </div>
  );
}

// ======================= PART 3 =======================
function Part3List({ topics, all, progress, onOpen }) {
  const fields = useCallback((t) => `${t.title} ${(t.questions || []).map((q) => q.text).join(' ')}`, []);
  const { filtered, bar } = useFilters(topics, fields);
  return (
    <div className="space-y-5 animate-fade-in pb-16">
      <PageHeader icon="forum" title="Speaking Part 3" subtitle="Muhokama savollari va g'oyalar banki" />
      {bar}
      {filtered.length === 0 ? <EmptyState icon="search_off" title="Hech narsa topilmadi" /> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((t) => {
            const p2 = all.find((x) => x.id === t.linkedTopicId);
            return (
              <button key={t.id} type="button" onClick={() => onOpen(t.id)} className="text-left rounded-3xl p-5 border border-outline-variant bg-surface hover:border-amber-400 transition-all cursor-pointer flex flex-col gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-bold text-outline">#{t.number}</span>
                  <PeriodBadge badge={t.badge} />
                </div>
                <h3 className="font-outfit font-black text-base text-on-surface">{t.title}</h3>
                {p2 && <p className="text-[11px] text-outline line-clamp-2">Bog'liq Part 2: {p2.cueCard?.prompt}</p>}
                <div className="flex items-center justify-between text-xs font-bold mt-auto pt-1">
                  <span className="text-amber-600 dark:text-amber-400">{(t.questions || []).length} savol{t.article ? ' · maqola' : ''}</span>
                  {progress[t.id]?.viewed && <span className="text-emerald-500">✓</span>}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Paragraph({ text, highlights }) {
  const [open, setOpen] = useState(null);
  const parts = useMemo(() => {
    const hs = (highlights || []).filter((h) => h.phrase && text.includes(h.phrase));
    if (!hs.length) return [{ t: text }];
    const esc = [...hs].sort((a, b) => b.phrase.length - a.phrase.length).map((h) => h.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return text.split(new RegExp(`(${esc.join('|')})`, 'g')).filter((x) => x !== '').map((x) => ({ t: x, h: hs.find((h) => h.phrase === x) }));
  }, [text, highlights]);
  return (
    <p className="text-sm sm:text-base text-on-surface leading-relaxed">
      {parts.map((p, i) =>
        p.h ? (
          <span key={i} className="relative inline" onMouseEnter={() => setOpen(i)} onMouseLeave={() => setOpen(null)}>
            <button
              type="button"
              aria-expanded={open === i}
              aria-describedby={open === i ? `hl-${i}` : undefined}
              onClick={() => setOpen(open === i ? null : i)}
              onBlur={() => setOpen(null)}
              className="font-bold text-amber-700 dark:text-amber-300 bg-amber-400/20 rounded px-0.5 underline decoration-dotted underline-offset-4 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              {p.t}
            </button>
            {open === i && (
              <span id={`hl-${i}`} role="tooltip" className="absolute left-0 top-full mt-1 z-20 w-max max-w-[240px] px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-xl">
                {p.h.uz}
              </span>
            )}
          </span>
        ) : (
          <React.Fragment key={i}>{p.t}</React.Fragment>
        )
      )}
    </p>
  );
}

function ArticleBody({ article }) {
  const paras = String(article.bodyEn || '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  return <div className="space-y-3">{paras.map((t, i) => <Paragraph key={i} text={t} highlights={article.highlights} />)}</div>;
}

function Part3Topic({ topic, all, onBack, onOpenPart2, onViewed, onPractise }) {
  useEffect(() => { onViewed(topic.id); }, [topic.id, onViewed]);
  const p2 = all.find((x) => x.id === topic.linkedTopicId);
  return (
    <div className="space-y-5 animate-fade-in pb-16">
      <PageHeader icon="forum" title={topic.title} subtitle={`Part 3 · #${topic.number} · ${topic.period}`} onBack={onBack} right={<PeriodBadge badge={topic.badge} />} />
      <section className="rounded-3xl border border-outline-variant bg-surface p-5 space-y-3">
        <h2 className="font-outfit font-black text-lg text-on-surface">Savollar</h2>
        <ol className="space-y-2">
          {(topic.questions || []).map((q) => (
            <li key={q.order} className="flex items-start gap-3 p-3 rounded-2xl bg-surface-container/50">
              <span className="text-[11px] font-black text-amber-500 mt-1.5 shrink-0">{q.order}.</span>
              <p className="text-sm text-on-surface flex-1 pt-1">{q.text}</p>
              <TtsButton text={q.text} />
            </li>
          ))}
        </ol>
      </section>
      {topic.article ? (
        <>
          <section className="rounded-3xl border border-outline-variant bg-surface p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-outfit font-black text-lg text-on-surface">Mini-maqola: g'oyalar banki</h2>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-outline flex items-center gap-1"><Icon name="schedule" className="text-[15px]" />{topic.article.readingTimeMin || Math.max(1, Math.round(String(topic.article.bodyEn).split(/\s+/).length / 180))} daqiqa</span>
                <TtsButton text={String(topic.article.bodyEn).replace(/\n+/g, ' ')} label="Maqolani tinglash" />
              </div>
            </div>
            <ArticleBody article={topic.article} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-outline">Ajratilgan iboralarni bosing — o'zbekcha tarjimasi chiqadi.</p>
              <ReportButton type="article" id={topic.id} />
            </div>
          </section>
          {topic.article.keyIdeas?.length > 0 && (
            <section className="rounded-3xl border border-outline-variant bg-surface p-5 space-y-2">
              <h2 className="font-outfit font-black text-lg text-on-surface">Asosiy g'oyalar</h2>
              <ul className="space-y-2">
                {topic.article.keyIdeas.map((k, i) => {
                  const text = typeof k === 'string' ? k : k.text;
                  const qs = typeof k === 'string' ? [] : (k.forQuestions || []);
                  return (
                    <li key={i} className="text-sm text-on-surface flex gap-2 items-start">
                      <span className="text-amber-500 mt-0.5">•</span>
                      <div className="flex-1 min-w-0">
                        <span>{text}</span>
                        {qs.length > 0 && <span className="ml-1.5 text-[11px] font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap">(Savol {qs.join(', ')} uchun)</span>}
                        <div><ReportButton type="keyIdea" id={`${topic.id}#${i}`} /></div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3">
            Bu maqola yodlash uchun emas, g'oya olish uchun. Javobni o'z so'zlaringiz bilan quring.
          </p>
        </>
      ) : (
        <p className="text-xs text-outline">Bu mavzu uchun mini-maqola tez orada qo'shiladi.</p>
      )}
      <div className="flex flex-col sm:flex-row gap-2">
        {p2 && (
          <button type="button" onClick={() => onOpenPart2(p2)} className="flex-1 px-5 py-3 rounded-2xl border border-outline-variant text-on-surface font-black text-sm cursor-pointer hover:border-amber-400 text-left">
            <span className="block text-[10px] text-outline font-bold">Bog'liq Part 2 cue card</span>
            {p2.cueCard?.prompt}
          </button>
        )}
        <button type="button" onClick={() => onPractise(topic.title, (topic.questions || []).map((q) => q.text))} className="flex-1 px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-black text-sm cursor-pointer">
          Speaking practise'da mashq qilish
        </button>
      </div>
    </div>
  );
}

// ======================= ROOT =======================
// FREE tarif: Part 2/3 uchun bir martalik sinov taymeri
function TrialBanner({ leftMs }) {
  const total = Math.max(0, Math.ceil((leftMs || 0) / 1000));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  const urgent = total <= 60;
  return (
    <div
      role="timer"
      aria-live="off"
      className={`sticky top-2 z-30 mb-4 rounded-2xl border px-4 py-3 flex items-center gap-3 shadow-sm backdrop-blur ${
        urgent ? 'border-rose-500/50 bg-rose-500/10' : 'border-amber-500/40 bg-amber-500/10'
      }`}
    >
      <Icon name="timer" className={`text-[24px] ${urgent ? 'text-rose-500' : 'text-amber-500'}`} />
      <div className="flex-1 min-w-0">
        <p className="font-black text-sm text-on-surface">Bepul sinov vaqti</p>
        <p className="text-[11px] text-outline">Part 2 va Part 3 uchun umumiy, bir martalik 5 daqiqa. Vaqt tugagach ikkalasi ham qulflanadi va VIP tarif kerak bo'ladi.</p>
      </div>
      <span className={`font-mono font-black text-xl tabular-nums ${urgent ? 'text-rose-500' : 'text-amber-600 dark:text-amber-400'}`}>{mm}:{ss}</span>
    </div>
  );
}

export default function IeltsSpeaking({ page, onNavigate, onStatsUpdate, onPractise, lockedPages = [], trial = null, freeTrialPages = [] }) {
  const [data, setData] = useState(() => getCachedContent('ielts'));
  const [loading, setLoading] = useState(!getCachedContent('ielts'));
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(() => getLocalProgress().ielts || {});
  const [sel, setSel] = useState({ p1: null, cat: null, p2: null, p3: null });
  const [toast, setToast] = useState('');
  const keepSel = useRef(false);

  useEffect(() => {
    let alive = true;
    fetchContent('ielts')
      .then((d) => alive && (setData(d), setError('')))
      .catch(() => alive && !getCachedContent('ielts') && setError("Kontentni yuklab bo'lmadi. Internetni tekshiring."))
      .finally(() => alive && setLoading(false));
    fetchProgress().then((p) => alive && setProgress(p.ielts || {}));
    flushPendingAwards(onStatsUpdate);
    syncReportedKeys();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Navigating via the sidebar resets to the list; cross-links set keepSel first.
  useEffect(() => {
    if (keepSel.current) { keepSel.current = false; return; }
    setSel({ p1: null, cat: null, p2: null, p3: null });
    if (typeof window !== 'undefined') window.scrollTo?.(0, 0);
  }, [page]);

  const flash = useCallback((t) => { setToast(t); setTimeout(() => setToast(''), 3200); }, []);
  const save = useCallback((id, patch) => {
    const all = saveProgress('ielts', id, patch);
    setProgress({ ...(all.ielts || {}) });
  }, []);
  const markViewed = useCallback((id) => {
    if (!getLocalProgress().ielts?.[id]?.viewed) save(id, { viewed: true });
  }, [save]);

  const go = (nextPage, nextSel) => {
    if (nextPage !== page && lockedPages.includes(nextPage)) { onNavigate(nextPage); return; }
    keepSel.current = nextPage !== page;
    setSel((s) => ({ ...s, ...nextSel }));
    if (nextPage !== page) onNavigate(nextPage);
  };

  if (loading && !data) {
    return <div className="grid grid-cols-1 md:grid-cols-3 gap-5">{[0, 1, 2].map((i) => <div key={i} className="h-52 rounded-3xl bg-surface-container animate-pulse" />)}</div>;
  }
  if (error && !data) return <EmptyState icon="wifi_off" title={error} />;
  const topics = data?.topics || [];
  const byPart = (p) => topics.filter((t) => t.part === p);
  const find = (id) => topics.find((t) => t.id === id);

  let body = null;
  if (page === 'ielts-part1') {
    const t = find(sel.p1);
    body = t ? (
      <Part1Topic
        topic={t}
        progress={progress[t.id]}
        onBack={() => setSel((s) => ({ ...s, p1: null }))}
        onPractise={onPractise}
        onViewed={async () => {
          save(t.id, { viewed: true });
          const r = await award({ type: 'ielts', eventKey: `ielts_p1_viewed_${t.id}`, xp: 5, meta: { topicId: t.id } });
          if (r?.userStats) onStatsUpdate?.(r.userStats, r.alreadyAwarded ? null : r.awarded, t.title);
          if (r && !r.alreadyAwarded) flash('+5 XP');
        }}
      />
    ) : <Part1List topics={byPart(1)} progress={progress} onOpen={(id) => setSel((s) => ({ ...s, p1: id }))} />;
  } else if (page === 'ielts-part2') {
    const card = find(sel.p2);
    if (card) {
      body = (
        <Part2Card
          topic={card}
          onBack={() => setSel((s) => ({ ...s, p2: null, cat: s.cat || card.category }))}
          onViewed={markViewed}
          onPractise={onPractise}
          onPart3={() => go('ielts-part3', { p3: card.linkedTopicId })}
        />
      );
    } else if (sel.cat && data.categories?.[sel.cat]) {
      body = (
        <CategoryPage
          data={data}
          catId={sel.cat}
          progress={progress}
          onBack={() => setSel((s) => ({ ...s, cat: null }))}
          onOpenCard={(id) => setSel((s) => ({ ...s, p2: id }))}
          onSaveCat={(patch) => save(`cat-${sel.cat}`, patch)}
          onStatsUpdate={onStatsUpdate}
          flash={flash}
        />
      );
    } else {
      body = <Part2Categories data={data} onOpen={(id) => setSel((s) => ({ ...s, cat: id }))} />;
    }
  } else if (page === 'ielts-part3') {
    const t = find(sel.p3);
    body = t ? (
      <Part3Topic
        topic={t}
        all={topics}
        onBack={() => setSel((s) => ({ ...s, p3: null }))}
        onViewed={markViewed}
        onPractise={onPractise}
        onOpenPart2={(p2) => go('ielts-part2', { cat: p2.category, p2: p2.id })}
      />
    ) : <Part3List topics={byPart(3)} all={topics} progress={progress} onOpen={(id) => setSel((s) => ({ ...s, p3: id }))} />;
  } else {
    body = <Landing data={data} onNavigate={onNavigate} lockedPages={lockedPages} freeTrialPages={freeTrialPages} />;
  }
  return (
    <div className="font-sans">
      <Toast text={toast} />
      {trial && page !== 'ielts-speaking' && <TrialBanner leftMs={trial.leftMs} />}
      {body}
    </div>
  );
}
