import React, { useState } from 'react';
import { Icon, SpeakRecorder, TtsButton } from './ui';

// Panel shown on top of Speaking practise when a student comes from IELTS Speaking
// ("Speaking practise'da mashq qilish"): the topic's questions + record & feedback.
export default function FocusPractice({ topic, onClose }) {
  const [i, setI] = useState(0);
  const questions = topic?.questions || [];
  if (!questions.length) return null;
  const q = questions[i];
  return (
    <section className="rounded-3xl border border-amber-500/40 bg-amber-500/5 p-5 space-y-4" aria-label="Mavzu bo'yicha mashq">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wide text-amber-600 dark:text-amber-400">IELTS Speaking mavzusi</p>
          <h2 className="font-outfit font-black text-lg text-on-surface">{topic.title}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Yopish" className="p-1.5 rounded-lg text-outline hover:text-on-surface cursor-pointer">
          <Icon name="close" className="text-[20px]" />
        </button>
      </div>
      {questions.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {questions.map((_, n) => (
            <button key={n} type="button" onClick={() => setI(n)} className={`w-8 h-8 rounded-xl text-xs font-black border cursor-pointer ${n === i ? 'bg-amber-500 text-black border-amber-500' : 'border-outline-variant text-outline'}`}>
              {n + 1}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-start gap-3">
        <TtsButton text={q} />
        <p className="text-base font-bold text-on-surface leading-relaxed">{q}</p>
      </div>
      <SpeakRecorder key={i} prompt={q} target="a fluent, well-developed answer to the question (IELTS Speaking)" />
      {i < questions.length - 1 && (
        <button type="button" onClick={() => setI(i + 1)} className="text-xs font-bold text-amber-600 dark:text-amber-400 cursor-pointer">Keyingi savol →</button>
      )}
    </section>
  );
}
