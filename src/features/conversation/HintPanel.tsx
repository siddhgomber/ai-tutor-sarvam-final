import { memo, useState } from 'react';
import { t } from '@/i18n';
import type { Hint } from '@/types/tutor';
import { BulbIcon } from '@/components/ui/Icons';
import { startersOf } from '@/lib/starters';

/**
 * "You could start with": a few starter chips, so she builds the reply in her own words. On a redo
 * the chips stay folded until she asks for them.
 */
export const HintPanel = memo(function HintPanel({ hint, redo = false }: { hint: Hint; redo?: boolean }) {
  const [asked, setAsked] = useState(!redo);
  const options = hint.kind === 'starters' ? hint.options : (hint.starters ?? startersOf(hint.text));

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
    </section>
  );
});
