import { Link, Navigate } from 'react-router';
import { t } from '@/i18n';
import { useHome, useProgress } from '@/hooks/queries';
import { exitTutor } from '@/hooks/useBack';
import type { Home, MomentProgress } from '@/types/tutor';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
import { TabBar } from '@/components/layout/TabBar';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { ButtonLink } from '@/components/ui/Button';
import { HeroCard } from '@/components/ui/Card';
import { ChevronRightIcon, FlameIcon, LockIcon, UsersIcon } from '@/components/ui/Icons';
import { Snowflake } from '@/components/ui/Snowflake';
import { Pill } from '@/components/ui/Pill';
import { SegmentedProgress, type SegmentState } from '@/components/ui/Progress';
import { MomentGlyph } from './MomentGlyph';
import { MomentList } from './MomentList';
import { buildMomentRows, leftOff, programmeMoments, resumeLabel } from './path';
import { Face } from '@/features/conversation/Portrait';

/** Home tab: her moments so far, where she left off, anything ELSA suggests, and the moments list. */
export default function JourneyPage() {
  const home = useHome();
  const progress = useProgress();
  const error = home.error ?? progress.error;

  if (home.data && !home.data.consented) return <Navigate to="/welcome" replace />;

  return (
    <Screen>
      <AppHeader title={t.journey.title} onBack={exitTutor} />
      <main className="flex flex-1 flex-col pb-6">
        {home.isPending || progress.isPending ? (
          <LoadingBlock />
        ) : error || !home.data || !progress.data ? (
          <ErrorBlock error={error} onRetry={() => void Promise.all([home.refetch(), progress.refetch()])} />
        ) : (
          <HomeContent home={home.data} moments={progress.data.moments} />
        )}
      </main>
      <TabBar active="home" />
    </Screen>
  );
}

function HomeContent({ home, moments }: { home: Home; moments: MomentProgress[] }) {
  const p = home.programme;
  const list = programmeMoments(moments);
  const rows = buildMomentRows(moments);
  const done = rows.filter((r) => r.state === 'done').length;
  const countLabel = t.moments.doneCount(done, list.length);
  const resume = leftOff(moments);
  // "Where you left off" already continues the run she left; a "Today" card for it would repeat it.
  const current = rows.find((r) => r.state === 'current')?.moment.id;
  const suggestion =
    home.recommended && home.recommended.momentId !== resume?.id && home.recommended.momentId !== current && home.recommended.reason !== 'continue' ? home.recommended : null;
  const segments: SegmentState[] = rows.map((r) => (r.state === 'done' ? 'done' : 'idle'));

  return (
    <>
      <HeroCard aria-labelledby="home-greeting" className="mx-5 mt-4 px-5 pt-4 pb-4">
        <div className="flex items-start justify-between gap-3">
          <h2 id="home-greeting" className="text-[24px] leading-8 font-bold">
            {t.journey.greeting(home.learner.firstName)}
          </h2>
          <Link viewTransition to="/progress" className="mt-1 inline-flex shrink-0 items-center gap-0.5 rounded-full text-[15px] font-bold text-action hover:underline">
            {t.journey.seeProgress}
            <ChevronRightIcon size={16} />
          </Link>
        </div>
        <p className="mt-0.5 text-[15px] leading-[21px] text-ink-2">{t.journey.intro}</p>
        <SegmentedProgress className="mt-4" segments={segments} label={countLabel} />
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <p className="text-[16px] leading-6 font-bold text-ink">{countLabel}</p>
          <span className="flex shrink-0 items-center gap-1.5">
            {home.streak.days > 0 && (
              <Pill tone="gold" className="text-[13px]">
                <FlameIcon size={14} />
                <span className="sr-only">{t.home.streakA11y(home.streak.days)}</span>
                <span aria-hidden="true">{home.streak.days}</span>
              </Pill>
            )}
            <Link viewTransition to="/me" className="rounded-full" aria-label={t.snowflakes.weekLabel(home.snowflakes.week)}>
              <Pill tone="sky" className="gap-1 py-px pl-1.5 text-[13px]">
                <Snowflake size={16} />
                <span aria-hidden="true">{home.snowflakes.week}</span>
              </Pill>
            </Link>
          </span>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[14px] font-semibold text-ink">
          <LockIcon size={15} />
          {t.journey.privacy}
        </p>
      </HeroCard>

      {resume && <LeftOffCard moment={resume} />}

      <div className="mx-5 mt-3 space-y-3">
        {!home.baselineDone && (
          <TodayCard label={t.welcome.baselineTitle} title={t.home.baselineCard} to="/moments/hello-elsa" action={t.welcome.startChat} />
        )}
        {p.complete ? (
          <TodayCard label={t.home.today} title={t.home.programmeDone} to="/certificate" action={t.home.seeCertificate} />
        ) : (
          suggestion && (
            <TodayCard
              label={`${t.home.today} · ${t.home.reasons[suggestion.reason]}`}
              title={suggestion.title}
              to={suggestion.reason === 'continue' ? `/moments/${suggestion.momentId}` : `/moments/${suggestion.momentId}/learn`}
              action={suggestion.reason === 'continue' ? t.home.continueToday : t.home.startToday}
            />
          )
        )}
      </div>

      {home.storySuggested && (
        <Link
          viewTransition
          to="/story"
          className="mx-5 mt-3 flex items-center gap-3 rounded-card bg-aqua px-4 py-3 hover:brightness-[0.98]"
        >
          <MomentGlyph icon="chat" size={40} />
          <span className="min-w-0 flex-1">
            <span className="block text-[12.5px] font-bold tracking-wide text-action uppercase">{t.home.storySuggested}</span>
            <span className="block text-[15.5px] font-bold">{t.home.story}</span>
          </span>
          <ChevronRightIcon size={18} className="text-ink-2" />
        </Link>
      )}

      {home.group ? (
        <Link
          viewTransition
          to="/group"
          className="mx-5 mt-3 flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-card hover:bg-sky/20"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sky text-action" aria-hidden="true">
            <UsersIcon size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 block text-[15.5px] leading-[21px] font-bold break-words">{t.group.homeTitle(home.group.name)}</span>
            <span className="block text-[13px] font-semibold text-ink-2">{t.group.homeSub(home.group.weekTotal, home.group.weekGoal)}</span>
            <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <span
                className="block h-full rounded-full bg-action"
                style={{ width: `${home.group.weekGoal ? Math.min(100, (home.group.weekTotal / home.group.weekGoal) * 100) : 0}%` }}
              />
            </span>
          </span>
          <ChevronRightIcon size={18} className="text-ink-2" />
        </Link>
      ) : (
        home.groupInvite && (
          <section className="mx-5 mt-3 flex items-center gap-3 rounded-card bg-aqua px-4 py-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-action" aria-hidden="true">
              <UsersIcon size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] leading-6 font-bold">{t.group.inviteCardTitle}</p>
              <p className="text-[13px] leading-[18px] text-ink-2">{t.group.inviteCardText}</p>
            </div>
            <ButtonLink to="/group" size="sm" className="h-9 shrink-0 px-3 text-[14px]">
              {t.group.inviteCardCta}
            </ButtonLink>
          </section>
        )
      )}

      <h2 className="mx-5 mt-6 text-[20px] font-bold">{t.moments.heading}</h2>
      <MomentList moments={moments} />

    </>
  );
}

