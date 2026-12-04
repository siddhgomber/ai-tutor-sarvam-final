import { memo, useEffect, useRef } from 'react';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import type { Reply } from '@/types/tutor';
import { BulbIcon, CheckIcon } from '@/components/ui/Icons';

const MAX_HINTS = 4;

/**
 * After a reply with a grammar slip: a text reprompt ("Almost! Have another go…"), how many small
 * things to fix, and hints she can reveal one tap at a time (1 vague → 3 more helpful, 4 the answer).
 * Nothing here is spoken, and the corrections themselves stay hidden: she finds them with the hints.
 */
export const RetryCard = memo(function RetryCard({
  reply,
  hints,
  hintsAvailable,
  onHint,
  busy = false,
  error = null,
}: {
  reply: Reply;
  /** The hints she has revealed on this line, in order (the 4th is the answer). */
  hints: string[];
  /** How many she may reveal on this line (from her hidden RESPONSELEVEL). */
  hintsAvailable: number;
  onHint: () => void;
  busy?: boolean;
  error?: string | null;
}) {
  const used = hints.length;
  const left = Math.max(0, Math.min(MAX_HINTS, hintsAvailable) - used);
  const mistakes = reply.mistakesCount ?? 1;
  const triesLeft = reply.triesLeft ?? 0;
  // Keyboard and screen-reader users land on the reprompt for each new try (the mic she just used
  // has nothing more to say; the next control after the card is the mic again).
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!card.current?.contains(document.activeElement)) card.current?.focus({ preventScroll: true });
  }, []);
  const latest = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (used > 0) latest.current?.focus({ preventScroll: false });
  }, [used]);

  return (
    <section
      ref={card}
      tabIndex={-1}
      aria-label={t.conversation.tryAgainTitle}
      className="animate-rise rounded-[18px] border-[1.5px] border-slip-line bg-surface pt-[12.5px] pr-[21.5px] pb-[13px] pl-[17.7px]"
    >
      <h2 className="text-[17.1px] leading-6 font-bold">{reply.reprompt ?? t.conversation.tryAgainTitle}</h2>
      <p className="mt-[2px] text-[14px] leading-5 text-ink-2">
        {t.conversation.toFix(mistakes)} {triesLeft > 0 && t.conversation.triesLeft(triesLeft)}
      </p>
      {reply.feedback.positives.length > 0 && (
        <ul className="mt-[8.3px] space-y-1">
          {reply.feedback.positives.slice(0, 1).map((p) => (
            <li key={p} className="flex items-start gap-[7px] text-[14px] leading-5 font-bold text-ok-strong">
              <CheckIcon size={15} strokeWidth={3} className="mt-[2.5px] shrink-0" />
              {p}
            </li>
          ))}
        </ul>
      )}

      {used > 0 && (
        <ol aria-label={t.conversation.hintsLabel} className="mt-[10px] flex flex-col gap-[8px]">
          {hints.map((hint, i) => {
            const answer = i + 1 === MAX_HINTS;
            return (
              <li
                key={i}
                ref={i === used - 1 ? latest : undefined}
                tabIndex={-1}
                className="animate-rise rounded-[14px] bg-aqua px-[13.7px] pt-[8.4px] pb-[9.5px]"
              >
                <p className="text-[12.3px] leading-4 font-semibold tracking-[0.03em] text-ink-2 uppercase">
                  {answer ? t.conversation.answerHint : t.conversation.hintN(i + 1)}
                </p>
                <p className={cn('mt-[2px] text-ink', answer ? 'text-[16.4px] leading-[23.1px] font-bold' : 'text-[15.5px] leading-[22px]')}>
                  {answer ? `“${hint}”` : hint}
                </p>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-[12px] flex flex-wrap items-center gap-x-[12px] gap-y-[6px]">
        {left > 0 ? (
          <>
            <button
              type="button"
              onClick={onHint}
              disabled={busy}
              aria-busy={busy}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border-2 border-action bg-surface px-4 text-[16px] font-bold text-action hover:bg-sky/50 disabled:opacity-60"
            >
              <BulbIcon size={18} />
              {t.conversation.showHint(used + 1)}
            </button>
            <span className="text-[14px] leading-5 text-ink-2">{t.conversation.hintsLeft(left)}</span>
          </>
        ) : (
          used > 0 && <p className="text-[14px] leading-5 text-ink-2">{t.conversation.noMoreHints}</p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-[13.5px] font-semibold text-stop">
          {error}
        </p>
      )}
    </section>
  );
});
