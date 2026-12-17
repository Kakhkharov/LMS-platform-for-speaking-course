// My Progress: Grammar + IELTS Speaking summary (words mastered, best game scores, topics viewed)
import React, { useEffect, useState } from 'react';
import { fetchContent, fetchProgress, getCachedContent, getLocalProgress } from './api';

const GAME_LABELS = { flash: 'Flashcards', mcq: 'Multiple choice', match: 'Matching', gap: 'Fill in the gap', tfng: 'T/F/NG', useit: 'Use it' };

export default function LearningSummary() {
  const [ielts, setIelts] = useState(() => getCachedContent('ielts'));
  const [grammar, setGrammar] = useState(() => getCachedContent('grammar'));
  const [progress, setProgress] = useState(() => getLocalProgress());

  useEffect(() => {
    let alive = true;
    fetchContent('ielts').then((d) => alive && setIelts(d)).catch(() => {});
    fetchContent('grammar').then((d) => alive && setGrammar(d)).catch(() => {});
    fetchProgress().then((p) => alive && setProgress(p)).catch(() => {});
    return () => { alive = false; };
  }, []);

  if (!ielts && !grammar) return null;
  const ip = progress?.ielts || {};
  const gp = progress?.grammar || {};
  const cats = Object.values(ielts?.categories || {}).sort((a, b) => (a.order || 0) - (b.order || 0));
  const topics = ielts?.topics || [];
  const viewed = (part) => topics.filter((t) => t.part === part && ip[t.id]?.viewed).length;
  const total = (part) => topics.filter((t) => t.part === part).length;
  const gTopics = grammar?.topics || [];
  const gMastered = gTopics.filter((t) => gp[t.id]?.mastered).length;

  return (
    <section className="rounded-3xl border border-outline-variant bg-surface p-4 sm:p-5 space-y-4" aria-label="Grammar va IELTS Speaking natijalari">
      <h2 className="font-outfit font-black text-lg text-on-surface flex items-center gap-2">
        <span className="material-symbols-outlined text-amber-500">school</span>Grammar va IELTS Speaking
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { label: "Grammar o'zlashtirildi", value: `${gMastered}/${gTopics.length}` },
          { label: 'Part 1 ko\'rilgan', value: `${viewed(1)}/${total(1)}` },
          { label: 'Part 2 ko\'rilgan', value: `${viewed(2)}/${total(2)}` },
          { label: 'Part 3 ko\'rilgan', value: `${viewed(3)}/${total(3)}` }
        ].map((x) => (
          <div key={x.label} className="rounded-2xl bg-surface-container/50 p-3">
            <p className="text-[10px] font-bold text-outline">{x.label}</p>
            <p className="font-black text-lg text-on-surface">{x.value}</p>
          </div>
        ))}
      </div>
      {cats.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-outline">
                <th className="py-2 pr-3 font-bold">Part 2 kategoriya</th>
                <th className="py-2 pr-3 font-bold">So'zlar</th>
                {Object.entries(GAME_LABELS).map(([k, l]) => <th key={k} className="py-2 pr-3 font-bold whitespace-nowrap">{l}</th>)}
              </tr>
            </thead>
            <tbody>
              {cats.map((c) => {
                const cp = ip[`cat-${c.id}`] || {};
                const vs = cp.vocabState || {};
                const mastered = (c.vocab || []).filter((v) => vs[v.id]?.state === 'mastered').length;
                return (
                  <tr key={c.id} className="border-t border-outline-variant/60 text-on-surface">
                    <td className="py-2 pr-3 font-bold whitespace-nowrap">{c.title}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{mastered}/{(c.vocab || []).length}</td>
                    {Object.keys(GAME_LABELS).map((k) => (
                      <td key={k} className="py-2 pr-3">{cp.gameScores?.[k] !== undefined ? `${cp.gameScores[k]}%` : <span className="text-outline">—</span>}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
