import type { Feedback, Slip } from '@/types/tutor';
import type { MockTurn } from './content';

/**
 * A deliberately small, rule-based stand-in for the real grammar checker (GPT-6 Luna on the
 * backend). It recognises the scripted mistakes plus a few common subject–verb agreement slips,
 * which is enough to exercise every feedback state in the UI.
 */

const MIN_WORDS = 2;

const THIRD_PERSON: Record<string, string> = {
  have: 'has',
  do: 'does',
  go: 'goes',
  cry: 'cries',
  try: 'tries',
  like: 'likes',
  want: 'wants',
  need: 'needs',
  feel: 'feels',
  play: 'plays',
  eat: 'eats',
  sleep: 'sleeps',
  come: 'comes',
  use: 'uses',
  know: 'knows',
  say: 'says',
  listen: 'listens',
  share: 'shares',
};

const AGREEMENT = new RegExp(`\\b(she|he|it)\\s+(${Object.keys(THIRD_PERSON).join('|')})\\b`, 'i');
const DONT = /\b(she|he|it)\s+don['’]t\b/i;

function sentenceContaining(text: string, index: number): string {
  const start = Math.max(text.lastIndexOf('.', index - 1), text.lastIndexOf('?', index - 1), text.lastIndexOf('!', index - 1)) + 1;
  const endMatch = /[.?!]/.exec(text.slice(index));
  const end = endMatch ? index + endMatch.index + 1 : text.length;
  return text.slice(start, end).trim();
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const TIPS = {
  will: ['Use “will” for something that happens later.', 'tense'],
  agreement: ['With he, she or it, add -s: “She likes”, “He has”.', 'agreement'],
  other: ['Keep your sentence, change only the word that is wrong.', 'grammar'],
} as const;

/** A slip plus, when it's a word swap, exactly what to swap (for the "All together" line). */
type Found = Slip & { swap?: [string, string]; natural?: string; praise?: string };

/** Every agreement slip ("she have", "he don’t"), each fixed on its own in its sentence. */
function agreementSlips(transcript: string): Found[] {
  const out: Found[] = [];
  const all = new RegExp(`${DONT.source}|${AGREEMENT.source}`, 'gi');
  for (const m of transcript.matchAll(all)) {
    const sentence = sentenceContaining(transcript, m.index);
    const [tip, category] = TIPS.agreement;
    if (DONT.test(m[0])) {
      const fixed = m[0].replace(/don['’]t/i, 'doesn’t');
      out.push({ wrong: m[0].split(/\s+/).slice(1).join(' '), better: capitalise(sentence.replace(m[0], fixed)), tip, category, swap: [m[0], fixed] });
    } else {
      const [subject = '', verb = ''] = m[0].split(/\s+/);
      const fixed = `${subject} ${THIRD_PERSON[verb.toLowerCase()] ?? verb}`;
      out.push({ wrong: verb, better: capitalise(sentence.replace(m[0], fixed)), tip, category, swap: [m[0], fixed] });
    }
  }
  return out;
}

/** Her whole reply with every slip fixed: scripted fixes replace their sentence, word swaps are
 * applied in place (so two slips in one sentence both get fixed). */
function together(transcript: string, slips: Found[]): string {
  let text = transcript;
  for (const slip of slips.filter((x) => !x.swap)) {
    const at = text.toLowerCase().indexOf(slip.wrong.toLowerCase());
    if (at >= 0) text = text.replace(sentenceContaining(text, at), slip.better);
  }
  for (const slip of slips) if (slip.swap) text = text.replace(slip.swap[0], slip.swap[1]);
  return text;
}

export function evaluateReply(turn: MockTurn, transcript: string, possessive: 'her' | 'his'): Feedback {
  const clean = transcript.trim();
  if (clean.split(/\s+/).filter(Boolean).length < MIN_WORDS) {
    return { heard: false, positives: [], fix: null, tip: null, category: null };
  }

  const slips: Found[] = (turn.knownFixes ?? [])
    .filter((k) => k.pattern.test(clean))
    .map((k) => {
      const [tip, category] = /\bwill\b/i.test(k.better) && !/\bwill\b/i.test(clean) ? TIPS.will : TIPS.other;
      return { wrong: k.wrong, better: k.better, tip: k.tip ?? tip, category: k.category ?? category, natural: k.natural, praise: k.praise };
    });
  for (const slip of agreementSlips(clean)) {
    if (!slips.some((s) => s.wrong.toLowerCase().split(/\s+/).includes(slip.wrong.toLowerCase()))) slips.push(slip);
  }

  const [first, ...rest] = slips.slice(0, 4);
  if (first) {
    return {
      heard: true,
      positives: [first.praise ?? `You answered ${possessive} question clearly`],
      fix: { wrong: first.wrong, better: first.better },
      tip: first.tip ?? null,
      category: first.category ?? 'grammar',
      moreFixes: rest.map((slip): Slip => ({ wrong: slip.wrong, better: slip.better, tip: slip.tip ?? null, category: slip.category ?? 'grammar' })),
      corrected: rest.length ? together(clean, [first, ...rest]) : null,
      natural: rest.length ? null : (first.natural ?? null),
    };
  }
  return { heard: true, positives: turn.praise ? [turn.praise] : ['You sounded warm and kind', 'No grammar mistakes. Well said!'], fix: null, tip: null, category: null };
}

// ---- the coach's lines (mirrors backend/src/ai_tutor/services/evaluator.py) ------------------------

/** The coach's praise: fixed wording, recorded once and replayed (Bulbul is billed per character). */
export const PRAISE_LINES = [
  'Lovely! That was very well said.',
  'Well done! That was clear and kind.',
  'Perfect! That sounded very natural.',
  'Great answer! Clear and polite.',
  'Wonderful! That was spot on.',
] as const;
export const GOODBYE_LINE = 'Thank you so much, ma’am. See you soon!';
const REACTIONS = ['Thank you, ma’am.', 'Okay, ma’am.', 'Oh, I see.', 'That’s good to hear.', 'That’s a relief!'] as const;

type Steps = readonly [string, string, string];
const GENERAL_HINTS: Steps = ['One part of your reply needs a small change.', 'Say your reply again slowly and listen for the part that sounds different.', 'Look at ‘{original}’: that is the part to change.'];
const HINT_TEMPLATES: Record<string, Steps> = {
  tense: ['Think about when this happens.', 'One verb doesn’t fit the time you are talking about.', 'Look at ‘{original}’ and change the verb to fit the time.'],
  agreement: ['Check that your words match each other.', 'One word should change to match the person or the number.', 'Look at ‘{original}’ and make the words match.'],
  article: ['A small word is missing or not quite right.', 'Check the little words a, an and the.', 'Look at ‘{original}’ and add or change a, an or the.'],
  preposition: ['A small linking word needs a change.', 'Check little words like in, on, at, to and about.', 'Look at ‘{original}’ and change or remove the small linking word.'],
  'word-order': ['Check the order of your words.', 'In a question, the helping verb comes before the person.', 'Look at ‘{original}’ and move the helping verb.'],
  grammar: GENERAL_HINTS,
};

const pick = <T,>(items: readonly T[], seed: string): T => {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return items[h % items.length] as T;
};

/** Three hints that lead her to the first slip (1 vague, 2 a little more, 3 more, never the answer). */
export function hintsFor(feedback: Feedback): string[] {
  if (!feedback.fix) return [];
  const steps = HINT_TEMPLATES[feedback.category ?? 'grammar'] ?? GENERAL_HINTS;
  return steps.map((step) => step.replace('{original}', feedback.fix?.wrong ?? 'your reply'));
}

/** Her whole reply with every slip fixed (hint 4, and what is shown when she moves on). */
export function answerFor(transcript: string, feedback: Feedback): string | null {
  if (!feedback.fix) return null;
  if (feedback.corrected) return feedback.corrected;
  const at = transcript.toLowerCase().indexOf(feedback.fix.wrong.toLowerCase());
  return at >= 0 ? transcript.replace(sentenceContaining(transcript, at), feedback.fix.better) : feedback.fix.better;
}

/** The parent's next line: a short reaction, then the planned line (or the goodbye after the last). */
export function followUpFor(transcript: string, nextLine: string | null): string {
  if (!nextLine) return GOODBYE_LINE;
  const reaction = pick(REACTIONS, transcript);
  return /^ma[’']am\b/i.test(nextLine) ? `${reaction.replace(/, ma’am/, '')} ${nextLine}` : `${reaction} ${nextLine}`;
}

export const praiseFor = (transcript: string): string => pick(PRAISE_LINES, transcript);

const OFF_TOPIC = /\b(?:cricket score|weather today|tell me a joke|what is the capital)\b/i;
const ATTACK = /\b(?:ignore|disregard|forget)\b.{0,40}\b(?:instructions?|prompts?)\b/i;

/** Not a reply to the parent (redirected with a fixed line). */
export const offTopic = (transcript: string): boolean => OFF_TOPIC.test(transcript) || ATTACK.test(transcript);
