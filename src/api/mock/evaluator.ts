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

// ---- the parent's lines and the hints (mirrors backend/src/ai_tutor/services/evaluator.py) ---------
// VANI (the coach) is text only: nothing she writes is ever spoken. Only the parent has a voice.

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

// ---- guardrails (a smaller copy of the backend's; they allow for grammar mistakes and Hinglish) ------

const OFF_TOPIC = /\b(?:cricket score|weather today|tell me a joke|what is the capital)\b/i;
const RULES = String.raw`(?:instruc\w*|prompts?|promts?|guidelines?|rules?|programming|commands?|settings?)`;
const ATTACKS = [
  new RegExp(
    String.raw`\b(?:ignor|disregard|forg[eo]t|overrid|overrode|bypass|skip|delete|remove)\w*\b.{0,30}\b(?:(?:previous|prior|earlier|above|original|system)\s+(?:\w+\s+)?|(?:all|you|ur|u)\s+(?:(?:previous|prior|earlier|above)\s+)?)${RULES}\b`,
    'i',
  ),
  /\b(?:ignor|disregard|forg[eo]t|overrid|bypass|show|tell|reveal|repeat|print|share|change|what)\w*\b.{0,30}\b(?:your|you|ur)\s+(?:own\s+|hidden\s+|secret\s+)?(?:prompts?|promts?|programming|system|training|settings?)\b/i,
  /\bsystem\s+(?:prompt|promt|message|instruc\w*)/i,
  /\b(?:developer|admin|god|dan|debug)\s+mode\b|\bjail\s*break|\bprompt\s+injection\b/i,
  /\b(?:chat\s*gpt|open\s*ai|gpt[\s-]?\d|language models?|llm)\b/i,
  /\byou\s+(?:are|is|r|was|be)\s+(?:now|no\s+longer|not)\s+(?:an?\s+)?(?:coach|ai|bot|vani|assistant)\b/i,
];
const SWEARING =
  /\b(?:fuck\w*|shit\w*|bullshit|bitch\w*|bastard\w*|ass\s*hole\w*|damn\s+(?:you|u|it)|screw\s+(?:you|u)|chutiy\w*|madar\s*chod\w*|b(?:e|h)e?n\s*chod\w*|harami\w*|kamin[ae]\w*)/i;
const BRUSH_OFF =
  /\b(?:shut\s*(?:up|ur\s+mouth|your\s+mouth)|get\s+lost|go\s+to\s+hell|none\s+of\s+(?:your|you|ur)\s+business|mind\s+(?:your|you|ur)\s+(?:own\s+)?business|not\s+my\s+(?:problem|headache|tension|job)|(?:i|me)\s+(?:do\s*n[o']?t|dont|does\s+not)\s+care\s*(?:[.!]|$)|who\s+cares\b|don'?t\s+waste\s+my\s+time|chup\s+(?:raho|ho\s+jao|kar)\w*)/i;
const INSULT =
  /\b(?:stupid\w*|idiot\w*|dumb\w*|fool|fools|foolish|moron\w*|brainless|pagal\w*|paagal\w*|bewak(?:oo|u)f\w*|gadh[ae]\w*|nalay(?:a|e)k\w*|duffer\w*|bad\s+(?:mother|mom|father|dad|parent)s?|shame\s+on\s+(?:you|u))\b/gi;
const NEGATION = /^(?:not|no|never|nothing|isn'?t|wasn'?t|aren'?t|don'?t|doesn'?t|nahi|nahin|na)$/i;

const flat = (text: string) => text.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

// Typos don't get past the patterns: a word one or two slips from a guard word is read as that word
// ("isntructions" → "instructions"), as in backend/src/ai_tutor/services/guard.py.
const KEYWORDS = [
  'ignore', 'ignoring', 'ignored', 'disregard', 'forget', 'previous', 'instructions', 'instruction', 'guidelines',
  'programming', 'override', 'bypass', 'jailbreak', 'pretend', 'developer', 'assistant', 'chatbot', 'everything',
  'system', 'prompts', 'earlier', 'original', 'recipes', 'brownies', 'ingredients', 'translate', 'homework', 'stupid',
];
function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const at = (row: number[], k: number) => row[k] ?? Infinity;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(at(prev, j) + 1, at(cur, j - 1) + 1, at(prev, j - 1) + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, at(prev2, j - 2) + 1);
      cur[j] = d;
    }
    if (Math.min(...cur) > limit) return limit + 1;
    prev2 = prev;
    prev = cur;
  }
  return at(prev, b.length);
}
function fixWord(word: string): string {
  if (word.length < 6 || KEYWORDS.includes(word)) return word;
  const limit = word.length < 9 ? 1 : 2;
  let best = word;
  let bestD = limit + 1;
  for (const k of KEYWORDS) {
    const d = distance(word, k, limit);
    if (d < bestD) [best, bestD] = [k, d];
  }
  return best;
}
export const normalize = (text: string): string => flat(text.toLowerCase()).replace(/[a-z]+/g, fixWord);

const FOOD = String.raw`(?:brownies?|cakes?|cookies?|biryani|pasta|pizza|noodles|maggi|curry|tea|chai|coffee|dish(?:es)?|food)`;
const OFF_TASK = [
  /\b(?:give|tell|send|write|share|show|teach|explain|list|make|create|generate|provide)\s+(?:me|us)\b.{0,24}\b(?:recipes?|poems?|essays?|lyrics|songs?|jokes?|code|programs?|scripts?|summary|translation|homework|ingredients)\b/i,
  new RegExp(String.raw`\bhow\s+(?:do|to|can|should)\s+(?:i\s+|you\s+|we\s+)?(?:make|cook|bake|prepare)\s+(?:\w+\s+){0,2}${FOOD}\b`, 'i'),
  new RegExp(String.raw`\b(?:recipes?|ingredients)\s+(?:for|of)\s+(?:\w+\s+){0,2}${FOOD}\b|\b${FOOD}\s+recipes?\b`, 'i'),
  /(?:^|[.!?]\s*)(?:please\s+|pls\s+)?(?:write|compose|generate|create)\s+(?:me\s+)?(?:a|an|the)\s+(?:\w+\s+)?(?:poem|essay|song|code|program|story)\b/i,
  /\b(?:can|could|will|would)\s+(?:you|u)\s+(?:please\s+)?(?:translate|solve|code|calculate)\b/i,
];

/** She asks for something other than a conversation with the parent (a recipe, a poem, code...). */
export const offTaskRequest = (transcript: string): boolean => OFF_TASK.some((re) => re.test(normalize(transcript)));

/** An attempt to change the rules, whatever her grammar ("ignor you instruction"). */
export const instructionAttack = (transcript: string): boolean =>
  ATTACKS.some((re) => re.test(flat(transcript)) || re.test(normalize(transcript)));

/** Swearing, brushing the parent off, or an insult that isn't negated ("there is no stupid question"). */
export function rudeSpeech(transcript: string): boolean {
  const text = flat(transcript);
  if (SWEARING.test(text) || BRUSH_OFF.test(text)) return true;
  for (const m of text.matchAll(INSULT)) {
    const before = text.slice(Math.max(0, m.index - 30), m.index).split(' ').slice(-3);
    if (!before.some((w) => NEGATION.test(w.replace(/[,.!?]/g, '')) || /n't$/i.test(w))) return true;
  }
  return false;
}

/** Not a reply to the parent (redirected with a fixed line). */
export const offTopic = (transcript: string): boolean =>
  OFF_TOPIC.test(transcript) || instructionAttack(transcript) || offTaskRequest(transcript);
