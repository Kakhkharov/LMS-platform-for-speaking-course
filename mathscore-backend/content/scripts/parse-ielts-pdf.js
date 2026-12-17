#!/usr/bin/env node
/*
 * IELTS Speaking PDF -> JSON import (Assistant app.pdf)
 *
 * 1) PDF dan matn oling (poppler-utils):
 *      pdftotext -layout "Assistant app.pdf" assistant.txt
 * 2) Parserni ishga tushiring:
 *      node content/scripts/parse-ielts-pdf.js assistant.txt content/ielts.questions.json
 *
 * Natija: Part 1 (1-36), Part 2 va Part 3 (1-67) mavzulari. Part 2 va Part 3 bir xil
 * raqam bo'yicha juftlanadi (PART-2 TOPIC-38 <-> PART-3 TOPIC-38).
 * PDF dan olingan savollar va cue card'lar o'qituvchining o'z kontenti, shuning uchun
 * reviewed=true bo'ladi. Shubhali joylar "needsReview" bilan belgilanadi (o'chirilmaydi).
 */
const fs = require('fs');
const path = require('path');

const PERIOD_TO_BADGE = (period) => {
  const p = String(period || '').toLowerCase();
  if (p.includes('always')) return 'doimiy';
  if (p.includes('september 2026') || p.includes('2027')) return 'yangi';
  if (p.includes('may') && p.includes('2026')) return 'eski';
  return 'doimiy';
};

// Part 2 kategoriyalari (mavzu raqami bo'yicha) — admin paneldan o'zgartirsa bo'ladi.
const PART2_CATEGORIES = {
  person: [6, 7, 14, 23, 25, 32, 33, 35, 38, 43, 48, 49, 50, 52, 53, 59, 60, 61, 62, 65],
  place: [1, 3, 11, 15, 16, 29, 36, 40, 44, 64, 66],
  thing: [2, 5, 9, 18, 28, 30, 31, 34, 37, 42, 46, 57],
  event: [4, 8, 10, 19, 20, 21, 27, 51, 54, 63, 67],
  experience: [12, 13, 17, 22, 24, 26, 39, 41, 45, 47, 55, 56, 58]
};
const categoryOf = (n) => Object.keys(PART2_CATEGORIES).find((k) => PART2_CATEGORIES[k].includes(n)) || null;

