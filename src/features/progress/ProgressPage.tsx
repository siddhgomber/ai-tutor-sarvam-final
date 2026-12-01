import { memo, useCallback, type ReactNode } from 'react';
import { Link } from 'react-router';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import { useProgress } from '@/hooks/queries';
import { useBack } from '@/hooks/useBack';
import type { MomentProgress, Trends } from '@/types/tutor';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { ButtonLink } from '@/components/ui/Button';
import { HeroCard } from '@/components/ui/Card';
import { CheckIcon, ChevronRightIcon, LockIcon, TrendUpIcon } from '@/components/ui/Icons';
import { Pill } from '@/components/ui/Pill';
import { SegmentedProgress } from '@/components/ui/Progress';
import { currentMomentId, doneCount } from '@/features/journey/journeyState';
import { MomentIcon } from '@/features/journey/MomentIcon';
import { programmeMoments } from '@/features/journey/path';

/** Your progress: every moment's first and latest attempt, or an empty state before the first. */
export default function ProgressPage() {
  const { data, isPending, error, refetch } = useProgress();
  const back = useBack('/');
  const retry = useCallback(() => void refetch(), [refetch]);

  return (
    <Screen>
      <AppHeader title={t.progress.title} onBack={back} />
      <main className="flex flex-1 flex-col px-5 pt-4 pb-8">
        {isPending ? (
          <LoadingBlock />
        ) : error ? (
          <ErrorBlock error={error} onRetry={retry} />
        ) : !data.moments.some((m) => m.kind !== 'baseline' && m.firstTry) ? (
          <EmptyProgress moments={data.moments} />
        ) : (
          <>
            <ProgressDetails moments={[...data.moments].sort((a, b) => a.order - b.order)} />
            <TrendsCard trends={data.trends} />
            <Privacy long />
          </>
        )}
      </main>
    </Screen>
  );
}

