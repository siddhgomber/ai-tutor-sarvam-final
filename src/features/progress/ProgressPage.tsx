import { memo, useCallback, type ReactNode } from 'react';
import { Link } from 'react-router';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import { useHome, useProgress } from '@/hooks/queries';
import { useBack } from '@/hooks/useBack';
import type { MomentProgress } from '@/types/tutor';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { ButtonLink } from '@/components/ui/Button';
import { CheckIcon, LockIcon, TrendUpIcon } from '@/components/ui/Icons';
import { Pill } from '@/components/ui/Pill';
import { SegmentedProgress } from '@/components/ui/Progress';
import { doneCount } from '@/features/journey/journeyState';
import { MomentIcon } from '@/features/journey/MomentIcon';
import { ScoreCard, ScoreInvite } from '@/features/english/ScoreCard';
import { programmeMoments } from '@/features/journey/path';

/** Your progress: every moment's first and latest attempt, or an empty state before the first. */
export default function ProgressPage() {
  const { data, isPending, error, refetch } = useProgress();
  const home = useHome();
  const back = useBack('/');
  const retry = useCallback(() => void refetch(), [refetch]);

  return (
    <Screen>
      <AppHeader title={t.progress.title} onBack={back} />
      <main className="flex flex-1 flex-col px-[15.4px] pt-[12px] pb-[22px]">
        {isPending ? (
          <LoadingBlock />
        ) : error ? (
          <ErrorBlock error={error} onRetry={retry} />
        ) : (
          <>
            {data.english ? <ScoreCard english={data.english} /> : <ScoreInvite status={home.data?.englishTest ?? 'not_started'} />}
            <div className="mt-[16px] flex flex-col">
              {!data.moments.some((m) => m.kind !== 'baseline' && m.firstTry) ? (
                <EmptyProgress moments={data.moments} />
              ) : (
                <>
                  <ProgressDetails moments={[...data.moments].sort((a, b) => a.order - b.order)} />
                  <Privacy />
                </>
              )}
            </div>
          </>
        )}
      </main>
    </Screen>
  );
}

function Bar({ results }: { results: boolean[] }) {
  const correct = results.filter(Boolean).length;
  return (
    <span className={cn('flex w-[120px] shrink-0', results.length > 6 ? 'gap-[3.5px]' : 'gap-[4px]')} aria-hidden="true">
      {/* A tally: correct responses first, then the ones that needed a fix. */}
      {Array.from({ length: results.length }, (_, i) => (
        <span key={i} className={cn('h-[10px] min-w-1 flex-1 rounded-[4px]', i < correct ? 'bg-ok-strong' : 'bg-bar-off')} />
      ))}
    </span>
  );
}

function Privacy() {
  return (
    <p className="mx-auto mt-[19px] flex w-fit max-w-full items-start gap-[8px] text-[14.4px] leading-5 font-semibold text-ink">
      <LockIcon size={15} strokeWidth={2.2} className="mt-[2px] shrink-0" />
      <span>{t.progress.privacyLong}</span>
    </p>
  );
}

function Hero({ done, total, children }: { done: number; total: number; children: ReactNode }) {
  return (
    <section className="rounded-[22px] bg-aqua px-[18px] pt-[17.5px] pb-[13px] shadow-[inset_0_0_0_3.5px_var(--color-hero-line)]">
      <p className="flex items-baseline gap-[10px]">
        <span className="text-[40px] leading-[44px] font-extrabold">{done}</span>
        <span className="text-[17px] font-bold">{t.progress.momentsDone(total)}</span>
      </p>
      <SegmentedProgress className="mt-[10px] gap-[4px] [&>span]:h-[8.5px]" segments={Array.from({ length: total }, (_, i) => (i < done ? 'done' : 'idle'))} label={t.moments.doneCount(done, total)} />
      {children}
    </section>
  );
}

/** Before the first finished moment (S22): the bar, the moment to start, and the ones still locked. */
function EmptyProgress({ moments }: { moments: MomentProgress[] }) {
  const list = programmeMoments(moments);
  return (
    <>
      <Hero done={0} total={list.length}>
        <p className="mt-[11px] text-[14.3px] leading-5 text-ink-2">{t.progress.emptyBar}</p>
      </Hero>
      <h2 className="mt-[21px] text-[18.5px] leading-7 font-extrabold">{t.progress.yourMoments}</h2>
      <ul className="mt-[7.9px] flex flex-col gap-[12.3px]">
        {list.map((m) => (
          <MomentCard key={m.id} moment={m} />
        ))}
      </ul>
      <Privacy />
    </>
  );
}

