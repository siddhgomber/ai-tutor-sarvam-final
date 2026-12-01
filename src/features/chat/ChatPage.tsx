import { useParams } from 'react-router';
import { t } from '@/i18n';
import { useMoment, useRun } from '@/hooks/queries';
import { useBack } from '@/hooks/useBack';
import { useLocationState } from '@/hooks/useLocationState';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen, ScreenFooter } from '@/components/layout/Screen';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { ButtonLink } from '@/components/ui/Button';
import { ParentBubble, UserBubble } from '@/features/conversation/ChatBubbles';
import type { JustFinishedState } from '@/features/conversation/useConversation';

/** The whole conversation after the last line (fixes folded under her words), then the summary. */
export default function ChatPage() {
  const { momentId = '' } = useParams();
  const moment = useMoment(momentId);
  const run = useRun(momentId);
  const justFinished = useLocationState<JustFinishedState>()?.justFinished === true;
  const back = useBack(`/moments/${momentId}/summary`);

  const title = moment.data?.title ?? '';
  const turns = moment.data ? (run.data ? moment.data.turns.filter((x) => run.data?.turnIds.includes(x.id)) : moment.data.turns) : [];
  const replies = run.data?.replies ?? [];
  const fixes = replies.filter((r) => r.feedback.fix).length;
  // The first fix is open, so she sees what a fix looks like; the rest fold away.
  const firstFix = replies.find((r) => r.feedback.fix)?.turnId;
  const error = moment.error ?? run.error;

  return (
    <Screen>
      <AppHeader title={title} onBack={back} />
      {moment.isPending || run.isPending ? (
        <LoadingBlock />
      ) : error || !moment.data ? (
        <ErrorBlock error={error} onRetry={() => void Promise.all([moment.refetch(), run.refetch()])} />
      ) : (
        <>
          <main className="flex-1 px-5 pt-4 pb-6">
            <h2 className="text-[22px] leading-7 font-bold">{t.chat.title(moment.data.character.name)}</h2>
            {replies.length > 0 && <p className="mt-0.5 text-[15.5px] text-ink-2">{t.chat.stats(replies.length, replies.length - fixes, fixes)}</p>}
            <p className="mt-4 rounded-card bg-mist px-4 py-3 text-[15px] leading-[22px] text-ink-2">
              <b className="font-bold text-ink">{t.chat.scene}</b> {moment.data.scene}
            </p>
            <ol className="mt-4 flex flex-col gap-3">
              {turns.map((turn) => {
                const reply = run.data?.replies.find((r) => r.turnId === turn.id);
                return [
                  <ParentBubble key={`${turn.id}-p`} character={moment.data.character} text={turn.parentLine} speechId={`final:${turn.id}`} />,
                  reply ? <UserBubble key={`${turn.id}-r`} reply={reply} defaultOpen={reply.turnId === firstFix} /> : null,
                ];
              })}
            </ol>
          </main>
          <ScreenFooter className="border-t border-line">
            <ButtonLink to={`/moments/${momentId}/summary`} state={justFinished ? { justFinished: true } : undefined} replace={justFinished} block>
              {t.chat.seeSummary}
            </ButtonLink>
          </ScreenFooter>
        </>
      )}
    </Screen>
  );
}
