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
export const MomentList = memo(function MomentList({ moments }: { moments: MomentProgress[] }) {
  const rows = buildMomentRows(moments);
  return (
    <ol aria-label={t.moments.heading} className="mt-2 flex flex-col px-3">
      {rows.map((row, i) => (
        <Row key={row.moment.id} row={row} joined={i < rows.length - 1} />
      ))}
    </ol>
  );
});

function Row({ row, joined }: { row: MomentRowModel; joined: boolean }) {
  const { moment: m, state } = row;
  const current = state === 'current';
  const going = m.status === 'in_progress';
  const stateName = t.moments.states[going && state !== 'done' ? 'in_progress' : state] ?? state;
  const title = (
    <span className={cn('block text-[17px] leading-6 font-bold', state === 'locked' ? 'text-ink-2' : 'text-ink')}>{m.title}</span>
  );
  const glyph = <MomentIcon icon={m.icon} state={state} progress={row.progress} size={current ? 54 : 50} />;

  let body;
  if (current) {
    body = (
      <div className="min-w-0 flex-1">
        {title}
        <span className="block text-[14.5px] leading-5 font-bold text-action">{row.sub}</span>
        {!going && (
          <ButtonLink to={row.to ?? '/'} size="md" className="mt-3 gap-1 px-7" aria-label={t.moments.startA11y(m.title)}>
            {t.moments.start}
            <ChevronRightIcon size={18} />
          </ButtonLink>
        )}
      </div>
    );
  } else if (state === 'done') {
    body = (
      <Link viewTransition to={row.to ?? '/'} className="group min-w-0 flex-1 rounded-lg" aria-label={`${t.moments.rowA11y(m.title, stateName)}. ${t.moments.viewSummary}`}>
        {title}
        <span className="flex items-center gap-1 text-[14.5px] leading-5 font-bold text-ok" aria-hidden="true">
          {t.moments.done} · <span className="group-hover:underline">{t.moments.viewSummary}</span>
          <ChevronRightIcon size={15} />
        </span>
      </Link>
    );
  } else if (state === 'open') {
    body = (
      <Link viewTransition to={row.to ?? '/'} className="group flex min-w-0 flex-1 items-center gap-2 rounded-lg" aria-label={`${t.moments.rowA11y(m.title, stateName)}. ${row.sub}`}>
        <span className="min-w-0 flex-1">
          {title}
          <span className="block text-[14.5px] leading-5 text-ink-2">{row.sub}</span>
        </span>
        <ChevronRightIcon size={18} className="shrink-0 text-ink-2" />
      </Link>
    );
  } else {
    body = (
      <div className="min-w-0 flex-1">
        <span className="sr-only">{t.moments.rowA11y(m.title, stateName)}. </span>
        <span aria-hidden="true">{title}</span>
        <span className="block text-[14.5px] leading-5 font-semibold text-ink-2">{row.sub}</span>
      </div>
    );
  }

  const inner = (
    <div className={cn('relative flex items-start gap-3.5 rounded-[22px] px-2.5', current ? 'bg-sky/45 py-3' : 'py-2.5')}>
      <span className="relative z-[1] mt-0.5">{glyph}</span>
      <div className="flex min-w-0 flex-1 items-center pt-1">{body}</div>
    </div>
  );

  return (
    <li className="relative" aria-current={current ? 'step' : undefined}>
      {joined && <span className="absolute top-[60px] bottom-[-8px] left-[34px] w-0.5 rounded-full bg-line" aria-hidden="true" />}
      {current && going ? (
        <Link viewTransition to={row.to ?? '/'} className="block rounded-[22px] hover:brightness-[0.98]" aria-label={`${t.moments.continueA11y(m.title)}. ${row.sub}`}>
          {inner}
        </Link>
      ) : (
        inner
      )}
    </li>
  );
}