function ProgressDetails({ moments }: { moments: MomentProgress[] }) {
  const list = programmeMoments(moments);
  const anytime = moments.filter((m) => m.kind === 'anytime' && m.status !== 'locked' && (m.timesPractised > 0 || m.status === 'in_progress' || m.firstTry));
  const done = doneCount(list);
  const better = list.some((m) => m.firstTry && m.latest && m.timesPractised > 1 && m.latest.filter(Boolean).length > m.firstTry.filter(Boolean).length);
  return (
    <>
      <Hero done={done} total={list.length}>
        {better && (
          <p className="mt-[12px] flex items-start gap-[10px] text-[14.6px] leading-[20.8px] font-bold text-ok-strong">
            <TrendUpIcon size={18} strokeWidth={2.2} className="mt-[1px] shrink-0" />
            {t.progress.better}
          </p>
        )}
      </Hero>

      <h2 className="mt-[21px] text-[18.5px] leading-7 font-extrabold">{t.progress.yourMoments}</h2>
      <p className="mt-[9px] flex items-center gap-[14px] text-[14px] leading-5 text-ink" aria-hidden="true">
        <span className="flex items-center gap-[6px]">
          <span className="size-[12px] rounded-[3px] bg-ok-strong" />
          {t.progress.legendCorrect}
        </span>
        <span className="flex items-center gap-[6px]">
          <span className="size-[12px] rounded-[3px] bg-bar-off" />
          {t.progress.legendFix}
        </span>
      </p>

      <ul className="mt-[7.9px] flex flex-col gap-[12.3px]">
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
      <li className="flex h-[66px] items-center gap-[13px] rounded-[16px] border border-edge bg-panel px-[16px]">
        <MomentIcon icon={m.icon} state="locked" size={40} className="[&>span:last-child]:hidden" />
        <span className="min-w-0 flex-1 text-[16.1px] leading-6 font-semibold text-quiet">{m.title}</span>
        <span className="flex items-center gap-[5px] text-[14px] font-semibold text-quiet">
          <LockIcon size={13} strokeWidth={2.2} />
          {t.progress.locked}
        </span>
      </li>
    );
  }

  const attempts = m.timesPractised + (m.status === 'in_progress' ? 1 : 0);
  const going = m.status === 'in_progress';
  const finished = Boolean(m.firstTry) && !going;
  const pill = finished ? (
    <Pill tone="ok" className="h-[30px] shrink-0 gap-[6px] bg-ok-wash px-[12px] py-0 text-[14px] text-ok-strong">
      <CheckIcon size={13} strokeWidth={3} />
      {t.moments.done}
    </Pill>
  ) : going ? (
    <Pill tone="sky" className="h-[30px] shrink-0 bg-action-wash-2 px-[12px] py-0 text-[14px] text-action">
      {t.progress.inProgressPill}
    </Pill>
  ) : null;
  const fresh = !finished && !going;

  const compared = m.firstTry && m.latest && m.timesPractised > 1;
  return (
    <li className="rounded-[16px] border border-edge bg-surface pt-[12.2px] pr-[16px] pb-[8.9px] pl-[16px]">
      <div className="flex items-center gap-[10px]">
        <MomentIcon icon={m.icon} size={40} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[16.1px] leading-[20.1px] font-bold">{m.title}</h3>
          {attempts > 0 ? (
            <p className="mt-[1px] text-[14px] leading-5 text-ink-2">{t.progress.attempts(attempts)}</p>
          ) : (
            fresh && <p className="mt-[1px] text-[14px] leading-5 font-semibold text-ink-2">{t.progress.notStarted}</p>
          )}
        </div>
        {pill}
      </div>
      {fresh && (
        <ButtonLink to={`/moments/${m.id}/learn`} block className="mt-[10px] mb-[3px] h-[40px] text-[16px] font-bold" aria-label={t.progress.startThisA11y(m.title)}>
          {t.progress.startThis}
        </ButtonLink>
      )}
      {m.firstTry && (
        <div className="mt-[5.8px] space-y-[6px]">
          <AttemptRow label={t.progress.firstAttempt} results={m.firstTry} />
          {compared && m.latest ? (
            <AttemptRow label={t.progress.latestAttempt} results={m.latest} latest />
          ) : (
            !going && (
              <Link viewTransition to={`/moments/${m.id}/summary`} className="block pt-[1px] pl-[106.2px] text-[14.2px] leading-5 font-bold text-action hover:underline">
                {t.progress.redoForLatest}
              </Link>
            )
          )}
        </div>
      )}
      {going && <p className="mt-[6.2px] pl-[50px] text-[13.6px] leading-5 text-ink-2">{t.progress.inProgressRow(m.responsesDone + 1, m.responsesTotal, !m.firstTry)}</p>}
    </li>
  );
});

function AttemptRow({ label, results, latest = false }: { label: string; results: boolean[]; latest?: boolean }) {
  const correct = results.filter(Boolean).length;
  return (
    <div className="flex items-center" role="img" aria-label={t.progress.dotsA11y(label, correct, results.length)}>
      <span className={cn('w-[106.2px] shrink-0 text-[14px] leading-5 whitespace-nowrap', latest ? 'font-semibold text-action' : 'text-ink-2')}>{label}</span>
      <Bar results={results} />
      <span className={cn('ml-[12px] min-w-0 flex-1 text-right text-[14px] leading-5 whitespace-nowrap', latest ? 'font-semibold text-action' : 'text-ink-2')}>{t.progress.nCorrect(correct, results.length)}</span>
    </div>
  );
}
