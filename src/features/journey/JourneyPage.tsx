import { Link, Navigate } from 'react-router';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import { useHome, useProgress } from '@/hooks/queries';
import { exitTutor } from '@/hooks/useBack';
import type { Home, MomentProgress } from '@/types/tutor';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { ButtonLink } from '@/components/ui/Button';
import { ChevronRightIcon, LockIcon } from '@/components/ui/Icons';
import { SegmentedProgress, type SegmentState } from '@/components/ui/Progress';
import { ScoreInvite } from '@/features/english/ScoreCard';
import { MomentIcon } from './MomentIcon';
import { MomentList } from './MomentList';
import { buildMomentRows, leftOff, programmeMoments, resumeLabel } from './path';

/** Home: her moments so far, where she left off, and the moments list. */
export default function JourneyPage() {
  const home = useHome();
  const progress = useProgress();
  const error = home.error ?? progress.error;

  if (home.data && !home.data.consented) return <Navigate to="/welcome" replace />;

  return (
    <Screen>
      <AppHeader title={t.journey.title} onBack={exitTutor} />
      <main className="flex flex-1 flex-col pb-[22px]">
        {home.isPending || progress.isPending ? (
          <LoadingBlock />
        ) : error || !home.data || !progress.data ? (
          <ErrorBlock error={error} onRetry={() => void Promise.all([home.refetch(), progress.refetch()])} />
        ) : (
          <HomeContent home={home.data} moments={progress.data.moments} />
        )}
      </main>
    </Screen>
  );
}

function HomeContent({ home, moments }: { home: Home; moments: MomentProgress[] }) {
  const list = programmeMoments(moments);
  const rows = buildMomentRows(moments);
  const done = rows.filter((r) => r.state === 'done').length;
  const countLabel = t.moments.doneCount(done, list.length);
  const resume = leftOff(moments);
  const segments: SegmentState[] = rows.map((r) => (r.state === 'done' ? 'done' : 'idle'));
  // Day 0 (nothing done, nothing started): the moments list starts straight after the hero (S02).
  const firstDay = done === 0 && !resume;
  const c = !firstDay;

  return (
    <>
      {/* The hero (S02/S03): greeting and progress on aqua, sitting on an orange privacy band. */}
      <section aria-labelledby="home-greeting" className="mx-[17px] mt-[8px] rounded-[22px] bg-brand">
        <div className="rounded-[22px] bg-aqua px-[15px] pt-[26px] pb-[16px] shadow-[inset_0_0_0_3.5px_var(--color-hero-line)]">
          <div className="flex items-start justify-between gap-3">
            <h2 id="home-greeting" className="text-[24px] leading-[33px] font-bold text-ink">
              {t.journey.greeting(home.learner.firstName)}
            </h2>
            <Link viewTransition to="/progress" className="mt-[5px] inline-flex shrink-0 items-center gap-[8px] rounded-full text-[14px] leading-[19px] font-bold text-action hover:underline">
              {t.journey.seeProgress}
              <ChevronRightIcon size={15} strokeWidth={2.6} />
            </Link>
          </div>
          <p className="mt-[3px] -mr-[12px] text-[13.5px] leading-[18px] text-ink-2">{t.journey.intro}</p>
          <SegmentedProgress className="mt-[6px] gap-[4px] [&>span]:h-[8px]" segments={segments} label={countLabel} />
          <p className="mt-[8px] text-[15px] leading-[20px] font-bold text-ink">{countLabel}</p>
        </div>
        <p className="flex h-[28px] items-center gap-[7px] px-[15px] text-[14px] leading-[18px] font-bold text-on-brand">
          <LockIcon size={13} strokeWidth={2.6} />
          {t.journey.privacy}
        </p>
      </section>

      {home.englishTest !== 'done' && <ScoreInvite status={home.englishTest} className="mx-[15.4px] mt-[12.5px]" />}
      {resume && <LeftOffCard moment={resume} />}
      {home.programme.complete && (
        <section className="mx-4 mt-4 flex items-center gap-3 rounded-[16px] border-[1.5px] border-action bg-surface px-4 py-3.5">
          <p className="min-w-0 flex-1 text-[16px] leading-6 font-extrabold">{t.home.programmeDone}</p>
          <ButtonLink to="/certificate" size="md" className="shrink-0 px-4">
            {t.home.seeCertificate}
          </ButtonLink>
        </section>
      )}

      <h2 className={cn('mx-4 leading-7 font-extrabold', c ? 'mt-[14.8px] text-[18.9px] font-bold' : 'mt-[23.7px] text-[19.7px]')}>{t.moments.heading}</h2>
      <MomentList moments={moments} compact={c} />
    </>
  );
}

/** "Where you left off": the run she left part-way, one tap from carrying on. */
function LeftOffCard({ moment }: { moment: MomentProgress }) {
  return (
    <section aria-labelledby="left-off" className="mt-[12.5px] mr-[14.6px] ml-[15.4px] flex items-center gap-[13px] rounded-[16px] border-[1.5px] border-action bg-surface py-[11.5px] pr-[17px] pl-[14px]">
      <MomentIcon icon={moment.icon} state="current" halo={false} size={52} />
      <div className="min-w-0 flex-1">
        <p id="left-off" className="text-[11.9px] leading-4 font-bold text-action uppercase">{t.moments.leftOff}</p>
        <p className="mt-[3px] text-[17px] leading-6 font-bold break-words">{moment.title}</p>
        <p className="text-[13.1px] leading-5 text-ink-2">{resumeLabel(moment)}</p>
      </div>
      <ButtonLink to={`/moments/${moment.id}`} size="md" className="h-[40px] shrink-0 px-[11.6px] text-[14.8px] font-bold" aria-label={t.moments.continueA11y(moment.title)}>
        {t.moments.continue}
      </ButtonLink>
    </section>
  );
}
