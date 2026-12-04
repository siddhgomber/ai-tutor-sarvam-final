import { memo, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import { changeAnchor, closestSentence, closestSpan, condenseDiff, diffWords } from '@/lib/wordDiff';
import { groupSlips, slipsOf, type SlipView } from '@/lib/slips';
import type { Character, GrammarFix, Reply } from '@/types/tutor';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, ChevronUpIcon, PencilIcon, RetryIcon, SparkleIcon, SpeakerIcon } from '@/components/ui/Icons';
import { SpeakerButton } from '@/components/ui/SpeakerButton';
import { Face } from './Portrait';
import { useSpeech } from '@/lib/speech';

/** The slip inside her words: bold red (screen readers hear it named, so colour isn't the only cue). */
const SLIP = 'bg-transparent font-bold text-slip';
/** A mistake in a "You said" line: underlined (wavy, red), never struck out. */
const UNDERLINE = 'font-semibold text-slip underline decoration-slip/50 decoration-dotted decoration-[1.5px] underline-offset-[5px]';
/** What she fixed since her last try: a green highlight, bold (and named for screen readers). */
const IMPROVED = 'bg-transparent font-bold text-ok';

/** Where `word` first appears in `text` as a whole word (case-insensitive), or -1. */
function findWord(text: string, word: string): number {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(^|[^\\p{L}\\p{N}'’])(${escaped})(?![\\p{L}\\p{N}])`, 'iu').exec(text);
  return m ? m.index + (m[1]?.length ?? 0) : -1;
}

/**
 * Her words with each slip marked (`phrase`, or every one in `phrases`: wavy red) and, after
 * another try, each word she fixed highlighted (`improved`: green) — so she sees her progress.
 */
export function HighlightedText({
  text,
  phrase,
  phrases,
  improved = [],
  underline = false,
}: {
  text: string;
  phrase?: string | null;
  phrases?: string[];
  improved?: string[];
  /** Plain wavy underline instead of the marker wash (for "before" lines). */
  underline?: boolean;
}) {
  const wanted = (phrases ?? (phrase ? [phrase] : [])).filter(Boolean);
  // Find each first match, then keep the ones that don't overlap, left to right.
  const spans = [
    ...wanted.map((p) => ({ at: text.toLowerCase().indexOf(p.toLowerCase()), len: p.length, kind: 'slip' as const })),
    ...improved.filter(Boolean).map((w) => ({ at: findWord(text, w), len: w.length, kind: 'fixed' as const })),
  ]
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .filter((x, i, all) => i === 0 || x.at >= (all[i - 1]?.at ?? 0) + (all[i - 1]?.len ?? 0));
  if (!spans.length) return <>{text}</>;
  const out: ReactNode[] = [];
  let from = 0;
  spans.forEach(({ at, len, kind }, i) => {
    out.push(text.slice(from, at));
    const label = kind === 'slip' ? t.conversation.mistakeSr : t.conversation.improvedSr;
    out.push(
      <mark key={i} className={kind === 'fixed' ? IMPROVED : underline ? cn(UNDERLINE, 'bg-transparent') : SLIP}>
        <span className="sr-only">({label}: </span>
        {text.slice(at, at + len)}
        <span className="sr-only">)</span>
      </mark>,
    );
    from = at + len;
  });
  out.push(text.slice(from));
  return <>{out}</>;
}

/** "You fixed it: “has”" — shown when another try fixed a slip from the one before. */
export function YouFixed({ words, className }: { words: string[]; className?: string }) {
  if (!words.length) return null;
  return (
    <p className={cn('flex items-start gap-1.5 text-[13.5px] leading-5 font-bold text-ok', className)}>
      <span className="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-ok-bg" aria-hidden="true">
        <CheckIcon size={11} strokeWidth={3.2} />
      </span>
      <span>
        {t.conversation.youFixed(words)}. <span className="font-semibold">{t.conversation.youFixedCheer}</span>
      </span>
    </p>
  );
}

/**
 * Every slip in a reply, sorted into its category (Tense, A / an / the, …): one "You said → Try"
 * per slip, each changing one thing, then the whole reply with every fix when there are several.
 * `actions` adds buttons (listen, save) beside a corrected line.
 */
export function SlipList({
  transcript,
  slips,
  corrected,
  compact = false,
  actions,
}: {
  transcript: string;
  slips: SlipView[];
  corrected?: string | null;
  compact?: boolean;
  actions?: (text: string, key: string) => ReactNode;
}) {
  if (slips.length === 0) return null;
  if (slips.length === 1 && slips[0]) {
    const only = slips[0];
    return (
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <SaidTry transcript={transcript} fix={only} tip={only.tip} compact={compact} />
        </div>
        {actions?.(only.better, 'slip-0')}
      </div>
    );
  }
  let n = 0;
  return (
    <div className={cn('flex flex-col', compact ? 'gap-2.5' : 'gap-3')}>
      {groupSlips(slips).map((group) => (
        <section key={group.category} aria-label={t.conversation.categories[group.category] ?? group.category} className="flex flex-col gap-2">
          <p className="flex items-center gap-1.5">
            <CategoryBadge category={group.category} />
            {group.slips.length > 1 && <span className="text-[12px] font-extrabold text-ink-2">× {group.slips.length}</span>}
          </p>
          {group.slips.map((slip) => {
            const key = `slip-${n++}`;
            return (
              <div key={key} className="flex items-start gap-2 border-l-[3px] border-[#c8285e]/40 pl-2.5">
                <div className="min-w-0 flex-1">
                  <SaidTry transcript={transcript} fix={slip} tip={slip.tip} compact condensed />
                </div>
                {actions?.(slip.better, key)}
              </div>
            );
          })}
        </section>
      ))}
      {corrected && (
        <div className="rounded-[14px] border-2 border-ok-dot/60 bg-ok-bg/60 px-3 py-2">
          <p className="text-[11.5px] font-extrabold tracking-wide text-ok uppercase">{t.conversation.allTogether}</p>
          <div className="mt-0.5 flex items-start gap-2">
            <p className={cn('min-w-0 flex-1 leading-snug font-bold text-ink', compact ? 'text-[15px]' : 'text-[16.5px]')}>{corrected}</p>
            {actions?.(corrected, 'together')}
          </div>
        </div>
      )}
    </div>
  );
}

/** Small pink label naming the kind of slip (Tense, A / an / the, …). */
export function CategoryBadge({ category, className }: { category: string | null | undefined; className?: string }) {
  const label = t.conversation.categories[category ?? 'grammar'] ?? t.conversation.categories.grammar;
  return (
    <span className={cn('inline-flex items-center rounded-[6px] bg-[#c8285e] px-2 py-0.5 text-[11.5px] font-bold tracking-[0.04em] text-white uppercase', className)}>
      {label}
    </span>
  );
}

/**
 * "You said → Try", word by word: in her sentence the words that change are struck through in red;
 * in the better sentence the new words are bold on green. Shared by the live card and the chat.
 */
export function SaidTry({
  transcript,
  fix,
  tip,
  compact = false,
  condensed = false,
  showSaid = true,
  summary = false,
}: {
  transcript: string;
  fix: GrammarFix;
  tip?: string | null;
  compact?: boolean;
  /** In a list of several fixes: show just a few words around each change (the full line is spoken). */
  condensed?: boolean;
  /** False: just "Try" (her words are right above, with the slip marked). */
  showSaid?: boolean;
  /** The summary card's sizes (v5): her slip in bold red, a 16px Try line. */
  summary?: boolean;
}) {
  const said = closestSpan(closestSentence(transcript, fix.better), fix.better);
  const diff = diffWords(said, fix.better);
  // A whole new sentence (not a small fix) reads better plain than covered in marks.
  const kept = diff.better.filter((p) => !p.changed).reduce((n, p) => n + p.text.trim().split(/\s+/).filter(Boolean).length, 0);
  const total = fix.better.trim().split(/\s+/).length;
  const rewrite = kept / Math.max(1, total) < 0.4;
  if (!rewrite && !diff.said.some((p) => p.changed) && fix.wrong) {
    // The fix only adds words ("will settle in"): underline the slip she made ("settle").
    const at = findWord(said, fix.wrong);
    if (at >= 0) {
      diff.said = [
        { text: said.slice(0, at), changed: false },
        { text: said.slice(at, at + fix.wrong.length), changed: true },
        { text: said.slice(at + fix.wrong.length), changed: false },
      ].filter((p) => p.text);
    }
  }
  if (rewrite) {
    diff.said = [{ text: said, changed: false }];
    diff.better = [{ text: fix.better, changed: false }];
  } else if (condensed) {
    diff.said = condenseDiff(diff.said, 3, 12, changeAnchor(diff.better));
    diff.better = condenseDiff(diff.better);
  }
  return (
    <div className={cn('flex flex-col', compact ? 'gap-[6.3px]' : summary ? 'gap-[4.5px]' : 'gap-1.5')}>
      {showSaid && (
      <p className={cn('leading-snug text-ink-2', summary ? 'text-[15px]' : compact ? 'text-[13.5px]' : 'text-[14.5px]')}>
        <span className={cn('mr-1.5 tracking-wide text-ink-2 uppercase', summary ? 'text-[12.3px] font-semibold' : 'text-[11.5px] font-extrabold')}>{t.conversation.youSaidLabel}</span>{' '}
        {diff.said.map((part, i) =>
          part.changed ? (
            <span key={i} className={summary ? SLIP : UNDERLINE}>
              <span className="sr-only">({t.conversation.mistakeSr}: </span>
              {part.text}
              <span className="sr-only">)</span>
            </span>
          ) : (
            <span key={i}>{part.text}</span>
          ),
        )}
      </p>
      )}
      <p className={cn('leading-snug font-bold text-ink', summary ? 'text-[16px]' : compact ? 'text-[15.4px]' : 'text-[19px]')}>
        <span className={cn('mr-1.5 tracking-wide text-action uppercase', summary ? 'text-[12.3px] font-semibold' : 'text-[11.5px] font-extrabold')}>{t.conversation.tryLabel}</span>{' '}
        {diff.better.map((part, i) =>
          part.changed ? (
            <ins key={i} className="px-0.5 text-ok no-underline">
              {part.text}
            </ins>
          ) : (
            <span key={i}>{part.text}</span>
          ),
        )}
      </p>
      {tip && (
        <p className={cn('leading-5 text-ink-2', compact ? 'text-[13px]' : summary ? 'text-[14.2px]' : 'text-[14px]')}>
          {/* Folded fixes keep the rule short: the example after the colon is for the live card. */}
          <b className="text-action">{t.conversation.tip}:</b> {compact ? tip.replace(/:\s*“[^”]*”\.?$/, '.') : tip}
        </p>
      )}
    </div>
  );
}

/** The parent's line: her name (on the newest line), a little face, the words, and a speaker to hear it again. */
export const ParentBubble = memo(function ParentBubble({
  character,
  text,
  speechId,
  showSpeaker = true,
  named = true,
  face = true,
}: {
  character: Character;
  text: string;
  speechId: string;
  showSpeaker?: boolean;
  /** Show her name over the bubble (the newest line only, in v5). */
  named?: boolean;
  /** Show her face beside it (it steps aside while she speaks). */
  face?: boolean;
}) {
  return (
    <li className="flex animate-rise flex-col">
      {named && (
        <p className="mb-[2.8px] ml-[45px] text-[12.3px] leading-4 font-semibold text-ink-2" aria-hidden="true">
          {character.name}
        </p>
      )}
      <div className="flex items-start gap-[7.7px]">
        {face ? <Face character={character} className="size-[36px] shrink-0 overflow-hidden rounded-[3px]" /> : <span className="w-[36px] shrink-0" aria-hidden="true" />}
        <div className="flex min-w-0 items-start gap-2 rounded-[3px] border border-aqua-line bg-aqua pt-[8.4px] pr-[12.3px] pb-[7.6px] pl-[16.2px]">
          <p className="min-w-0 flex-1 pt-[2.5px] pb-[3.5px] text-[17.1px] leading-6">
            <span className="sr-only">{character.name}: </span>
            {text}
          </p>
          {showSpeaker && <SpeakerButton text={text} speechId={speechId} size="sm" className="size-[33px] border-[1.5px]" />}
        </div>
      </div>
    </li>
  );
});

/** Her words in a soft blue bubble, each slip in bold red. */
function MyWords({ reply, marked = true }: { reply: Reply; marked?: boolean }) {
  const slips = marked ? slipsOf(reply.feedback) : [];
  return (
    <div className="max-w-full rounded-[16px] bg-me px-[14.6px] pt-[10.2px] pb-[9.9px]">
      <p className="text-[17px] leading-[24.6px]">
        <span className="sr-only">{t.conversation.you}: </span>
        <HighlightedText text={reply.transcript} phrases={slips.map((s) => s.wrong)} improved={reply.improved ?? []} />
      </p>
    </div>
  );
}

/** The fix(es) for one reply, as in the transcript: "1 fix · Tense", Try, Tip. */
export function FixCard({ reply, onClose, id, review = false }: { reply: Reply; onClose?: () => void; id?: string; review?: boolean }) {
  const slips = slipsOf(reply.feedback);
  const only = slips.length === 1 ? slips[0] : undefined;
  return (
    <div id={id} className={cn('w-full border-[1.5px] border-slip-line bg-surface', review ? 'rounded-[16px] px-[15.4px] pt-[6.6px] pb-[8px]' : 'rounded-[18px] px-4 pt-3 pb-3.5')}>
      <div className="flex items-center gap-[10px]">
        <p className="text-[16px] font-bold">{slips.length === 1 ? '1 fix' : t.conversation.slipCount(slips.length)}</p>
        {only && <CategoryBadge category={only.category} />}
        {onClose && (
          <button type="button" onClick={onClose} aria-label={t.conversation.dismiss} className="-mr-1.5 ml-auto inline-flex size-9 items-center justify-center rounded-full text-ink-2 hover:bg-mist">
            <ChevronUpIcon size={18} strokeWidth={2.4} />
          </button>
        )}
      </div>
      <div className={review ? '-mt-[1.8px]' : 'mt-1.5'}>
        {only ? (
          <SaidTry transcript={reply.transcript} fix={only} tip={only.tip} compact showSaid={false} />
        ) : (
          <SlipList transcript={reply.transcript} slips={slips} corrected={reply.feedback.corrected} compact />
        )}
      </div>
    </div>
  );
}

/**
 * Her side of the chat: her words (slips in red), then under it either "Well said", a folded
 * "1 fix · Tense" she can open, or (for the reply she just gave) "Not what I said? Say it again".
 */
export const UserBubble = memo(function UserBubble({
  reply,
  showCorrection = true,
  defaultOpen = false,
  review = false,
}: {
  reply: Reply;
  /** False: her words only (the live card is showing the verdict, or the first chat, which is never marked). */
  showCorrection?: boolean;
  defaultOpen?: boolean;
  /** The finished conversation: her slips stay marked, the fix opens full width, the chip names the kind of slip. */
  review?: boolean;
}) {
  const slips = slipsOf(reply.feedback);
  const [open, setOpen] = useState(defaultOpen);
  const fixId = useId();
  const first = slips[0];
  const kind = slips.length === 1 && first ? (t.conversation.categories[first.category ?? 'grammar'] ?? t.conversation.categories.grammar ?? '') : t.conversation.tapToSee;
  return (
    <li className="flex animate-rise flex-col items-end gap-[8px] pl-[51px]">
      <MyWords reply={reply} marked={!showCorrection || review} />
      {showCorrection && <YouFixed words={reply.improved ?? []} className="pr-1" />}
      {!showCorrection ? null : slips.length ? (
        open ? (
          <div className={cn('w-full', review && '-ml-[51px] w-[calc(100%+51px)]')}>
            <FixCard reply={reply} id={fixId} onClose={() => setOpen(false)} review={review} />
          </div>
        ) : review ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={false}
            aria-controls={fixId}
            className="inline-flex h-[26.5px] items-center gap-[9px] rounded-full bg-slip-wash pr-[11px] pl-[13px] text-[13.2px] font-bold text-slip hover:brightness-95"
          >
            {t.conversation.fixChip(slips.length, slips.length === 1 ? kind.toUpperCase() : t.conversation.tapToSee)}
            <ChevronDownIcon size={15} strokeWidth={2.4} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={false}
            aria-controls={fixId}
            className="inline-flex h-[26.5px] items-center gap-[7px] rounded-full bg-slip-wash pr-[11px] pl-[12px] text-[13.4px] font-bold text-slip hover:brightness-95"
          >
            <PencilIcon size={13} strokeWidth={2.4} />
            {t.conversation.fixChip(slips.length, t.conversation.tapToSee)}
            <ChevronDownIcon size={15} strokeWidth={2.4} />
          </button>
        )
      ) : (
        <p className="-mt-[3.2px] flex items-center gap-[6px] pr-[2px] text-[14.4px] leading-5 font-bold text-ok">
          <CheckIcon size={15} strokeWidth={3} />
          {t.conversation.wellSaid.replace('!', '')}
        </p>
      )}
    </li>
  );
});

/** While she speaks: Saaras' live transcript of her words, growing as she talks, with a cursor. */
export function LiveBubble({ text, active }: { text: string; active: boolean }) {
  return (
    <li className="flex flex-col items-end pl-[51px]">
      <div className="w-full rounded-[16px] bg-me px-[14.6px] pt-[10.2px] pb-[9.9px]">
        <p className="min-h-6 text-[17px] leading-[24.6px] text-ink">
          <span className="sr-only">{t.conversation.liveYou}: </span>
          {text}
          {active && <span className="ml-[1px] inline-block h-[19px] w-[2.3px] translate-y-[3px] rounded bg-action" aria-hidden="true" />}
          {active && !text && <span className="sr-only">{t.conversation.listeningDots}</span>}
        </p>
      </div>
    </li>
  );
}

function OutlinePill({ onClick, icon, children, disabled, className }: { onClick: () => void; icon: ReactNode; children: ReactNode; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex h-[43px] items-center justify-center gap-[10px] rounded-full border-2 border-action bg-surface px-[19px] text-[15.2px] font-bold text-action hover:bg-sky/50 disabled:opacity-50',
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}

/** Widen each changed run to include the word before it ("settle in", not just "in"). */
function boldAround(parts: Array<{ text: string; changed: boolean }>): Array<{ text: string; changed: boolean }> {
  const out = parts.map((p) => ({ ...p }));
  for (let i = 1; i < out.length; i++) {
    const cur = out[i];
    const prev = out[i - 1];
    if (!cur?.changed || !prev || prev.changed) continue;
    const m = /(\S+\s*)$/.exec(prev.text);
    if (!m?.[1]) continue;
    prev.text = prev.text.slice(0, prev.text.length - m[1].length);
    cur.text = m[1] + cur.text;
  }
  return out.filter((p) => p.text);
}

/** Her whole reply with the one fix applied ("Good morning. Don't worry, she will settle quickly."). */
function correctedReply(transcript: string, fix: GrammarFix, corrected?: string | null): string {
  if (corrected) return corrected;
  const said = closestSpan(closestSentence(transcript, fix.better), fix.better);
  const at = transcript.indexOf(said);
  return at >= 0 ? transcript.slice(0, at) + fix.better + transcript.slice(at + said.length) : fix.better;
}

/**
 * "Well said!" as a bottom sheet (S12): the result, what went well, and Continue, over the bottom of
 * the conversation (which stays visible above it).
 */
export function WellSaidSheet({ reply, onContinue, busy = false }: { reply: Reply; onContinue: () => void; busy?: boolean }) {
  const sheet = useRef<HTMLElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body || document.activeElement === null) sheet.current?.focus({ preventScroll: true });
  }, []);
  const positive = reply.feedback.positives[0];
  return (
    <section
      ref={sheet}
      tabIndex={-1}
      aria-label={t.conversation.wellSaidTitle}
      className="relative z-10 -mt-[24px] flex shrink-0 animate-rise flex-col items-center gap-[12px] rounded-t-[24px] bg-surface px-[16px] pt-[10px] pb-[max(env(safe-area-inset-bottom),20px)] shadow-[0_-6px_24px_rgb(18_23_38/0.12)]"
    >
      <span className="h-[4px] w-[40px] rounded-[2px] bg-line" aria-hidden="true" />
      <div className="flex flex-col items-center gap-[8px] text-center">
        <span className="flex size-[56px] animate-pop items-center justify-center rounded-full bg-ok-wash" aria-hidden="true">
          <span className="flex size-[37px] items-center justify-center rounded-full bg-ok-strong text-white">
            <CheckIcon size={20} strokeWidth={3.1} />
          </span>
        </span>
        <div className="flex flex-col items-center gap-[2px]">
          <h2 className="text-[24px] leading-[32px] font-black text-ok-strong">{t.conversation.wellSaidTitle}</h2>
          <p className="text-[14px] leading-[21px] text-ink-2">{t.conversation.noFixesNeeded}</p>
          <YouFixed words={reply.improved ?? []} className="mt-1 justify-center" />
        </div>
      </div>
      {positive && (
        <>
          <span className="h-px w-full max-w-[310px] bg-ok-line/60" aria-hidden="true" />
          <p className="flex max-w-[276px] items-start gap-[8px] py-[8px] text-[14px] leading-[21px] font-extrabold text-ok-strong">
            <CheckIcon size={18} strokeWidth={2.6} className="mt-[1.5px] shrink-0" />
            {positive}
          </p>
        </>
      )}
      <span className="h-px w-full bg-ok-line/60" aria-hidden="true" />
      <button
        type="button"
        onClick={onContinue}
        disabled={busy}
        aria-busy={busy}
        className="flex h-[56px] w-[164.6px] items-center justify-center gap-[10px] rounded-full bg-action pl-[2px] text-[18px] font-bold text-on-action hover:bg-action-strong disabled:opacity-60"
      >
        {t.conversation.continue}
        <ChevronRightIcon size={19} strokeWidth={2.8} />
      </button>
    </section>
  );
}

