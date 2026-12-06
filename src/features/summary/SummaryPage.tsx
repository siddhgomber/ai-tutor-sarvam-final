import { useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { t } from '@/i18n';
import { useMoment, useProgress, useStartRun, useSummary } from '@/hooks/queries';
import { useBack } from '@/hooks/useBack';
import { useLocationState } from '@/hooks/useLocationState';
import type { MomentProgress, Summary } from '@/types/tutor';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ChangeBadge } from '@/features/english/ScoreCard';
import { Confetti } from '@/components/ui/Confetti';
import { CheckIcon } from '@/components/ui/Icons';
import { CategoryBadge, HighlightedText, SaidTry } from '@/features/conversation/ChatBubbles';
import { Face } from '@/features/conversation/Portrait';
import { slipsOf } from '@/lib/slips';
import type { JustFinishedState } from '@/features/conversation/useConversation';
import { momentHref } from '@/features/journey/path';
import { MomentIcon } from '@/features/journey/MomentIcon';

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
        <main className="flex flex-1 flex-col px-[15.4px] pt-[18.5px] pb-[max(env(safe-area-inset-bottom),22px)]">
          {justFinished ? (
            <FinishedHero summary={summary.data} firstName={progress.data?.learner.firstName ?? ''} />
          ) : (
            <RevisitHero summary={summary.data} />
          )}
          {summary.data.score && <ScoreLine move={summary.data.score} />}
          <WentWell items={summary.data.wentWell} />
          <Improved summary={summary.data} />
          <PractiseList summary={summary.data} />
          {justFinished && unlocked && <NowOpen id={unlocked.id} title={unlocked.title} icon={unlockedMoment?.icon} who={unlockedMoment?.characterName ?? null} />}

          <div className="mt-[22px] flex gap-[13px]">
            <Button variant="outline" className="h-[53.8px] flex-1 text-[16.4px]" onClick={redo} disabled={restart.isPending} aria-busy={restart.isPending}>
              {t.summary.redo}
            </Button>
            {nextHref ? (
              <ButtonLink to={nextHref} className="h-[53.8px] flex-1 text-[16.4px]">
                {t.summary.next}
              </ButtonLink>
            ) : (
              <Button className="h-[53.8px] flex-1 text-[16.4px]" onClick={goHome}>
                {t.summary.backToJourney}
              </Button>
            )}
          </div>
          <ButtonLink to={`/moments/${momentId}/chat`} variant="ghost" size="md" className="mx-auto mt-[6px] h-9 text-[16px]">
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
      <span className="flex size-[60px] animate-pop items-center justify-center rounded-full bg-ok-strong text-surface" aria-hidden="true">
        <CheckIcon size={28} strokeWidth={3} />
      </span>
      <h2 className="mt-[12.9px] text-[23.5px] leading-8 font-extrabold">{t.summary.wellDone(firstName)}</h2>
      <p className="mt-[0.5px] text-[15.1px] leading-5 text-ink-2">{t.summary.finished(summary.title)}</p>
      {summary.total > 0 && (
        <p className="mt-[7.4px] flex h-[35px] items-center rounded-full bg-ok-wash px-[16px] text-[14px] font-bold text-ok-strong">
          {t.summary.correctCount(summary.correct, summary.total)} · {summary.attempt === 1 ? t.summary.firstAttempt : t.summary.attemptN(summary.attempt)}
        </p>
      )}
    </section>
  );
}

/** Coming back to a moment: her latest score, and how it moved since the try before. */
function RevisitHero({ summary }: { summary: Summary }) {
  return (
    <section aria-label={t.summary.yourSummary} className="flex items-center justify-between gap-3 rounded-[20px] bg-aqua px-[16px] pt-[12.7px] pb-[14px]">
      <h2 className="text-[22px] leading-7 font-bold">{t.summary.yourSummary}</h2>
      {summary.total > 0 && (
        <p className="text-right">
          <span className="block text-[26.4px] leading-8 font-extrabold text-ok-strong">{t.summary.scoreOf(summary.correct, summary.total)}</span>
          <span className="block text-[13.2px] leading-5 font-semibold text-ink-2">{t.summary.scoreSub(summary.previousCorrect)}</span>
        </p>
      )}
    </section>
  );
}

/** How this conversation moved her English score: the score, and the change (green up, red down). */
function ScoreLine({ move }: { move: NonNullable<Summary['score']> }) {
  const change = move.after - move.before;
  return (
    <Link viewTransition to="/progress" className="mt-[14px] flex items-center justify-between gap-3 rounded-[16px] border-[1.5px] border-edge bg-surface px-[15px] py-[11px] hover:bg-panel">
      <span className="text-[15px] leading-5 font-bold text-ink">
        {t.english.summaryLine} <span className="text-[19px] font-extrabold">{move.after}</span>
        <span className="text-ink-2">{t.english.outOf}</span>
      </span>
      <ChangeBadge change={change} label={t.english.change(change)} a11y={t.english.changeA11y(change)} />
    </Link>
  );
}