/** Gentle trends (FR-21): words only, no numbers or grades beyond days practised. */
function TrendsCard({ trends }: { trends: Trends }) {
  const lines = [
    t.progress.daysPractised(trends.daysPractised),
    trends.fillers ? t.progress.fillers[trends.fillers] : null,
    trends.grammarSlips ? t.progress.grammarSlips[trends.grammarSlips] : null,
    trends.linesFixed > 0 ? t.progress.linesFixed(trends.linesFixed) : null,
  ].filter((x): x is string => Boolean(x));
  return (
    <section aria-labelledby="trends" className="mt-5 rounded-card bg-aqua px-4 pt-3 pb-3.5">
      <h2 id="trends" className="text-[16px] font-bold">
        {t.progress.trendsHeading}
      </h2>
      <ul className="mt-1.5 space-y-1.5">
        {lines.map((line) => (
          <li key={line} className="flex items-center gap-2 text-[14.5px] leading-5">
            <CheckIcon size={15} className="shrink-0 text-ok" />
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Bar({ results }: { results: boolean[] }) {
  const correct = results.filter(Boolean).length;
  return (
    <span className="flex flex-1 gap-1" aria-hidden="true">
      {/* A tally: correct responses first, then the ones that needed a fix. */}
      {Array.from({ length: results.length }, (_, i) => (
        <span key={i} className={cn('h-3 max-w-[30px] min-w-2 flex-1 rounded-[4px]', i < correct ? 'bg-ok' : 'bg-line')} />
      ))}
    </span>
  );
}

function Privacy({ long = false }: { long?: boolean }) {
  return (
    <p className="mx-auto mt-6 flex w-fit max-w-full items-start gap-2 text-[14.5px] leading-5 font-semibold text-ink">
      <LockIcon size={16} className="mt-0.5 shrink-0" />
      <span>{long ? t.progress.privacyLong : t.progress.privacy}</span>
    </p>
  );
}

function Hero({ done, total, children }: { done: number; total: number; children: ReactNode }) {
  return (
    <HeroCard className="px-5 pt-4 pb-4">
      <p className="flex items-baseline gap-2.5">
        <span className="text-[48px] leading-none font-bold">{done}</span>
        <span className="text-[18px] font-bold">{t.progress.momentsDone(total)}</span>
      </p>
      <SegmentedProgress className="mt-4" segments={Array.from({ length: total }, (_, i) => (i < done ? 'done' : 'idle'))} label={t.moments.doneCount(done, total)} />
      {children}
    </HeroCard>
  );
}

function EmptyProgress({ moments }: { moments: MomentProgress[] }) {
  const list = programmeMoments(moments);
  const startId = currentMomentId(list) ?? list[0]?.id ?? moments[0]?.id ?? '';
  const start = moments.find((m) => m.id === startId);
  return (
    <>
      <Hero done={0} total={list.length}>
        <p className="mt-3 text-[15px] leading-[21px] text-ink-2">{t.progress.emptyBar}</p>
      </Hero>
      <div className="mt-8 flex justify-center gap-2.5">
        {list.map((m) => (
          <MomentIcon key={m.id} icon={m.icon} size={52} />
        ))}
      </div>
      <h2 className="mt-6 text-center text-[24px] font-bold">{t.progress.emptyTitle}</h2>
      <p className="mx-auto mt-2 max-w-[340px] text-center text-[16px] leading-6 text-ink-2">{t.progress.emptyBody}</p>
      <ButtonLink to={`/moments/${startId}/learn`} block className="mt-6 gap-1">
        {start ? t.progress.startMoment(shortTitle(start.title)) : t.progress.startPractising}
        <ChevronRightIcon size={18} />
      </ButtonLink>
      <div className="flex-1" />
      <Privacy />
    </>
  );
}

/** "Morning Greeting at Drop-off" → "Morning Greeting" for a button. */
const shortTitle = (title: string) => title.split(/\s+at\s+/i)[0] ?? title;

function ProgressDetails({ moments }: { moments: MomentProgress[] }) {
  const list = programmeMoments(moments);
  const anytime = moments.filter((m) => m.kind === 'anytime' && m.status !== 'locked' && (m.timesPractised > 0 || m.status === 'in_progress' || m.firstTry));
  const done = doneCount(list);
  const better = list.some((m) => m.firstTry && m.latest && m.timesPractised > 1 && m.latest.filter(Boolean).length > m.firstTry.filter(Boolean).length);
  return (
    <>
      <Hero done={done} total={list.length}>
        {better && (
          <p className="mt-3 flex items-start gap-2 text-[15.5px] leading-[22px] font-bold text-ok">
            <TrendUpIcon size={20} className="mt-0.5 shrink-0" />
            {t.progress.better}
          </p>
        )}
      </Hero>

      <h2 className="mt-6 text-[20px] font-bold">{t.progress.yourMoments}</h2>
      <p className="mt-2 flex items-center gap-4 text-[14.5px] text-ink" aria-hidden="true">
        <span className="flex items-center gap-1.5">
          <span className="size-3.5 rounded-[3px] bg-ok" />
          {t.progress.legendCorrect}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3.5 rounded-[3px] bg-line" />
          {t.progress.legendFix}
        </span>
      </p>

      <ul className="mt-3 flex flex-col gap-3">
        {list.map((m) => (
          <MomentCard key={m.id} moment={m} />
        ))}
      </ul>
      {anytime.length > 0 && (
        <>
          <h2 className="mt-6 text-[18px] font-bold">{t.progress.anytimeHeading}</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {anytime.map((m) => (
              <MomentCard key={m.id} moment={m} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

const MomentCard = memo(function MomentCard({ moment: m }: { moment: MomentProgress }) {
  if (m.status === 'locked') {
    return (
      <li className="flex items-center gap-3 rounded-card border border-line bg-mist px-4 py-3.5">
        <MomentIcon icon={m.icon} state="locked" size={46} className="[&>span:last-child]:hidden" />
        <span className="min-w-0 flex-1 text-[17px] font-semibold text-ink-2">{m.title}</span>
        <span className="flex items-center gap-1 text-[14.5px] font-semibold text-ink-2">
          <LockIcon size={14} />
          {t.progress.locked}
        </span>
      </li>
    );
  }

  const attempts = m.timesPractised + (m.status === 'in_progress' ? 1 : 0);
  const going = m.status === 'in_progress';
  const finished = Boolean(m.firstTry) && !going;
  const pill = finished ? (
    <Pill tone="ok" className="shrink-0 px-3 py-1 text-[14.5px]">
      <CheckIcon size={14} strokeWidth={3} />
      {t.moments.done}
    </Pill>
  ) : going ? (
    <Pill tone="sky" className="shrink-0 px-3 py-1 text-[14.5px] text-action">
      {t.progress.inProgressPill}
    </Pill>
  ) : (
    <Pill tone="mist" className="shrink-0 px-3 py-1 text-[14px]">
      {t.progress.notStarted}
    </Pill>
  );

  const compared = m.firstTry && m.latest && m.timesPractised > 1;
  return (
    <li className="rounded-card border border-line bg-surface px-4 pt-3.5 pb-3.5">
      <div className="flex items-start gap-3">
        <MomentIcon icon={m.icon} size={46} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[17px] leading-6 font-bold">{m.title}</h3>
          {attempts > 0 && <p className="text-[14.5px] text-ink-2">{t.progress.attempts(attempts)}</p>}
        </div>
        {pill}
      </div>
      {m.firstTry && (
        <div className="mt-3 space-y-2.5">
          <AttemptRow label={t.progress.firstAttempt} results={m.firstTry} />
          {compared && m.latest ? (
            <AttemptRow label={t.progress.latestAttempt} results={m.latest} latest />
          ) : (
            !going && (
              <Link viewTransition to={`/moments/${m.id}/summary`} className="block text-right text-[15px] font-bold text-action hover:underline">
                {t.progress.redoForLatest}
              </Link>
            )
          )}
        </div>
      )}
      {going && <p className="mt-2 pl-[58px] text-[15px] text-ink-2">{t.progress.inProgressRow(m.responsesDone + 1, m.responsesTotal, !m.firstTry)}</p>}
    </li>
  );
});

function AttemptRow({ label, results, latest = false }: { label: string; results: boolean[]; latest?: boolean }) {
  const correct = results.filter(Boolean).length;
  return (
    <div className="flex items-center gap-3" role="img" aria-label={t.progress.dotsA11y(label, correct, results.length)}>
      <span className={cn('w-[116px] shrink-0 text-[15px]', latest ? 'font-semibold text-action' : 'text-ink')}>{label}</span>
      <Bar results={results} />
      <span className={cn('shrink-0 text-[15px] font-semibold', latest ? 'text-action' : 'text-ink')}>{t.progress.nCorrect(correct, results.length)}</span>
    </div>
  );
}
