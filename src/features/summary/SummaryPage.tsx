import { useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { t } from '@/i18n';
import { useProgress, useStartRun, useSummary } from '@/hooks/queries';
import { useBack } from '@/hooks/useBack';
import { useLocationState } from '@/hooks/useLocationState';
import type { Summary } from '@/types/tutor';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { Button, ButtonLink } from '@/components/ui/Button';
import { HeroCard } from '@/components/ui/Card';
import { Confetti } from '@/components/ui/Confetti';
import { CheckIcon, TrendUpIcon } from '@/components/ui/Icons';
import { SaveLineButton } from '@/components/ui/SaveLineButton';
import { SpeakerButton } from '@/components/ui/SpeakerButton';
import { CategoryBadge, HighlightedText, ListenPill, SaidTry } from '@/features/conversation/ChatBubbles';
import { Face } from '@/features/conversation/Portrait';
import { slipsOf } from '@/lib/slips';
import type { JustFinishedState } from '@/features/conversation/useConversation';
import { momentHref } from '@/features/journey/path';
import { MomentIcon } from '@/features/journey/MomentIcon';
import { SnowflakeReward } from './SnowflakeReward';

/** The summary: right after finishing (Well done!), or her latest attempt when she comes back. */
export default function SummaryPage() {
  const { momentId = '' } = useParams();
  const navigate = useNavigate();
  const summary = useSummary(momentId);
  const progress = useProgress();
  const restart = useStartRun(momentId);
  const justFinished = useLocationState<JustFinishedState>()?.justFinished === true;
  const back = useBack('/');

  const { mutate: startRun } = restart;
  const redo = useCallback(() => {
    startRun({ restart: true }, { onSuccess: () => void navigate(`/moments/${momentId}`, { viewTransition: true }) });
  }, [startRun, navigate, momentId]);

  const goHome = useCallback(() => void navigate('/', { viewTransition: true }), [navigate]);
  const refetch = useCallback(() => void summary.refetch(), [summary]);

  const nextId = summary.data?.nextMomentId ?? null;
  const next = progress.data?.moments.find((m) => m.id === nextId);
  const moments = progress.data?.moments;
  const self = moments?.find((m) => m.id === momentId);
  const unlocked = summary.data?.unlocked ?? null;
  const unlockedMoment = unlocked ? moments?.find((m) => m.id === unlocked.id) : undefined;
  const nextHref = next ? momentHref(next) : null;

  return (
    <Screen>
      <AppHeader title={summary.data?.title ?? ''} onBack={back} />
      {summary.isPending ? (
        <LoadingBlock />
      ) : summary.error ? (
        <ErrorBlock error={summary.error} onRetry={refetch} />
      ) : (
        <main className="flex flex-1 flex-col px-5 pt-5 pb-[max(env(safe-area-inset-bottom),20px)]">
          {justFinished ? (
            <FinishedHero summary={summary.data} firstName={progress.data?.learner.firstName ?? ''} />
          ) : (
            <RevisitHero summary={summary.data} who={self?.characterName ?? null} />
          )}
          {justFinished && summary.data.snowflakes && <SnowflakeReward snowflakes={summary.data.snowflakes} />}
          <WentWell items={summary.data.wentWell} />
          <Improved summary={summary.data} />
          <PractiseList summary={summary.data} />
          {justFinished && unlocked && (
            <Link viewTransition to={`/moments/${unlocked.id}/learn`} className="mt-4 flex animate-rise items-center gap-3 rounded-card bg-mist px-4 py-3.5 hover:brightness-[0.98]">
              {unlockedMoment?.characterName ? (
                <Face character={{ name: unlockedMoment.characterName, role: 'Parent', initials: 'P', posterUrl: null }} className="size-14 shrink-0 overflow-hidden rounded-xl" />
              ) : (
                unlockedMoment && <MomentIcon icon={unlockedMoment.icon} size={52} />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold tracking-wide text-ok uppercase">{t.summary.nowOpenLabel}</span>
                <span className="block text-[18px] leading-6 font-bold break-words">{unlocked.title}</span>
                {unlockedMoment?.characterName && <span className="block text-[14.5px] text-ink-2">{unlockedMoment.characterName}</span>}
              </span>
            </Link>
          )}

          <div className="mt-6 flex gap-3">
            <Button variant="outline" className="flex-1" onClick={redo} disabled={restart.isPending} aria-busy={restart.isPending}>
              {t.summary.redo}
            </Button>
            {nextHref ? (
              <ButtonLink to={nextHref} className="flex-1">
                {t.summary.next}
              </ButtonLink>
            ) : (
              <Button className="flex-1" onClick={goHome}>
                {t.summary.backToJourney}
              </Button>
            )}
          </div>
          <ButtonLink to={`/moments/${momentId}/chat`} variant="ghost" size="md" className="mx-auto mt-2">
            {t.summary.seeChat}
          </ButtonLink>
          {restart.error && (
            <p role="alert" className="mt-1 text-center text-[13px] font-semibold text-stop">
              {restart.error.message}
            </p>
          )}
        </main>
      )}
    </Screen>
  );
}

function FinishedHero({ summary, firstName }: { summary: Summary; firstName: string }) {
  return (
    <section className="relative flex flex-col items-center text-center">
      <Confetti />
      <span className="flex size-[72px] animate-pop items-center justify-center rounded-full bg-ok text-surface" aria-hidden="true">
        <CheckIcon size={34} strokeWidth={3} />
      </span>
      <h2 className="mt-3 text-[28px] leading-9 font-bold">{t.summary.wellDone(firstName)}</h2>
      <p className="mt-1 text-[16px] text-ink-2">{t.summary.finished(summary.title)}</p>
      {summary.total > 0 && (
        <p className="mt-3 rounded-full bg-ok-bg px-4 py-1 text-[15.5px] font-bold text-ok">
          {t.summary.correctCount(summary.correct, summary.total)} · {summary.attempt === 1 ? t.summary.firstAttempt : t.summary.attemptN(summary.attempt)}
        </p>
      )}
    </section>
  );
}

function RevisitHero({ summary, who }: { summary: Summary; who: string | null }) {
  return (
    <HeroCard className="flex items-start gap-3 px-5 pt-4 pb-4">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold tracking-wide text-action uppercase">{t.summary.latestAttempt(summary.attempt, summary.attempt)}</p>
        <h2 className="mt-1 text-[24px] leading-8 font-bold">{t.summary.yourSummary}</h2>
        <p className="mt-1 text-[15.5px] leading-[22px] text-ink-2">{t.summary.latestTry(summary.title.split(/\s+at\s+/i)[0] ?? summary.title)}</p>
      </div>
      {who && (
        <figure className="flex shrink-0 flex-col items-center gap-1">
          <Face character={{ name: who, role: 'Parent', initials: 'P', posterUrl: null }} className="size-[72px] overflow-hidden rounded-xl" />
          <figcaption className="text-[13px] font-semibold text-ink-2">{who}</figcaption>
        </figure>
      )}
    </HeroCard>
  );
}

function WentWell({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="went-well" className="mt-6">
      <h2 id="went-well" className="text-[14px] font-bold tracking-wide text-ink-2 uppercase">
        {t.summary.wentWell}
      </h2>
      <ul className="mt-2 space-y-1.5">
        {items.map((line) => (
          <li key={line} className="flex items-start gap-2 text-[17px] leading-6 font-semibold text-ok">
            <CheckIcon size={17} strokeWidth={3} className="mt-1 shrink-0" />
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "You improved": more correct than last time, and the lines she got right after a slip. */
function Improved({ summary }: { summary: Summary }) {
  const items = summary.improved ?? [];
  const up = summary.previousCorrect !== null && summary.correct > summary.previousCorrect;
  if (!up && !items.length) return null;
  return (
    <section aria-labelledby="improved-heading" className="mt-6">
      <h2 id="improved-heading" className="text-[22px] font-bold">
        {t.summary.improvedTitle}
      </h2>
      {up && summary.previousCorrect !== null && (
        <p className="mt-1.5 flex items-start gap-2 text-[17px] leading-6 font-semibold text-ok">
          <TrendUpIcon size={20} className="mt-0.5 shrink-0" />
          {t.summary.improvedBy(summary.correct, summary.previousCorrect, summary.total)}
        </p>
      )}
      {items.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2.5">
          {items.map((item) => (
            <li key={`${item.turnId}:${item.when}`} className="rounded-card border border-line bg-surface px-4 py-3.5">
              <p className="text-[15.5px] leading-snug text-ink-2">
                <span className="mr-2 text-[13px] font-semibold tracking-wide uppercase">{item.when === 'again' ? t.summary.improvedAgain : t.summary.lastTimeLabel}</span>
                <HighlightedText text={item.before} phrases={item.beforeWrongs} underline />
              </p>
              <p className="mt-2 text-[19px] leading-snug font-bold text-ink">
                <span className="mr-2 text-[13px] font-semibold tracking-wide text-ok uppercase">{t.summary.thisTimeLabel}</span>
                <HighlightedText text={item.after} improved={item.words} />
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PractiseList({ summary }: { summary: Summary }) {
  // Every slip from every line, numbered, each with its own "You said → Try".
  const slips = summary.practise.flatMap((item) => slipsOf(item).map((slip, i) => ({ ...slip, transcript: item.transcript, key: `${item.turnId}:${i}` })));
  const together = summary.practise.filter((item) => item.corrected);
  return (
    <section aria-labelledby="practise-heading" className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="practise-heading" className="text-[22px] font-bold">
          {t.summary.sentencesToPractise(slips.length)}
        </h2>
        {slips.length > 0 && <span className="shrink-0 rounded-full bg-sky px-3 py-1 text-[14px] font-bold text-action">{t.summary.fromThisTry(slips.length)}</span>}
      </div>
      {slips.length === 0 ? (
        <p className="mt-3 rounded-card bg-ok-bg px-4 py-3 text-[15.5px] font-semibold text-ok">{t.summary.nothingToPractise}</p>
      ) : (
        <ol className="mt-3 flex flex-col gap-3">
          {slips.map((slip, i) => (
            <li key={slip.key} className="animate-rise rounded-card border border-line bg-surface px-4 pt-3.5 pb-4">
              <p className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-full bg-action text-[15px] font-bold text-on-action" aria-hidden="true">
                  {i + 1}
                </span>
                <CategoryBadge category={slip.category} />
              </p>
              <p className="sr-only">
                {t.summary.youSaid} {slip.transcript}. {t.summary.better} “{slip.better}”{slip.tip ? ` ${t.conversation.tip}: ${slip.tip}` : ''}
              </p>
              <div aria-hidden="true" className="mt-2.5">
                <SaidTry transcript={slip.transcript} fix={slip} tip={slip.tip} condensed={slips.length > 1} />
              </div>
              <div className="mt-3 flex items-center gap-2">
                <ListenPill text={slip.better} speechId={`summary:${slip.key}`} />
                <SaveLineButton text={slip.better} momentId={summary.momentId} className="ml-auto" />
              </div>
            </li>
          ))}
          {together.map((item) => (
            <li key={`${item.turnId}:together`} className="flex items-center gap-3 rounded-card border-2 border-ok-dot/50 bg-ok-bg/60 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-bold tracking-wide text-ok uppercase">{t.conversation.allTogether}</p>
                <p className="text-[16px] leading-snug font-bold">{item.corrected}</p>
              </div>
              <span className="flex shrink-0 flex-col gap-1.5">
                <SpeakerButton text={item.corrected ?? ''} speechId={`summary:${item.turnId}:together`} />
                <SaveLineButton text={item.corrected ?? ''} momentId={summary.momentId} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
