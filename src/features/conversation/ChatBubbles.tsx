import { memo, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import { changeAnchor, closestSentence, closestSpan, condenseDiff, diffWords } from '@/lib/wordDiff';
import { groupSlips, slipsOf, type SlipView } from '@/lib/slips';
import type { Character, GrammarFix, Reply } from '@/types/tutor';
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, PencilIcon, RetryIcon, SpeakerIcon } from '@/components/ui/Icons';
import { SaveLineButton } from '@/components/ui/SaveLineButton';
import { SpeakerButton } from '@/components/ui/SpeakerButton';
import { Face } from './Portrait';
import { useSpeech } from '@/lib/speech';

/** The slip inside her words: red, wavy-underlined, on a soft red wash (the colour isn't the only cue). */
const SLIP = 'bg-transparent font-bold text-slip underline decoration-slip/50 decoration-dotted decoration-[1.5px] underline-offset-[5px]';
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
}: {
  transcript: string;
  fix: GrammarFix;
  tip?: string | null;
  compact?: boolean;
  /** In a list of several fixes: show just a few words around each change (the full line is spoken). */
  condensed?: boolean;
  /** False: just "Try" (her words are right above, with the slip marked). */
  showSaid?: boolean;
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
    <div className={cn('flex flex-col', compact ? 'gap-1' : 'gap-1.5')}>
      {showSaid && (
      <p className={cn('leading-snug text-ink-2', compact ? 'text-[13.5px]' : 'text-[14.5px]')}>
        <span className="mr-1.5 text-[11.5px] font-extrabold tracking-wide text-ink-2 uppercase">{t.conversation.youSaidLabel}</span>{' '}
        {diff.said.map((part, i) =>
          part.changed ? (
            <span key={i} className={UNDERLINE}>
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
      <p className={cn('leading-snug font-bold text-ink', compact ? 'text-[15px]' : 'text-[19px]')}>
        <span className="mr-1.5 text-[11.5px] font-extrabold tracking-wide text-action uppercase">{t.conversation.tryLabel}</span>{' '}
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
        <p className={cn('leading-5 text-ink', compact ? 'text-[13px]' : 'text-[14px]')}>
          <b className="text-action">{t.conversation.tip}:</b> {tip}
        </p>
      )}
    </div>
  );
}

function ParentAvatar({ character }: { character: Character }) {
  return <Face character={character} className="mt-[22px] size-10 shrink-0 overflow-hidden rounded-[10px]" />;
}

/** The parent's line: her name, a little face, the words, and a speaker to hear it again. */
export const ParentBubble = memo(function ParentBubble({
  character,
  text,
  speechId,
  showSpeaker = true,
}: {
  character: Character;
  text: string;
  speechId: string;
  showSpeaker?: boolean;
}) {
  return (
    <li className="flex animate-rise items-start gap-2.5 pr-2">
      <ParentAvatar character={character} />
      <div className="min-w-0 flex-1">
        <p className="mb-1 text-[13px] leading-[18px] font-semibold text-ink-2" aria-hidden="true">
          {character.name}
        </p>
        <div className="flex items-start gap-2 rounded-[14px] border border-bubble-line bg-aqua py-3 pr-3 pl-4">
          <p className="flex-1 text-[17px] leading-[25px]">
            <span className="sr-only">{character.name}: </span>
            {text}
          </p>
          {showSpeaker && <SpeakerButton text={text} speechId={speechId} size="sm" className="mt-0.5" />}
        </div>
      </div>
    </li>
  );
});

/** Her words in a soft blue bubble, each slip in bold red. */
function MyWords({ reply }: { reply: Reply }) {
  const slips = slipsOf(reply.feedback);
  return (
    <div className="max-w-full rounded-[18px] bg-me px-4 py-3">
      <p className="text-[17px] leading-[25px]">
        <span className="sr-only">{t.conversation.you}: </span>
        <HighlightedText text={reply.transcript} phrases={slips.map((s) => s.wrong)} improved={reply.improved ?? []} />
      </p>
    </div>
  );
}

/** The fix(es) for one reply, as in the transcript: "1 fix · Tense", Try, Tip. */
export function FixCard({ reply, onClose, id }: { reply: Reply; onClose?: () => void; id?: string }) {
  const slips = slipsOf(reply.feedback);
  const only = slips.length === 1 ? slips[0] : undefined;
  return (
    <div id={id} className="w-full rounded-[18px] border-2 border-slip/30 bg-surface px-4 pt-3 pb-3.5">
      <div className="flex items-center gap-2">
        <p className="text-[16px] font-bold">{slips.length === 1 ? '1 fix' : t.conversation.slipCount(slips.length)}</p>
        {only && <CategoryBadge category={only.category} />}
        {onClose && (
          <button type="button" onClick={onClose} aria-label={t.conversation.dismiss} className="-mr-1.5 ml-auto inline-flex size-9 items-center justify-center rounded-full text-ink-2 hover:bg-mist">
            <ChevronUpIcon size={18} />
          </button>
        )}
      </div>
      <div className="mt-1.5">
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
  onSayAgain,
  defaultOpen = false,
}: {
  reply: Reply;
  /** False: her words only (the live card is showing the verdict, or the first chat, which is never marked). */
  showCorrection?: boolean;
  /** The reply she just gave: offer to say it again if ELSA heard it wrong. */
  onSayAgain?: () => void;
  defaultOpen?: boolean;
}) {
  const slips = slipsOf(reply.feedback);
  const [open, setOpen] = useState(defaultOpen);
  const fixId = useId();
  const first = slips[0];
  const label = slips.length === 1 && first ? (t.conversation.categories[first.category ?? 'grammar'] ?? t.conversation.categories.grammar ?? '') : t.conversation.tapToSee;
  return (
    <li className="flex animate-rise flex-col items-end gap-1.5 pl-12">
      <MyWords reply={reply} />
      {onSayAgain && (
        <button type="button" onClick={onSayAgain} className="inline-flex items-center gap-1.5 rounded-full px-1 text-[14px] font-semibold text-action hover:underline">
          <PencilIcon size={14} />
          {t.conversation.notWhatISaid}
        </button>
      )}
      {showCorrection && <YouFixed words={reply.improved ?? []} className="pr-1" />}
      {!showCorrection ? null : slips.length ? (
        open ? (
          <FixCard reply={reply} id={fixId} onClose={() => setOpen(false)} />
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={false}
            aria-controls={fixId}
            className="inline-flex items-center gap-1.5 rounded-full bg-danger-wash px-3 py-1 text-[13.5px] font-bold text-slip hover:brightness-95"
          >
            <PencilIcon size={13} />
            {t.conversation.fixChip(slips.length, slips.length === 1 ? label.toUpperCase() : t.conversation.tapToSee)}
            <ChevronDownIcon size={15} />
          </button>
        )
      ) : (
        <p className="flex items-center gap-1.5 pr-1 text-[14.5px] font-bold text-ok">
          <CheckIcon size={15} strokeWidth={3} />
          {t.conversation.wellSaid.replace('!', '')}
        </p>
      )}
    </li>
  );
});

/** While she speaks: Gemini's live transcript of her words, growing as she talks, with a cursor. */
export function LiveBubble({ text, active }: { text: string; active: boolean }) {
  return (
    <li className="flex flex-col items-end pl-12">
      <div className="max-w-full rounded-[18px] bg-me px-4 py-3">
        <p className="text-[17px] leading-[25px] text-ink">
          <span className="sr-only">{t.conversation.liveYou}: </span>
          {text}
          {active && <span className="ml-0.5 inline-block h-[19px] w-[2px] translate-y-[3px] animate-pulse rounded bg-action" aria-hidden="true" />}
          {active && !text && <span className="sr-only">{t.conversation.listeningDots}</span>}
        </p>
      </div>
    </li>
  );
}

function OutlinePill({ onClick, icon, children, disabled }: { onClick: () => void; icon: ReactNode; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-11 items-center gap-2 rounded-full border-2 border-action bg-surface px-4 text-[16px] font-bold text-action hover:bg-sky/50 disabled:opacity-50"
    >
      {icon}
      {children}
    </button>
  );
}

/**
 * The verdict on the reply she just gave, under her words: a grammar fix (what she did well, then
 * "Try" with the new words in green, a tip, Say it again / Listen) or "Well said!".
 */
export const CorrectionCard = memo(function CorrectionCard({
  reply,
  momentId,
  onRetry,
  onListen,
}: {
  reply: Reply;
  momentId?: string;
  onRetry: () => void;
  /** Plays the better sentence (defaults to the speaker store). */
  onListen?: () => void;
}) {
  const { fix, positives, corrected } = reply.feedback;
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
      <SaveLineButton text={text} momentId={momentId} size="sm" />
    </span>
  );
  const ticks = (
    <ul className="space-y-1">
      {positives.map((p) => (
        <li key={p} className="flex items-start gap-2 text-[15px] leading-5 font-semibold text-ok">
          <CheckIcon size={15} strokeWidth={3} className="mt-0.5 shrink-0" />
          {p}
        </li>
      ))}
    </ul>
  );

  if (!fix) {
    return (
      <section ref={card} tabIndex={-1} aria-label={t.conversation.wellSaidTitle} className="animate-rise rounded-[22px] border-2 border-ok-dot/40 bg-surface px-4 pt-3.5 pb-4">
        <div className="flex items-center gap-3">
          <span className="flex size-12 shrink-0 animate-pop items-center justify-center rounded-full bg-ok-bg text-ok" aria-hidden="true">
            <CheckIcon size={26} strokeWidth={3} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[22px] leading-7 font-bold text-ok">{t.conversation.wellSaidTitle}</h2>
            <p className="text-[14.5px] leading-5 text-ink-2">{t.conversation.noFixesNeeded}</p>
          </div>
        </div>
        <YouFixed words={reply.improved ?? []} className="mt-2" />
        {positives.length > 0 && <div className="mt-2.5">{ticks}</div>}
        <div className="mt-3.5">
          <OutlinePill onClick={onRetry} icon={<RetryIcon size={18} />}>
            {t.conversation.sayItAgain}
          </OutlinePill>
        </div>
      </section>
    );
  }

  return (
    <section ref={card} tabIndex={-1} aria-label={t.conversation.grammarFix} className="animate-rise rounded-[22px] border-2 border-slip/30 bg-surface px-4 pt-3.5 pb-4">
      <div className="flex items-center gap-2">
        <h2 className="text-[18px] font-bold">{many ? t.conversation.grammarFixes(slips.length) : t.conversation.grammarFix}</h2>
        {!many && <CategoryBadge category={only?.category} />}
      </div>
      <YouFixed words={reply.improved ?? []} className="mt-1.5" />
      {positives.length > 0 && <div className="mt-1.5">{ticks}</div>}
      <div className={cn('mt-2.5', many && 'max-h-[40vh] overflow-y-auto overscroll-contain')} tabIndex={many ? 0 : undefined} role={many ? 'group' : undefined} aria-label={many ? t.conversation.slipCount(slips.length) : undefined}>
        {many ? (
          <SlipList transcript={reply.transcript} slips={slips} corrected={corrected} actions={lineActions} />
        ) : (
          only && <SaidTry transcript={reply.transcript} fix={only} tip={only.tip} showSaid={false} />
        )}
      </div>
      <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line pt-3.5">
        <OutlinePill onClick={onRetry} icon={<RetryIcon size={18} />}>
          {t.conversation.sayItAgain}
        </OutlinePill>
        {!many && (
          <>
            <ListenPill text={fix.better} speechId={`fix:${reply.turnId}:${reply.attempt}`} onListen={onListen} />
            <SaveLineButton text={fix.better} momentId={momentId} className="ml-auto" />
          </>
        )}
      </div>
    </section>
  );
});

/** "Listen" as a labelled pill (the speaker store plays Gemini's voice, else the browser's). */
export function ListenPill({ text, speechId, onListen }: { text: string; speechId: string; onListen?: () => void }) {
  const speak = useSpeech((s) => s.speak);
  return (
    <OutlinePill onClick={onListen ?? (() => speak(text, speechId))} icon={<SpeakerIcon size={18} />}>
      {t.conversation.listenLabel}
    </OutlinePill>
  );
}
