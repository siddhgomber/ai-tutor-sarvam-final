import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '@/i18n';
import type { Reply } from '@/types/tutor';
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from '@/components/ui/Icons';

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
  const [open, setOpen] = useState(true);
  const latest = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (used > 0) {
      setOpen(true);
      latest.current?.focus({ preventScroll: false });
    }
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

      {(used > 0 || left > 0) && (
        <div className="mt-[12px] flex flex-col gap-[6px] rounded-[16px] bg-aqua px-[14px] py-[12px]">
          {used === 0 ? (
            <HintLink onClick={onHint} busy={busy} down>
              {t.conversation.openHint}
            </HintLink>
          ) : (
            <HintLink onClick={() => setOpen((v) => !v)} expanded={open} down={!open}>
              {open ? t.conversation.hideHint : t.conversation.openHint}
            </HintLink>
          )}
          {used > 0 && open && (
            <ol aria-label={t.conversation.hintsLabel} className="flex list-none flex-col pl-[12px] text-[14px] leading-[20px] font-semibold text-ink">
              {hints.map((hint, i) => {
                const answer = i + 1 === MAX_HINTS;
                return (
                  <li key={i} ref={i === used - 1 ? latest : undefined} tabIndex={-1} className="flex animate-rise gap-[8px] rounded-[4px]">
                    <span aria-hidden="true">•</span>
                    <span>
                      {answer ? (
                        <b className="font-extrabold">
                          {t.conversation.answerHint}: “{hint}”
                        </b>
                      ) : (
                        <>
                          <span className="sr-only">{t.conversation.hintN(i + 1)}: </span>
                          {hint}
                        </>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          {used > 0 && open && (
            left > 0 ? (
              <div className="flex flex-wrap items-center gap-x-[10px]">
                <HintLink onClick={onHint} busy={busy} down>
                  {t.conversation.showHint(used + 1)}
                </HintLink>
                <span className="text-[14px] leading-5 text-ink-2">{t.conversation.hintsLeft(left)}</span>
              </div>
            ) : (
              <p className="text-[14px] leading-5 text-ink-2">{t.conversation.noMoreHints}</p>
            )
          )}
          {used === 0 && <p className="text-[14px] leading-5 text-ink-2">{t.conversation.hintsLeft(left)}</p>}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-[13.5px] font-semibold text-stop">
          {error}
        </p>
      )}
    </section>
  );
});

/** A link-style button in the hint panel (Figma "open the hint ▾"), with a 44px touch target. */
function HintLink({ onClick, busy = false, down, expanded, children }: { onClick: () => void; busy?: boolean; down: boolean; expanded?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-expanded={expanded}
      className="-my-[12px] -ml-[4px] inline-flex min-h-[44px] items-center gap-[6px] self-start rounded-full pr-[8px] pl-[4px] text-left text-[15px] leading-[20px] font-bold text-action hover:underline disabled:opacity-60"
    >
      {children}
      {down ? <ChevronDownIcon size={16} strokeWidth={2.6} /> : <ChevronUpIcon size={16} strokeWidth={2.6} />}
    </button>
  );
}