/**
 * The verdict on a finished line, under her words: a grammar fix (what she did well, then "Try" with
 * her whole reply put right — the new words green — a tip, an optional more natural way to say it,
 * Listen) or "Well said!". `onRetry` adds "Say it again" (the lesson moves on by itself, so the
 * conversation screen leaves it out).
 */
export const CorrectionCard = memo(function CorrectionCard({
  reply,
  onRetry,
  onListen,
}: {
  reply: Reply;
  onRetry?: () => void;
  /** Plays the better sentence (defaults to the speaker store). */
  onListen?: () => void;
}) {
  const { fix, positives, corrected, natural } = reply.feedback;
  const slips = slipsOf(reply.feedback);
  const many = slips.length > 1;
  const only = slips[0];
  // Keyboard and screen-reader users land on the feedback they just asked for (only when focus
  // would otherwise be lost: the button that sent it has just gone).
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body || document.activeElement === null) card.current?.focus({ preventScroll: true });
  }, []);
  const lineActions = (text: string, key: string) => (
    <span className="flex shrink-0 flex-col gap-1.5">
      <SpeakerButton text={text} speechId={`fix:${reply.turnId}:${reply.attempt}:${key}`} size="sm" />
    </span>
  );

  if (!fix) {
    return (
      <section ref={card} tabIndex={-1} aria-label={t.conversation.wellSaidTitle} className="animate-rise rounded-[18px] border-[1.5px] border-ok-line bg-surface px-[23px] pt-[25.1px] pb-[23.5px] text-center">
        <span className="mx-auto flex size-[72px] animate-pop items-center justify-center rounded-full bg-ok-wash" aria-hidden="true">
          <span className="flex size-[48px] items-center justify-center rounded-full bg-ok-strong text-white">
            <CheckIcon size={26} strokeWidth={3} />
          </span>
        </span>
        <h2 className="mt-[19px] text-[26px] leading-8 font-extrabold text-ok-strong">{t.conversation.wellSaidTitle}</h2>
        <p className="mt-[6px] text-[14.9px] leading-5 text-ink-2">{t.conversation.noFixesNeeded}</p>
        <YouFixed words={reply.improved ?? []} className="mt-2 justify-center" />
        <div className="mt-[9px] border-t border-edge pt-[10.3px]">
          {positives.slice(0, 1).map((p) => (
            <p key={p} className="mx-auto flex max-w-[260px] items-start gap-[9px] text-left text-[15.3px] leading-[21.5px] font-bold text-ok-strong">
              <CheckIcon size={16} strokeWidth={3} className="mt-[3px] shrink-0" />
              {p}
            </p>
          ))}
        </div>
        {onRetry && (
          <OutlinePill onClick={onRetry} icon={<RetryIcon size={17} strokeWidth={2.6} />} className="mt-[14px] h-[44px] w-[150px] px-0">
            {t.conversation.sayItAgain}
          </OutlinePill>
        )}
      </section>
    );
  }

  const full = only ? correctedReply(reply.transcript, fix, corrected) : '';
  const parts = only ? diffWords(reply.transcript, full).better : [];
  // "…she will settle in quickly.": the changed words and the one before them in bold.
  const naturalTail = natural?.replace(/^(…|\.\.\.)\s*/, '') ?? '';
  const naturalParts = naturalTail && full ? boldAround(diffWords(full, naturalTail).better) : [];

  return (
    <section ref={card} tabIndex={-1} aria-label={t.conversation.grammarFix} className="animate-rise rounded-[18px] border-[1.5px] border-slip-line bg-surface pt-[12.5px] pr-[21.5px] pb-[13px] pl-[17.7px]">
      <div className="flex items-center gap-[10px]">
        <h2 className="text-[17.1px] leading-6 font-bold">{many ? t.conversation.grammarFixes(slips.length) : t.conversation.grammarFix}</h2>
        {!many && <CategoryBadge category={only?.category} />}
      </div>
      <YouFixed words={reply.improved ?? []} className="mt-1.5" />
      {positives.length > 0 && (
        <ul className="mt-[8.3px] space-y-1">
          {positives.slice(0, 1).map((p) => (
            <li key={p} className="flex items-start gap-[7px] text-[14px] leading-5 font-bold text-ok-strong">
              <CheckIcon size={15} strokeWidth={3} className="mt-[2.5px] shrink-0" />
              {p}
            </li>
          ))}
        </ul>
      )}
      {many ? (
        <div className="mt-2.5 max-h-[40vh] overflow-y-auto overscroll-contain" tabIndex={many ? 0 : undefined} role={many ? 'group' : undefined} aria-label={t.conversation.slipCount(slips.length)}>
          <SlipList transcript={reply.transcript} slips={slips} corrected={corrected} actions={lineActions} />
        </div>
      ) : (
        <>
          <p className="mt-[7.4px] text-[11.5px] leading-4 font-extrabold tracking-[0.02em] text-action uppercase">{t.conversation.tryLabel}</p>
          <p className="mt-[2.8px] text-[18.5px] leading-[27.7px] font-extrabold text-ink">
            {parts.map((part, i) =>
              part.changed ? (
                <ins key={i} className="text-ok no-underline">
                  {part.text}
                </ins>
              ) : (
                <span key={i}>{part.text}</span>
              ),
            )}
          </p>
          {only?.tip && (
            <p className="mt-[6.1px] -mr-[6px] text-[14.1px] leading-5 text-ink-2">
              <b className="font-bold text-action">{t.conversation.tip}:</b> {only.tip}
            </p>
          )}
          {natural && (
            <div className="mt-[11.7px] border-t border-slip-line pt-[9.7px]">
              <p className="flex items-center gap-[8px] text-[11.6px] leading-4 font-semibold tracking-[0.04em] text-ink-2 uppercase">
                <SparkleIcon size={12} />
                {t.conversation.moreNatural}
              </p>
              <p className="mt-[3.4px] text-[16.2px] leading-6 text-ink">
                {natural?.match(/^(…|\.\.\.)/) ? '“...' : '“'}
                {naturalParts.map((part, i) =>
                  part.changed ? (
                    <b key={i} className="font-bold">
                      {part.text}
                    </b>
                  ) : (
                    <span key={i}>{part.text}</span>
                  ),
                )}
                ”
              </p>
            </div>
          )}
        </>
      )}
      <div className={cn('flex flex-wrap items-center gap-[8px]', natural || many ? 'mt-[10.7px]' : 'mt-[16px]')}>
        {onRetry && (
          <OutlinePill onClick={onRetry} icon={<RetryIcon size={17} strokeWidth={2.6} />} className="w-[140.7px] px-0">
            {t.conversation.sayItAgain}
          </OutlinePill>
        )}
        {!many && <ListenPill text={full || fix.better} speechId={`fix:${reply.turnId}:${reply.attempt}`} onListen={onListen} />}
      </div>
    </section>
  );
});

/** "Listen" as a labelled pill (the speaker store plays Bulbul's voice, else the browser's). */
export function ListenPill({ text, speechId, onListen }: { text: string; speechId: string; onListen?: () => void }) {
  const speak = useSpeech((s) => s.speak);
  return (
    <OutlinePill onClick={onListen ?? (() => speak(text, speechId))} icon={<SpeakerIcon size={17} strokeWidth={2.4} />} className="w-[100.8px] px-0">
      {t.conversation.listenLabel}
    </OutlinePill>
  );
}