/** "Now open": the moment this one unlocked, with who she'll meet there. */
function NowOpen({ id, title, icon, who }: { id: string; title: string; icon?: MomentProgress['icon']; who: string | null }) {
  const moment = useMoment(id);
  const where = moment.data?.scene.split(/,\s*/)[0] ?? who ?? '';
  return (
    <Link viewTransition to={`/moments/${id}/learn`} className="mt-[17px] flex animate-rise items-center gap-[14px] rounded-[16px] bg-panel px-[13px] py-[15px] hover:brightness-[0.98]">
      {who ? (
        <Face character={{ name: who, role: 'Parent', initials: 'P', posterUrl: null }} className="size-[46px] shrink-0 overflow-hidden rounded-[4px]" />
      ) : (
        icon && <MomentIcon icon={icon} size={46} />
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[12.3px] leading-4 font-semibold tracking-[0.03em] text-ok-strong uppercase">{t.summary.nowOpenLabel}</span>
        <span className="mt-[2px] block text-[16.9px] leading-6 font-bold break-words">{title}</span>
        {where && <span className="block text-[13.5px] leading-5 text-ink-2">{where}</span>}
      </span>
    </Link>
  );
}

function WentWell({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="went-well" className="mt-[15.3px]">
      <h2 id="went-well" className="text-[12.2px] leading-4 font-semibold tracking-[0.03em] text-ink-2 uppercase">
        {t.summary.wentWell}
      </h2>
      <ul className="mt-[6.9px] space-y-[5.5px]">
        {items.map((line) => (
          <li key={line} className="flex items-start gap-[9px] text-[14.7px] leading-[20.6px] font-bold text-ok-strong">
            <CheckIcon size={15} strokeWidth={3} className="mt-[3px] shrink-0" />
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "You improved": the lines she got right after a slip, last time against this time. */
function Improved({ summary }: { summary: Summary }) {
  const items = summary.improved ?? [];
  if (!items.length) return null;
  return (
    <section aria-labelledby="improved-heading" className="mt-[22px]">
      <h2 id="improved-heading" className="text-[18.9px] leading-7 font-bold">
        {t.summary.improvedTitle}
      </h2>
      <ul className="mt-[11px] flex flex-col gap-[10px]">
        {items.map((item) => (
          <li key={`${item.turnId}:${item.when}`} className="rounded-[16px] border border-edge bg-surface px-[20px] pt-[19px] pb-[16px]">
            <p className="text-[14.5px] leading-5 text-ink-2">
              <span className="mr-[10px] text-[12.3px] font-semibold tracking-[0.02em] uppercase">{item.when === 'again' ? t.summary.improvedAgain : t.summary.lastTimeLabel}</span>
              <HighlightedText text={item.before} phrases={item.beforeWrongs} />
            </p>
            <p className="mt-[10px] text-[17.2px] leading-[27px] font-bold text-ink">
              <span className="mr-[10px] text-[12.3px] font-semibold tracking-[0.02em] text-ok-strong uppercase">{t.summary.thisTimeLabel}</span>
              <HighlightedText text={item.after} improved={item.words} />
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PractiseList({ summary }: { summary: Summary }) {
  // Every slip from every line, numbered, each with its own "You said → Try".
  const slips = summary.practise.flatMap((item) => slipsOf(item).map((slip, i) => ({ ...slip, transcript: item.transcript, key: `${item.turnId}:${i}` })));
  const together = summary.practise.filter((item) => item.corrected);
  return (
    <section aria-labelledby="practise-heading" className="mt-[20px]">
      <div className="flex items-center justify-between gap-3">
        <h2 id="practise-heading" className="text-[18.9px] leading-7 font-bold">
          {t.summary.sentencesToPractise}
        </h2>
        {slips.length > 0 && <span className="flex h-[27px] shrink-0 items-center rounded-full bg-action-wash-2 px-[11px] text-[13.4px] font-bold text-action">{t.summary.fromThisTry(slips.length)}</span>}
      </div>
      {slips.length === 0 ? (
        <p className="mt-3 rounded-card bg-ok-bg px-4 py-3 text-[15.5px] font-semibold text-ok">{t.summary.nothingToPractise}</p>
      ) : (
        <ol className="mt-[7.9px] flex flex-col gap-[10px]">
          {slips.map((slip, i) => (
            <li key={slip.key} className="animate-rise rounded-[16px] border border-edge bg-surface px-[14.6px] pt-[14px] pb-[14px]">
              <p className="flex items-center gap-[10px]">
                <span className="flex size-[23px] items-center justify-center rounded-full bg-action text-[13px] font-bold text-on-action" aria-hidden="true">
                  {i + 1}
                </span>
                <CategoryBadge category={slip.category} />
              </p>
              <p className="sr-only">
                {t.summary.youSaid} {slip.transcript}. {t.summary.better} “{slip.better}”{slip.tip ? ` ${t.conversation.tip}: ${slip.tip}` : ''}
              </p>
              <div aria-hidden="true" className="mt-[10px]">
                <SaidTry transcript={slip.transcript} fix={slip} tip={slip.tip} condensed={slips.length > 1} summary />
              </div>
            </li>
          ))}
          {together.map((item) => (
            <li key={`${item.turnId}:together`} className="flex items-center gap-3 rounded-card border-2 border-ok-dot/50 bg-ok-bg/60 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-bold tracking-wide text-ok uppercase">{t.conversation.allTogether}</p>
                <p className="text-[16px] leading-snug font-bold">{item.corrected}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