/** "Where you left off": the run she left part-way, one tap from carrying on. */
function LeftOffCard({ moment }: { moment: MomentProgress }) {
  const who = moment.characterName ?? '';
  return (
    <section aria-labelledby="left-off" className="mx-5 mt-3 flex items-center gap-3 rounded-card border-2 border-action bg-surface px-3.5 py-3">
      {who ? (
        <Face character={{ name: who, role: 'Parent', initials: who.slice(0, 2).toUpperCase(), posterUrl: null }} className="size-14 shrink-0 overflow-hidden rounded-xl" />
      ) : (
        <MomentGlyph icon={moment.icon} size={52} />
      )}
      <div className="min-w-0 flex-1">
        <p id="left-off" className="text-[12.5px] font-bold tracking-wide text-action uppercase">{t.moments.leftOff}</p>
        <p className="text-[17px] leading-6 font-bold break-words">{moment.title}</p>
        <p className="text-[14px] leading-5 text-ink-2">{resumeLabel(moment)}</p>
      </div>
      <ButtonLink to={`/moments/${moment.id}`} size="md" className="shrink-0 px-5" aria-label={t.moments.continueA11y(moment.title)}>
        {t.moments.continue}
      </ButtonLink>
    </section>
  );
}

function TodayCard({ label, title, to, action }: { label: string; title: string; to: string; action: string }) {
  // The link names its destination too ("Start Morning Greeting…"), not just "Start".
  return (
    <section className="flex items-center gap-3 rounded-card border-2 border-action bg-surface px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-bold tracking-wide text-action uppercase">{label}</p>
        <p className="mt-0.5 text-[16.5px] leading-6 font-bold">{title}</p>
      </div>
      <ButtonLink to={to} size="md" className="shrink-0 px-4" aria-label={`${action} ${title}`}>
        {action}
        <span className="sr-only">{` ${title}`}</span>
      </ButtonLink>
    </section>
  );
}
