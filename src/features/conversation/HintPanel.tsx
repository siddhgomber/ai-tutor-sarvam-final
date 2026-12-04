import { memo, useId, useState } from 'react';
import { t } from '@/i18n';
import type { Hint } from '@/types/tutor';
import { ChevronDownIcon, ChevronUpIcon } from '@/components/ui/Icons';
import { startersOf } from '@/lib/starters';

/**
 * The hint (Figma "Hint"): folded by default ("open the hint"); opened, it shows a few starters so she
 * builds the reply in her own words. There is no full answer here.
 */
export const HintPanel = memo(function HintPanel({ hint }: { hint: Hint }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const options = hint.kind === 'starters' ? hint.options : (hint.starters ?? startersOf(hint.text));

  return (
    <section aria-label={t.conversation.hintLabel} className="flex w-full flex-col gap-[6px] rounded-[16px] bg-aqua px-[14px] py-[12px]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        className="-my-[12px] -ml-[4px] inline-flex min-h-[44px] items-center gap-[6px] self-start rounded-full pl-[4px] pr-[8px] text-left text-[15px] leading-[20px] font-bold text-action hover:underline"
      >
        {open ? t.conversation.hideHint : t.conversation.openHint}
        {open ? <ChevronUpIcon size={16} strokeWidth={2.6} /> : <ChevronDownIcon size={16} strokeWidth={2.6} />}
      </button>
      {open && (
        <div id={id} className="flex flex-col gap-[6px] pt-[1px]">
          <h2 className="text-[14px] leading-[19px] font-bold text-ink-2">{t.conversation.youCouldStartWith}</h2>
          <ul className="flex list-none flex-col pl-[12px] text-[14px] leading-[20px] font-semibold text-ink">
            {options.map((option) => (
              <li key={option} className="flex gap-[8px]">
                <span aria-hidden="true">•</span>
                <span>{option}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
});
