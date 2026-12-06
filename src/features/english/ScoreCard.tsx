import { useId } from 'react';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import type { EnglishScore, TestStatus } from '@/types/tutor';
import { ButtonLink } from '@/components/ui/Button';

/** A score change as a small badge: green when up, red when down, grey when the same (never colour alone). */
export function ChangeBadge({ change, label, a11y, className }: { change: number; label: string; a11y: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-[28px] shrink-0 items-center gap-[5px] rounded-full px-[10px] text-[14px] leading-5 font-bold whitespace-nowrap',
        change > 0 ? 'bg-ok-wash text-ok-strong' : change < 0 ? 'bg-danger-wash text-danger-ink' : 'bg-panel text-ink-2',
        className,
      )}
    >
      {change !== 0 && <span aria-hidden="true">{change > 0 ? '▲' : '▼'}</span>}
      <span aria-hidden="true">{label}</span>
      <span className="sr-only">{a11y}</span>
    </span>
  );
}

/**
 * Her English score on Progress: the number out of 100 and what it means, the difference since her
 * English check (green up, red down), a bar with her starting point, and her last conversations.
 */
export function ScoreCard({ english }: { english: EnglishScore }) {
  const id = useId();
  const band = t.english.bands[english.band];
  const at = (n: number) => `${((Math.max(10, Math.min(100, n)) - 10) / 90) * 100}%`;
  return (
    <section aria-labelledby={id} className="rounded-[22px] border-[1.5px] border-edge bg-surface px-[18px] pt-[15px] pb-[14px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id} className="text-[15px] leading-5 font-bold text-ink-2">
            {t.english.scoreHeading}
          </h2>
          <p className="mt-[2px] flex items-baseline gap-[4px]">
            <span className="text-[44px] leading-[48px] font-extrabold text-ink">{english.score}</span>
            <span className="text-[17px] font-bold text-ink-2">{t.english.outOf}</span>
          </p>
          <p className="text-[16px] leading-6 font-bold text-ink">{band.label}</p>
        </div>
        <ChangeBadge change={english.change} label={t.english.since(english.change)} a11y={t.english.sinceA11y(english.change)} className="mt-[2px]" />
      </div>
      <p className="mt-[3px] text-[14px] leading-5 text-ink-2">{band.note}</p>

      {/* 10 … 100, filled to her score, with a mark where her check put her. */}
      <div role="img" aria-label={t.english.barLabel(english.score, english.start)} className="relative mt-[13px] h-[10px] rounded-full bg-bar-off">
        <span className={cn('absolute inset-y-0 left-0 rounded-full', english.change < 0 ? 'bg-danger-ink' : 'bg-ok-strong')} style={{ width: at(english.score) }} />
        <span className="absolute -top-[4px] h-[18px] w-[3px] -translate-x-1/2 rounded-full bg-ink" style={{ left: at(english.start) }} />
      </div>
      <p className="mt-[7px] text-[13.5px] leading-5 font-semibold text-ink-2">{t.english.startedAt(english.start)}</p>

      {english.recent.length > 0 && (
        <>
          <h3 className="mt-[12px] text-[14.5px] leading-5 font-bold text-ink">{t.english.recentHeading}</h3>
          <ul className="mt-[5px] flex flex-col divide-y divide-edge">
            {english.recent.slice(0, 5).map((r) => (
              <li key={r.at} className="flex items-center justify-between gap-3 py-[6px]">
                <span className="min-w-0 text-[14px] leading-5 text-ink">{r.momentTitle ?? t.english.aConversation}</span>
                <ChangeBadge change={r.change} label={t.english.change(r.change)} a11y={t.english.changeA11y(r.change)} className="h-[24px] px-[8px] text-[13.5px]" />
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-[9px] text-[13px] leading-[18px] text-ink-2">{t.english.howItMoves}</p>
    </section>
  );
}

/** Before her English check: an invitation to take it (or carry on with it). */
export function ScoreInvite({ status, className }: { status: TestStatus; className?: string }) {
  return (
    <section className={cn('rounded-[18px] border-[1.5px] border-action bg-surface px-[16px] py-[14px]', className)}>
      <h2 className="text-[17px] leading-6 font-extrabold text-ink">{t.english.inviteTitle}</h2>
      <p className="mt-[2px] text-[14px] leading-5 text-ink-2">{t.english.inviteBody}</p>
      <ButtonLink to="/english-test" block className="mt-[10px] h-[44px] text-[16px] font-bold">
        {status === 'active' ? t.english.inviteResume : t.english.inviteStart}
      </ButtonLink>
    </section>
  );
}
