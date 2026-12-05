import { memo, useId, useState } from 'react';
import { t } from '@/i18n';
import type { Hint } from '@/types/tutor';
import { ChevronDownIcon, ChevronUpIcon } from '@/components/ui/Icons';
import { startersOf } from '@/lib/starters';

/**
 * The hint (Figma "Hint"), before she replies: folded by default ("open the hint"); opened, it shows a
 * few starters so she builds the reply in her own words. There is no full answer here. Large, black text
 * so it is easy to read at a glance.
 */
export const HintPanel = memo(function HintPanel({ hint }: { hint: Hint }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const options = hint.kind === 'starters' ? hint.options : (hint.starters ?? startersOf(hint.text));

  return (
    <section aria-label={t.conversation.hintLabel} className="flex w-full flex-col gap-[8px] rounded-[16px] bg-aqua px-[16px] py-[13px]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        className="-my-[11px] -ml-[4px] inline-flex min-h-[44px] items-center gap-[7px] self-start rounded-full pl-[4px] pr-[8px] text-left text-[17px] leading-[22px] font-extrabold text-ink underline decoration-2 underline-offset-[3px] hover:decoration-action"
      >
        {open ? t.conversation.hideHint : t.conversation.openHint}
        {open ? <ChevronUpIcon size={18} strokeWidth={2.8} /> : <ChevronDownIcon size={18} strokeWidth={2.8} />}
      </button>
      {open && (
        <div id={id} className="flex flex-col gap-[7px] pt-[2px]">
          <h2 className="text-[16px] leading-[22px] font-bold text-ink">{t.conversation.youCouldStartWith}</h2>
          <ul className="flex list-none flex-col gap-[4px] pl-[10px] text-[17px] leading-[24px] font-bold text-ink">
            {options.map((option) => (
              <li key={option} className="flex gap-[9px]">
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
