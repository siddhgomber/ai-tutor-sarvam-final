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
  const options = hint.kind === 'starters' ? hint.options : (hint.starters ?? startersOf(hint.text));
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
    <section aria-label={t.conversation.hintLabel} className="rounded-[18px] bg-aqua px-[13.7px] pt-[11px] pb-[13.5px]">
      <h2 className="text-[14.3px] leading-6 font-semibold text-ink-2">{t.conversation.youCouldStartWith}</h2>
      <ul className="mt-[6.5px] flex flex-wrap gap-[8.2px]">
        {options.map((option) => (
          <li key={option} className="flex h-[35.4px] items-center rounded-[10px] bg-surface px-[11.6px] text-[16px] font-bold">
            {option}
          </li>
        ))}
      </ul>
      {answer &&
        (full ? (
          <div id={answerId} className="mt-[10px] border-t border-aqua-line pt-[10.9px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.3px] leading-4 font-semibold tracking-[0.03em] text-ink-2 uppercase">{t.conversation.fullAnswer}</p>
              <button type="button" onClick={() => toggle(false)} aria-expanded={true} aria-controls={answerId} className="inline-flex items-center gap-[6px] rounded-full text-[15.3px] font-bold text-action hover:underline">
                {t.conversation.hideFullAnswer}
                <ChevronUpIcon size={15} strokeWidth={2.6} />
              </button>
            </div>
            <p className="mt-[0.5px] text-[16.4px] leading-[23.1px] font-bold text-ink">“{answer}”</p>
            <span className="sr-only">
              <SpeakerButton text={answer} speechId={`hint:${turnId}`} size="sm" />
              <SaveLineButton text={answer} size="sm" />
            </span>
          </div>
        ) : (
          <button type="button" onClick={() => toggle(true)} aria-expanded={false} className="mt-[8.4px] inline-flex items-center gap-[9px] rounded-full text-[15.3px] leading-6 font-bold text-action hover:underline">
            {t.conversation.showFullAnswer}
            <ChevronDownIcon size={15} strokeWidth={2.6} />
          </button>
        ))}
    </section>
  );
});
