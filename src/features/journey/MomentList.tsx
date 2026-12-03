import { memo } from 'react';
import { Link } from 'react-router';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import type { MomentProgress } from '@/types/tutor';
import { ButtonLink } from '@/components/ui/Button';
import { ChevronRightIcon } from '@/components/ui/Icons';
import { MomentIcon } from './MomentIcon';
import { buildMomentRows, type MomentRowModel } from './path';

/**
 * "Your moments": the programme as one list, joined by a thin line. The moment she is on is
 * highlighted with its Start (or Continue) button; done ones lead to their summary; later ones
 * say what opens them.
 */
export const MomentList = memo(function MomentList({ moments, compact = false }: { moments: MomentProgress[]; compact?: boolean }) {
  const rows = buildMomentRows(moments);
  return (
    <ol aria-label={t.moments.heading} className={cn('flex flex-col px-[6.5px]', compact ? 'mt-[14.4px]' : 'mt-[10.1px]')}>
      {rows.map((row, i) => (
        <Row key={row.moment.id} row={row} next={rows[i + 1]?.state ?? null} compact={compact} />
      ))}
    </ol>
  );
});

// v5 sets the list in slightly lighter, smaller type once she has progress.
const TITLE = ['block text-[17.6px] leading-[23px] font-extrabold', 'block text-[17px] leading-[23px] font-bold'] as const;
const SUB = ['block text-[14.7px] leading-[21px] font-bold', 'block text-[13.9px] leading-[21px] font-bold'] as const;

function Row({ row, next, compact }: { row: MomentRowModel; next: MomentRowModel['state'] | null; compact: boolean }) {
  const k = compact ? 1 : 0;
  const { moment: m, state } = row;
  const current = state === 'current';
  const going = m.status === 'in_progress';
  const stateName = t.moments.states[going && state !== 'done' ? 'in_progress' : state] ?? state;
  const title = <span className={cn(TITLE[k], state === 'locked' ? 'text-quiet-2' : 'text-ink')}>{m.title}</span>;

  let body;
  if (current) {
    body = (
      <div className="min-w-0 flex-1">
        {title}
        <span className={cn(SUB[k], 'text-action')}>{row.sub}</span>
        {!going && (
          <ButtonLink to={row.to ?? '/'} size="md" className="mt-[6.7px] h-[40px] w-[150.8px] gap-[8.2px] pr-[2.4px] pl-[20px] text-[15px] font-extrabold" aria-label={t.moments.startA11y(m.title)}>
            {t.moments.start}
            <ChevronRightIcon size={16} strokeWidth={2.8} />
          </ButtonLink>
        )}
      </div>
    );
  } else if (state === 'done') {
    body = (
      <Link viewTransition to={row.to ?? '/'} className="group min-w-0 flex-1 rounded-lg" aria-label={`${t.moments.rowA11y(m.title, stateName)}. ${t.moments.viewSummary}`}>
        {title}
        <span className={cn(SUB[k], 'flex items-center gap-[4px] text-ok')} aria-hidden="true">
          <span>
            {t.moments.done} · <span className="group-hover:underline">{t.moments.viewSummary}</span>
          </span>
          <ChevronRightIcon size={14} strokeWidth={2.6} />
        </span>
      </Link>
    );
  } else if (state === 'open') {
    body = (
      <Link viewTransition to={row.to ?? '/'} className="group flex min-w-0 flex-1 items-center gap-2 rounded-lg" aria-label={`${t.moments.rowA11y(m.title, stateName)}. ${row.sub}`}>
        <span className="min-w-0 flex-1">
          {title}
          <span className={cn(SUB[k], 'text-ink-2')}>{row.sub}</span>
        </span>
        <ChevronRightIcon size={18} className="shrink-0 text-ink-2" />
      </Link>
    );
  } else {
    body = (
      <div className="min-w-0 flex-1">
        <span className="sr-only">{t.moments.rowA11y(m.title, stateName)}. </span>
        <span aria-hidden="true">{title}</span>
        <span className={cn(SUB[k], 'text-quiet')}>{row.sub}</span>
      </div>
    );
  }

  const inner = (
    <div className={cn('relative flex items-start gap-[14.6px] rounded-[18px] pr-3 pl-[9.2px]', current ? 'bg-action-wash py-[10px]' : 'py-0')}>
      <span className="relative z-[1] shrink-0">
        <MomentIcon icon={m.icon} state={state} progress={row.progress} size={current ? 52 : 51.5} />
      </span>
      <div className={cn('flex min-w-0 flex-1 items-center', current ? 'pt-[3px]' : 'pt-[2.5px]')}>{body}</div>
    </div>
  );

  // The thin line down to the next moment: green between done ones, grey after.
  const line = next && (
    <span
      className={cn('absolute left-[41.5px] w-[2px] -translate-x-1/2 rounded-full', state === 'done' ? 'bg-ok-line' : 'bg-edge', current ? 'top-[66px] -bottom-[24px]' : 'top-[50px] -bottom-[20px]')}
      aria-hidden="true"
    />
  );

  return (
    <li
      className={cn('relative last:mb-0', current ? (compact ? 'mb-[18.4px]' : 'mb-[20.8px]') : next === 'current' ? (compact ? 'mb-[18.4px]' : 'mb-[20.8px]') : compact ? 'mb-[24.7px]' : 'mb-[26.2px]')}
      aria-current={current ? 'step' : undefined}
    >
      {line}
      {current && going ? (
        <Link viewTransition to={row.to ?? '/'} className="block rounded-[18px] hover:brightness-[0.98]" aria-label={`${t.moments.continueA11y(m.title)}. ${row.sub}`}>
          {inner}
        </Link>
      ) : (
        inner
      )}
    </li>
  );
}
