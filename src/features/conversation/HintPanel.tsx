import { memo, useId, useState } from 'react';
import { t } from '@/i18n';
import type { Hint } from '@/types/tutor';
import { BulbIcon, ChevronDownIcon, ChevronUpIcon } from '@/components/ui/Icons';
import { SaveLineButton } from '@/components/ui/SaveLineButton';
import { SpeakerButton } from '@/components/ui/SpeakerButton';
import { startersOf } from '@/lib/starters';

/**
 * "You could start with" a few starter chips, and the full answer behind "Show a full answer"
 * (so she tries her own words first). On a redo the hint stays folded until she asks for it.
 */
export const HintPanel = memo(function HintPanel({
  hint,
  turnId,
  redo = false,
  onReveal,
}: {
  hint: Hint;
  turnId: string;
  redo?: boolean;
  /** Called when she opens (true) or hides (false) the full answer. */
  onReveal?: (open: boolean) => void;
}) {
  const [asked, setAsked] = useState(!redo);
  const [full, setFull] = useState(false);
  const answerId = useId();
  const options = hint.kind === 'starters' ? hint.options : startersOf(hint.text);
  const answer = hint.kind === 'sentence' ? hint.text : null;

  if (!asked) {
    return (
      <section aria-label={t.conversation.hintLabel} className="flex items-center gap-3 rounded-card bg-aqua px-4 py-3">
        <p className="flex-1 text-[15.5px] leading-[22px] text-ink-2">{t.conversation.redoHintsHidden}</p>
        <button
          type="button"
          onClick={() => setAsked(true)}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border-2 border-action bg-surface px-4 text-[16px] font-bold text-action hover:bg-sky/50"
        >
          <BulbIcon size={18} />
          {t.conversation.needHint}
        </button>
      </section>
    );
  }

  const toggle = (open: boolean) => {
    setFull(open);
    onReveal?.(open);
  };

  return (
    <section aria-label={t.conversation.hintLabel} className="rounded-card bg-aqua px-4 pt-3 pb-3">
      <h2 className="text-[15.5px] font-semibold text-ink-2">{t.conversation.youCouldStartWith}</h2>
      <ul className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <li key={option} className="rounded-xl bg-surface px-3 py-2 text-[16.5px] font-semibold">
            {option}
          </li>
        ))}
      </ul>
      {answer &&
        (full ? (
          <div id={answerId} className="mt-3 rounded-[14px] bg-surface px-3.5 pt-2.5 pb-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-bold tracking-wide text-ink-2 uppercase">{t.conversation.fullAnswer}</p>
              <button type="button" onClick={() => toggle(false)} aria-expanded={true} aria-controls={answerId} className="inline-flex items-center gap-1 rounded-full text-[15px] font-bold text-action hover:underline">
                {t.conversation.hideFullAnswer}
                <ChevronUpIcon size={16} />
              </button>
            </div>
            <div className="mt-1 flex items-start gap-2">
              <p className="flex-1 text-[16.5px] leading-6">{answer}</p>
              <span className="flex shrink-0 gap-1.5">
                <SpeakerButton text={answer} speechId={`hint:${turnId}`} size="sm" />
                <SaveLineButton text={answer} size="sm" />
              </span>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => toggle(true)} aria-expanded={false} className="mt-2.5 inline-flex items-center gap-1 rounded-full text-[16px] font-bold text-action hover:underline">
            {t.conversation.showFullAnswer}
            <ChevronDownIcon size={17} />
          </button>
        ))}
    </section>
  );
});
