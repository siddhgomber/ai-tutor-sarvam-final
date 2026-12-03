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
import { MomentGlyph } from './MomentGlyph';
import { MomentList } from './MomentList';
import { buildMomentRows, leftOff, programmeMoments, resumeLabel } from './path';
import { HowItWorks } from './HowItWorks';
import { Face } from '@/features/conversation/Portrait';

/** Home: her moments so far, where she left off (or how ELSA works on day 0), and the moments list. */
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
  // Day 0 (nothing done, nothing started): show how a practice works instead of a resume card.
  const firstDay = done === 0 && !resume;

  // v5 draws the hero a little differently once she has progress (See progress link, lighter type).
  const c = !firstDay;

  return (
    <>
      <section
        aria-labelledby="home-greeting"
        className={cn('ml-4 rounded-[20px] bg-aqua px-[18px]', c ? 'mt-4 mr-4 pt-[15.5px] pb-[14.5px]' : 'mt-[17px] mr-[17.7px] pt-[14.8px] pb-[13.5px]')}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="home-greeting" className="text-[24px] leading-[30px] font-extrabold">
            {t.journey.greeting(home.learner.firstName)}
          </h2>
          {done > 0 && (
            <Link viewTransition to="/progress" className="mt-[3px] mr-[4px] inline-flex shrink-0 items-center gap-[8px] rounded-full text-[14.3px] leading-6 font-bold text-action hover:underline">
              {t.journey.seeProgress}
              <ChevronRightIcon size={15} strokeWidth={2.6} />
            </Link>
          )}
        </div>
        <p className={cn('-mr-[34px] leading-5 text-ink-2', c ? 'mt-[4px] text-[13.5px]' : 'mt-[2.5px] text-[14.3px]')}>{t.journey.intro}</p>
        <SegmentedProgress className={cn(c ? 'mt-[14.4px]' : 'mt-[13.6px]', 'gap-[4px] [&>span]:h-[8.5px]')} segments={segments} label={countLabel} />
        <p className={cn('mt-[8px] leading-[22px] text-ink', c ? 'text-[14.9px] font-bold' : 'text-[15.4px] font-extrabold')}>{countLabel}</p>
        <p className={cn('flex items-center gap-[7px] leading-[22px] font-bold text-privacy', c ? 'mt-[4.4px] text-[14px]' : 'mt-[2.9px] text-[14.8px]')}>
          <LockIcon size={15} strokeWidth={2.2} />
          {t.journey.privacy}
        </p>
      </section>

      {resume && <LeftOffCard moment={resume} />}
      {firstDay && <HowItWorks />}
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
  const who = moment.characterName ?? '';
  return (
    <section aria-labelledby="left-off" className="mt-[12.5px] mr-[14.6px] ml-[15.4px] flex items-center gap-[13px] rounded-[16px] border-[1.5px] border-action bg-surface py-[11.5px] pr-[17px] pl-[14px]">
      {who ? (
        <Face character={{ name: who, role: 'Parent', initials: who.slice(0, 2).toUpperCase(), posterUrl: null }} className="size-[44px] shrink-0 overflow-hidden rounded-[8px]" />
      ) : (
        <MomentGlyph icon={moment.icon} size={44} />
      )}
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
