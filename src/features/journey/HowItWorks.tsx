import { useRef, useState, type ReactNode } from 'react';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import { MicIcon } from '@/components/ui/Icons';

/**
 * "How ELSA works" (day 0 only): three swipeable cards — hear the parent, reply out loud, get one
 * tip — with dots under them. Plain horizontal scroll with snap points, so it works with touch,
 * trackpad and keyboard (each card is focusable).
 */
export function HowItWorks() {
  const steps = t.journey.how;
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const card = el.firstElementChild as HTMLElement | null;
    const step = card ? card.offsetWidth + 15 : el.clientWidth;
    setActive(Math.max(0, Math.min(steps.length - 1, Math.round(el.scrollLeft / step))));
  };

  return (
    <section aria-labelledby="how-title" className="mt-[16.9px]">
      <h2 id="how-title" className="mx-4 text-[19.1px] leading-7 font-extrabold">
        {t.journey.howTitle}
      </h2>
      {/* A scrolling strip must take keyboard focus so arrow keys can move it (WCAG 2.1.1). */}
      <div
        ref={scroller}
        onScroll={onScroll}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll region needs keyboard focus
        tabIndex={0}
        role="region"
        aria-label={t.journey.howTitle}
        className="mt-[9px] flex snap-x snap-mandatory scroll-px-4 gap-[15px] overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {steps.map((s, i) => (
          <article
            key={s.title}
            aria-label={t.journey.howLabel(i + 1, steps.length)}
            className="w-[302px] shrink-0 snap-start rounded-[18px] border border-edge bg-surface p-[12.5px] pb-[14px]"
          >
            <Panel index={i} line={s.line} />
            <h3 className="mt-[10.1px] -ml-[1.5px] flex items-center gap-[9px] text-[15.4px] leading-[22px] font-extrabold">
              <span className="flex size-[21.5px] shrink-0 items-center justify-center rounded-full bg-action text-[12px] leading-none font-extrabold text-white" aria-hidden="true">
                {i + 1}
              </span>
              {s.title}
            </h3>
            <p className="mt-[10.4px] pl-[29px] text-[13.1px] leading-[18.8px] text-ink-2">{s.body}</p>
          </article>
        ))}
      </div>
      <div className="mx-4 mt-[13px] flex items-center gap-[5px]" aria-hidden="true">
        {steps.map((s, i) => (
          <span key={s.title} className={cn('h-[6.5px] rounded-full transition-all', i === active ? 'w-[20px] bg-action' : 'w-[6.5px] bg-bar-off')} />
        ))}
      </div>
    </section>
  );
}

const PANELS = ['#ffefd8', '#e5ecff', '#e3f6e9'];

function Panel({ index, line }: { index: number; line: string }) {
  let lead: ReactNode;
  if (index === 0) lead = <MotherAvatar />;
  else if (index === 1)
    lead = (
      <span className="flex size-[48px] shrink-0 items-center justify-center rounded-full bg-action text-white shadow-[0_0_0_8px_rgb(0_62_236/0.1)]">
        <MicIcon size={20} />
      </span>
    );
  else
    lead = (
      <span className="flex size-[40px] shrink-0 items-center justify-center rounded-full bg-[#ff9503] text-white">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      </span>
    );
  return (
    <div className="flex h-[112px] items-center gap-[9px] rounded-[14px] pl-[10px] pr-3" style={{ background: PANELS[index] }}>
      {lead}
      <p
        className={cn(
          'rounded-[11px] border px-[11px] pt-[7px] pb-[9px] text-[13.1px] leading-[18px] font-bold shadow-[0_3px_8px_rgb(30_45_80/0.1)]',
          index === 1 ? 'border-aqua-line bg-me' : 'border-aqua-line bg-aqua',
        )}
      >
        {index === 0 && <Bars />}
        {line}
      </p>
    </div>
  );
}

/** The purple "speaking" bars above the parent's line. */
function Bars() {
  return (
    <svg width="22" height="14" viewBox="0 0 22 14" className="mb-[4px] block text-speaking" aria-hidden="true">
      {[
        [1, 4],
        [5.5, 8],
        [10, 14],
        [14.5, 8],
        [19, 4],
      ].map(([x, h]) => (
        <rect key={x} x={x} y={(14 - (h ?? 0)) / 2} width="2.2" height={h} rx="1.1" fill="currentColor" />
      ))}
    </svg>
  );
}

/** A small round illustration of Ria's mother. */
function MotherAvatar() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" className="shrink-0" aria-hidden="true">
      <circle cx="20" cy="20" r="20" fill="#fde2c2" />
      <path d="M8.5 37.5c1.5-6.5 6-9.5 11.5-9.5s10 3 11.5 9.5A19.9 19.9 0 0 1 20 40a19.9 19.9 0 0 1-11.5-2.5Z" fill="#1d9c8a" />
      <rect x="17" y="23" width="6" height="6" rx="2" fill="#8a4f2c" />
      <ellipse cx="20" cy="18.5" rx="7.2" ry="8.2" fill="#a0613a" />
      <path d="M12.6 18.2c-.4-6 3-9.7 7.4-9.7s7.8 3.7 7.4 9.7c-1.6-2.8-4.2-4.9-7.4-4.9s-5.8 2.1-7.4 4.9Z" fill="#2b1810" />
    </svg>
  );
}