const titleCase = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/(^|[\s(/-])([a-z])/g, (m, p, c) => p + c.toUpperCase())
    .replace(/\b(And|Or|Of|The|To|In|On|At|A|An|For|With|But|You|Your|Who|That|It|Is|Was)\b/g, (w, _x, i) => (i === 0 ? w : w.toLowerCase()))
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/\bAi\b/g, 'AI')
    .replace(/'S\b/g, "'s")
    .replace(/'D\b/g, "'d")
    .replace(/'Ve\b/g, "'ve")
    .replace(/'T\b/g, "'t");

function clean(line) {
  return String(line || '')
    .replace(/^\.\.\./, '')
    .replace(/�/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parse(text) {
  const lines = text.replace(/\f/g, '\n').split(/\r?\n/);
  const blocks = [];
  let cur = null;
  const header = /^\.{0,3}\s*PART-(\d)\s*\|\s*TOPIC-(\d+)\.\s*(.+)$/;
  for (const raw of lines) {
    const m = raw.trim().match(header);
    if (m) {
      cur = { part: Number(m[1]), number: Number(m[2]), rawTitle: clean(m[3]), lines: [] };
      blocks.push(cur);
      continue;
    }
    if (cur) cur.lines.push(raw);
  }

  const topics = [];
  for (const b of blocks) {
    const body = b.lines.map((l) => l.replace(/�/g, '•')).map((l) => l.trim()).filter(Boolean);
    let period = '';
    const rest = [];
    for (const l of body) {
      if (!period && /(always in use|20\d\d)/i.test(l) && !/^\.{3}/.test(l) && !/^\d+\./.test(l)) {
        period = clean(l);
        continue;
      }
      rest.push(l);
    }
    const topic = {
      id: `p${b.part}-${b.number}`,
      part: b.part,
      number: b.number,
      title: titleCase(b.rawTitle),
      period: period || 'Always In Use',
      badge: PERIOD_TO_BADGE(period),
      status: 'published',
      reviewed: true,
      order: b.number,
      needsReview: []
    };

    if (b.part === 2) {
      // Cue card: "Describe ..." / "You should say:" / bullets
      const textLines = rest.map((l) => l.replace(/^\.{3}/, '').trim());
      const promptParts = [];
      const bullets = [];
      let inBullets = false;
      for (const l of textLines) {
        if (/^you should say:?/i.test(l)) { inBullets = true; continue; }
        if (/^[•\-�]/.test(l)) {
          inBullets = true;
          bullets.push(clean(l.replace(/^[•\-�]\s*/, '')));
          continue;
        }
        if (inBullets && bullets.length) {
          bullets[bullets.length - 1] += ' ' + clean(l);
        } else {
          promptParts.push(clean(l));
        }
      }
      topic.cueCard = { prompt: promptParts.join(' ').trim(), bullets };
      topic.category = categoryOf(b.number);
      topic.linkedTopicId = `p3-${b.number}`;
      topic.shortTitle = topic.cueCard.prompt.replace(/^Describe\s+((an|a|the)\s+)?/i, '').replace(/\.$/, '');
      topic.shortTitle = topic.shortTitle.charAt(0).toUpperCase() + topic.shortTitle.slice(1);
    } else {
      // Questions: "1. ..." (may wrap onto following lines)
      const qs = [];
      for (const l0 of rest) {
        const l = l0.replace(/^\.{3}/, '').trim();
        const qm = l.match(/^(\d+)\.\s*(.+)$/);
        if (qm) qs.push(clean(qm[2]));
        else if (qs.length) qs[qs.length - 1] += ' ' + clean(l);
      }
      topic.questions = qs.map((q, i) => ({ order: i + 1, text: q }));
      if (b.part === 3) topic.linkedTopicId = `p2-${b.number}`;
    }
    topics.push(topic);
  }

  // ---- "Tekshirish kerak" belgilari (o'chirmaymiz, faqat belgilaymiz) ----
  const byId = Object.fromEntries(topics.map((t) => [t.id, t]));
  const flag = (id, note) => byId[id] && byId[id].needsReview.push(note);
  const p40 = byId['p2-40'];
  const p44 = byId['p2-44'];
  if (p40 && p44 && /crowded/i.test(p40.cueCard.prompt)) {
    flag('p2-40', "Sarlavha \"Noisy place\", lekin cue card matni TOPIC-44 (crowded place) bilan bir xil.");
    flag('p2-44', "Matni TOPIC-40 (Noisy place) bilan bir xil.");
  }
  flag('p2-21', 'TOPIC-47 bilan deyarli bir xil (ikkalasi ham yoqmaydigan safar/tirbandlik).');
  flag('p2-47', 'TOPIC-21 bilan deyarli bir xil.');

  // Part 3: bir xil mavzudagi (food, languages, AI, buildings) savol bloklari
  const THEMES = [
    { name: 'food', re: /\bfood|meals?\b|cook/i },
    { name: 'languages', re: /languages?\b/i },
    { name: 'AI', re: /\bAI\b|artificial intelligence/ },
    { name: 'buildings', re: /buildings?\b/i }
  ];
  THEMES.forEach(({ name, re }) => {
    const ids = topics.filter((t) => t.part === 3 && re.test(t.title)).map((t) => t.id);
    if (ids.length > 1) {
      ids.forEach((id) => {
        const others = ids.filter((x) => x !== id).map((x) => x.replace('p3-', 'TOPIC-')).join(', ');
        flag(id, `"${name}" mavzusidagi savollar ${others} bilan o'xshash bo'lishi mumkin.`);
      });
    }
  });

  // Part 3 da takrorlanuvchi savollar
  const seen = new Map();
  topics.filter((t) => t.part === 3).forEach((t) => {
    t.questions.forEach((q) => {
      const key = q.text.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
      if (!seen.has(key)) seen.set(key, []);
      seen.get(key).push(t.id);
    });
  });
  for (const [, ids] of seen) {
    const uniq = [...new Set(ids)];
    if (uniq.length > 1) {
      uniq.forEach((id) => {
        const others = uniq.filter((x) => x !== id).map((x) => x.replace('p3-', 'TOPIC-')).join(', ');
        const note = `Ba'zi savollar boshqa mavzularda takrorlanadi (${others}).`;
        if (!byId[id].needsReview.includes(note)) flag(id, note);
      });
    }
  }
  return topics;
}

if (require.main === module) {
  const [, , inFile, outFile] = process.argv;
  if (!inFile) {
    console.error('Foydalanish: node parse-ielts-pdf.js <assistant.txt> [out.json]');
    process.exit(1);
  }
  const topics = parse(fs.readFileSync(inFile, 'utf8'));
  const summary = [1, 2, 3].map((p) => `Part ${p}: ${topics.filter((t) => t.part === p).length}`).join(', ');
  const out = JSON.stringify({ source: path.basename(inFile), topics }, null, 2);
  if (outFile) fs.writeFileSync(outFile, out);
  else process.stdout.write(out);
  console.error(`OK — ${summary}; tekshirish kerak: ${topics.filter((t) => t.needsReview.length).length}`);
}

module.exports = { parse, PART2_CATEGORIES, PERIOD_TO_BADGE };
