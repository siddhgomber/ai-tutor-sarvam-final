import { useParams } from 'react-router';
import { t } from '@/i18n';
import { useMoment, useRun } from '@/hooks/queries';
import { useBack } from '@/hooks/useBack';
import { useLocationState } from '@/hooks/useLocationState';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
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
        <main className="flex-1 px-[15.4px] pt-[13.8px] pb-[25.4px]">
          <h2 className="text-[18.6px] leading-7 font-extrabold">{t.chat.title(moment.data.character.name)}</h2>
          {replies.length > 0 && <p className="-mt-[1.3px] text-[14px] leading-5 text-ink-2">{t.chat.stats(replies.length, replies.length - fixes, fixes)}</p>}
          <p className="mt-[12.9px] rounded-[14px] bg-panel px-[14.6px] pt-[8.4px] pb-[7.6px] text-[14px] leading-5 text-ink-2">
            <b className="font-bold text-ink">{t.chat.scene}</b> {moment.data.scene}
          </p>
          <ol className="mt-[10.9px] flex flex-col gap-[10.2px]">
            {turns.map((turn, i) => {
              const reply = run.data?.replies.find((r) => r.turnId === turn.id);
              return [
                <ParentBubble key={`${turn.id}-p`} character={moment.data.character} text={turn.parentLine} speechId={`final:${turn.id}`} named={i === 0} />,
                reply ? <UserBubble key={`${turn.id}-r`} reply={reply} defaultOpen={reply.turnId === firstFix} review /> : null,
              ];
            })}
          </ol>
          <div className="mt-[19px] -mx-[15.4px] border-t border-edge px-[15.4px] pt-[13.8px]">
            <ButtonLink to={`/moments/${momentId}/summary`} state={justFinished ? { justFinished: true } : undefined} replace={justFinished} block className="h-[52.3px] text-[16px]">
              {t.chat.seeSummary}
            </ButtonLink>
          </div>
        </main>
      )}
    </Screen>
  );
}
