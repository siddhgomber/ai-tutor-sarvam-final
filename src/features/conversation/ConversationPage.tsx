import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { useParams } from 'react-router';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import { useBack } from '@/hooks/useBack';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ApiError } from '@/api/types';
import type { Moment, Reply, Run } from '@/types/tutor';
import type { RecorderStatus } from '@/hooks/useRecorder';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { Button } from '@/components/ui/Button';
import { BottomSheet } from '@/components/ui/Controls';
import { ChatsIcon, ChevronRightIcon, EarIcon, MicIcon, MicOffIcon, RetryIcon, WifiOffIcon } from '@/components/ui/Icons';
import { Pill } from '@/components/ui/Pill';
import { ProgressBar } from '@/components/ui/Progress';
import { AvatarStage } from './AvatarStage';
import { CorrectionCard, LiveBubble, ParentBubble, UserBubble, WellSaidSheet } from './ChatBubbles';
import { HintPanel } from './HintPanel';
import { RetryCard } from './RetryCard';
import { lookFor, sceneFor } from './portraitLook';
import { parentLineAt, useConversation, type ConversationPhase } from './useConversation';

const isNetwork = (e: Error | null) => e instanceof ApiError && e.code === 'network';

/** Online / offline, from the browser. */
function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/**
 * The role-play: the conversation so far (the chat is open by default; "Hide chat" shows the parent's
 * picture and the scene instead), "Your turn" with a few words to start from, one big mic. A reply with
 * a slip gets a text reprompt and hints she can reveal, and she says it again (up to three tries); a
 * rude reply is asked to speak with compassion; a right reply gets "Well said!" (on screen: VANI is text
 * only), then Continue, and the parent answers aloud.
 */
export default function ConversationPage() {
  const { momentId = '' } = useParams();
  const c = useConversation(momentId);
  const back = useBack('/');
  const online = useOnline();
  const wide = useMediaQuery('(min-width: 900px)');
  // The chat is open by default: the whole conversation so far, with the parent's picture one tap away.
  const [chat, setChat] = useState(true);
  const [leaving, setLeaving] = useState(false);

  if (c.isLoading || c.error || !c.moment || !c.run || !c.turn) {
    return (
      <Screen>
        <AppHeader title={c.moment?.title ?? ''} onBack={back} />
        {c.error ? <ErrorBlock error={c.error} onRetry={c.retryLoad} /> : <LoadingBlock />}
      </Screen>
    );
  }

  const { moment, run, turn, phase } = c;
  const total = run.turnIds.length;
  const position = run.turnIndex + 1;
  const offline = !online || isNetwork(c.actionError);
  const micOff = c.micStatus === 'denied';
  const waiting = phase === 'turn' || phase === 'not-heard' || phase === 'redirect' || phase === 'requesting';
  const retrying = phase === 'retry' || (phase === 'requesting' && c.reply?.outcome === 'retry');
  const responseLabel = t.conversation.responseOf(position, total);
  const showStage = !chat && phase !== 'feedback';
  // A clean reply (S12): "Well said!" comes up as a sheet over the bottom of the conversation.
  const wellSaid = phase === 'feedback' && !c.isBaseline && Boolean(c.reply) && !c.reply?.feedback.fix && c.reply?.outcome !== 'moved_on';
  const askLeave = () => (run.turnIndex > 0 || run.replies.length > 0 || phase !== 'turn' ? setLeaving(true) : back());

  return (
    <Screen className="h-dvh min-h-0 min-[900px]:max-w-none">
      <AppHeader title={moment.title} onBack={askLeave} />

      <div className="flex min-h-0 flex-1 flex-col min-[900px]:flex-row">
      {/* Tablet and web (W01): the parent and the scene stay on the left, the conversation on the right. */}
      {wide && (
      <aside className="flex w-[548px] shrink-0 flex-col border-r border-edge bg-panel px-[24px] pt-[24px]">
        <AvatarStage
          character={moment.character}
          line={c.parentLine}
          speaking={c.speakingParent}
          compact={false}
          wide
          videoUrl={turn.videoUrl}
          scene={sceneFor(moment)}
          mood={turn.mood}
        />
        <p className="mt-[12px] rounded-[14px] bg-surface px-[14.6px] pt-[8.4px] pb-[7.6px] text-[14px] leading-5 text-ink-2">
          <b className="font-bold text-ink">{t.conversation.sceneLabel}:</b> {moment.scene}
        </p>
      </aside>
      )}
      <div className="flex min-h-0 flex-1 flex-col">
      <main className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 px-[15.4px] pt-[9.5px] min-[900px]:px-[24px] min-[900px]:pt-[18px]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[15.2px] leading-6 font-bold text-ink" aria-hidden="true">
              {responseLabel}
            </span>
            {c.quick && <Pill className="mr-auto shrink-0 text-[12px]">{t.conversation.quick}</Pill>}
            <button
              type="button"
              onClick={() => setChat((v) => !v)}
              aria-pressed={chat}
              className={cn(
                'mr-[0.8px] inline-flex h-[35.3px] shrink-0 items-center gap-[7px] rounded-full border-[1.5px] border-action pr-[14.5px] pl-[14px] text-[14px] font-bold transition-colors',
                chat ? 'bg-action text-on-action hover:bg-action-strong' : 'bg-surface text-action hover:bg-sky/50',
              )}
            >
              <ChatsIcon size={16} strokeWidth={2.2} />
              {chat ? t.conversation.hideChat : t.conversation.showChat}
            </button>
          </div>
          <ProgressBar value={position} max={total} label={responseLabel} className="mt-[8.2px] h-[5px] bg-edge" />
        </div>

        <Talk dep={`${run.turnIndex}:${phase}:${c.caption}:${chat}:${c.reply?.attempt ?? 0}:${c.hints.length}`}>
          {showStage && !wide && (
            <div>
            <AvatarStage
              character={moment.character}
              line={c.parentLine}
              speaking={c.speakingParent}
              compact={false}
              videoUrl={turn.videoUrl}
              scene={sceneFor(moment)}
              mood={turn.mood}
            />
            </div>
          )}
          {/* The scene stays in view with the chat open too (the chat is open by default). */}
          {!wide && phase !== 'feedback' && (
            <p className="mt-[10.8px] rounded-[14px] bg-panel px-[14.6px] pt-[8.4px] pb-[7.6px] text-[14px] leading-5 text-ink-2">
              <b className="font-bold text-ink">{t.conversation.sceneLabel}:</b> {moment.scene}
            </p>
          )}

          <Transcript
            moment={moment}
            run={run}
            phase={phase}
            reply={c.reply}
            caption={c.caption}
            all={chat || phase === 'feedback'}
            chat={chat}
            baseline={c.isBaseline}
          />

          {phase === 'listening' && (
            <p className="mt-[1.6px] mr-[4.6px] flex items-center justify-end gap-[6px] text-[13.4px] leading-5 font-semibold text-stop" role="status">
              <span className="size-[8px] animate-pulse rounded-full bg-stop" aria-hidden="true" />
              {t.conversation.recordingTitle} · {t.conversation.recordingSub}
            </p>
          )}
          {phase === 'checking' && <p className="sr-only" role="status">{t.conversation.checking}</p>}

          {retrying && c.reply && (
            <div className="mt-[11.5px]">
              <RetryCard key={`${c.reply.turnId}:${c.reply.attempt}`} reply={c.reply} hints={c.hints} hintsAvailable={c.hintsAvailable} onHint={c.nextHint} busy={c.hintBusy} error={c.hintError} />
            </div>
          )}

          {phase === 'feedback' && c.reply && !c.isBaseline && !wellSaid && (
            <div className="mt-[11.5px] flex flex-col gap-[11.5px]">
              {c.reply.outcome === 'moved_on' && c.reply.answer && <MovedOn reply={c.reply} />}
              <CorrectionCard reply={c.reply} />
            </div>
          )}

          {waiting && (
            <div className="mt-[8.6px] flex flex-col items-start gap-3">
              {offline ? (
                <OfflineCard position={position} onRetry={() => void c.startRecording()} />
              ) : micOff ? (
                <MicOffCard onRetry={() => void c.startRecording()} />
              ) : phase === 'not-heard' ? (
                <Notice icon={<EarIcon size={20} strokeWidth={2.4} />} title={t.conversation.notHeardTitle} body={t.conversation.notHeardBody} alert />
              ) : phase === 'redirect' && c.reply?.reprompt ? (
                <Notice
                  icon={<ChatsIcon size={20} strokeWidth={2.2} />}
                  title={c.reply.redirectReason === 'rude' ? t.conversation.rudeTitle : t.conversation.redirectTitle}
                  body={c.reply.reprompt}
                  alert
                />
              ) : (
                <div className="w-full">
                  <HintPanel key={turn.id} hint={turn.hint} />
                </div>
              )}
            </div>
          )}
        </Talk>
      </main>

      {wellSaid && c.reply ? (
        <WellSaidSheet
          reply={c.reply}
          busy={c.advancing}
          onContinue={() => {
            requestMicFocus();
            c.goOn();
          }}
        />
      ) : (
        <Footer c={c} offline={offline} micOff={micOff} />
      )}
      </div>
      </div>
      <Announcer phase={phase} reply={c.reply} />

      <BottomSheet open={leaving} title={t.conversation.leaveTitle} onClose={() => setLeaving(false)}>
        <p className="mx-auto mt-[6.9px] max-w-[320px] text-[15.5px] leading-[22px] text-ink-2">{t.conversation.leaveBody(position)}</p>
        <Button block className="mt-[14.9px] h-[52.3px] text-[16px]" onClick={() => setLeaving(false)}>
          {t.conversation.keepPractising}
        </Button>
        <button type="button" onClick={back} className="mt-[12.5px] h-11 w-full rounded-full text-[16px] font-bold text-leave hover:bg-danger-wash">
          {t.conversation.leaveForNow}
        </button>
      </BottomSheet>
    </Screen>
  );
}

/** The scrolling middle of the screen; keeps the newest words in view. */
function Talk({ dep, children }: { dep: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [dep]);
  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto px-[15.4px] pt-[10px] pb-[13.5px] min-[900px]:px-[24px]">
      {children}
    </div>
  );
}

function Notice({ icon, title, body, alert, tone = 'grey', children }: { icon: ReactNode; title: string; body: string; alert?: boolean; tone?: 'grey' | 'white'; children?: ReactNode }) {
  return (
    <section role={alert ? 'alert' : undefined} className={cn('w-full rounded-[14px] px-[13px] pt-[14px] pb-[16px]', tone === 'white' ? 'border border-edge bg-surface' : 'bg-panel')}>
      <div className="flex items-start gap-[13px]">
        <span className={cn('flex size-[44px] shrink-0 items-center justify-center rounded-full', tone === 'white' ? 'bg-panel text-ink' : 'bg-surface text-action')} aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] leading-6 font-bold">{title}</h2>
          <p className="mt-[1.5px] text-[14px] leading-5 text-ink-2">{body}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function OfflineCard({ position, onRetry }: { position: number; onRetry: () => void }) {
  return (
    <Notice icon={<WifiOffIcon size={20} className="text-ink" />} title={t.conversation.offlineTitle} body={t.conversation.offlineBody(position)} alert>
      <Button variant="outline" block className="mt-[11.6px] h-[50px] text-[16px]" onClick={onRetry}>
        <RetryIcon size={17} />
        {t.conversation.tryAgain}
      </Button>
    </Notice>
  );
}

function MicOffCard({ onRetry }: { onRetry: () => void }) {
  return (
    <Notice tone="white" icon={<MicOffIcon size={20} />} title={t.conversation.micOffTitle} body={t.conversation.micOffBody} alert>
      <Button block className="mt-[12.4px] h-[47.7px] text-[16px]" onClick={onRetry}>
        {t.conversation.openSettings}
      </Button>
    </Notice>
  );
}

function Transcript({
  moment,
  run,
  phase,
  reply,
  caption,
  all,
  chat,
  baseline,
}: {
  moment: Moment;
  run: Run;
  phase: ConversationPhase;
  reply: Reply | null;
  caption: string;
  /** The whole conversation so far ("Show chat"), else just this line. */
  all: boolean;
  chat: boolean;
  baseline: boolean;
}) {
  const items = run.turnIds
    .slice(0, run.turnIndex + 1)
    .map((id) => moment.turns.find((x) => x.id === id))
    .filter((x): x is Moment['turns'][number] => Boolean(x));
  const plain = (r: Reply): Reply => ({ ...r, feedback: { ...r.feedback, fix: null, moreFixes: [] } });
  const lineOf = (turnId: string, scripted: string) => parentLineAt(run, run.turnIds.indexOf(turnId), scripted);
  const shown = all && phase !== 'feedback' ? items : items.slice(-1);
  // While she speaks (and while VANI reads it) the parent's face steps aside for her words.
  const speaking = !chat && (phase === 'listening' || phase === 'checking');

  return (
    <ol aria-label={t.conversation.chatLabel} className={cn('flex flex-col', chat ? 'mt-[14px] gap-[11px]' : 'mt-[15.5px] gap-[9.2px]')}>
      {shown.map((turn) => {
        const isCurrent = turn.id === items[items.length - 1]?.id;
        const past = run.replies.find((r) => r.turnId === turn.id);
        const parent = (
          <ParentBubble key={`${turn.id}-p`} character={moment.character} text={lineOf(turn.id, turn.parentLine)} speechId={`chat:${turn.id}`} named={isCurrent} face={!speaking} />
        );
        if (!isCurrent) return [parent, past ? <UserBubble key={`${turn.id}-r`} reply={baseline ? plain(past) : past} showCorrection={!baseline} /> : null];
        let mine: ReactNode = null;
        if (phase === 'listening' || phase === 'checking') {
          mine = <LiveBubble key={`${turn.id}-live`} text={caption} active={phase === 'listening'} />;
        } else if ((phase === 'feedback' || phase === 'retry' || phase === 'redirect') && reply) {
          // The verdict card (or the reprompt) sits right under her words.
          mine = <UserBubble key={`${turn.id}-now-${reply.attempt}`} reply={baseline ? plain(reply) : reply} showCorrection={false} />;
        }
        return [parent, mine];
      })}
    </ol>
  );
}

/** After three tries: "Let's keep going. Here is one way to say it:" and her reply, put right. */
function MovedOn({ reply }: { reply: Reply }) {
  return (
    <section aria-label={t.conversation.movedOnTitle} className="animate-rise rounded-[18px] bg-aqua px-[13.7px] pt-[11px] pb-[13.5px]">
      <h2 className="text-[14.3px] leading-6 font-semibold text-ink-2">{reply.reprompt ?? t.conversation.movedOnTitle}</h2>
      <p className="mt-[0.5px] text-[16.4px] leading-[23.1px] font-bold text-ink">“{reply.answer}”</p>
    </section>
  );
}

type Conversation = ReturnType<typeof useConversation>;

function BigMic({ label, onClick, disabled, busy, tone = 'go', ref, children }: { label: string; onClick?: () => void; disabled?: boolean; busy?: boolean; tone?: 'go' | 'idle'; ref?: Ref<HTMLButtonElement>; children: ReactNode }) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy}
      aria-label={label}
      className={cn(
        'flex size-[76px] items-center justify-center rounded-full transition-transform duration-75 active:scale-95',
        tone === 'go' ? 'bg-action text-on-action hover:bg-action-strong' : 'bg-bar-off text-surface',
        busy && 'animate-pulse',
      )}
    >
      {children}
    </button>
  );
}

const MIC = <MicIcon size={30} strokeWidth={2.3} />;

/**
 * Keyboard flow: after "Say it again" or "Continue", the mic takes focus as soon as it can be used
 * (once the parent has finished her line), so she can reply with Enter or Space.
 */
let micFocusPending = false;
function requestMicFocus() {
  micFocusPending = true;
}

function Footer({ c, offline, micOff }: { c: Conversation; offline: boolean; micOff: boolean }) {
  const { phase } = c;
  const requesting = phase === 'requesting';
  const micRef = useRef<HTMLButtonElement>(null);
  const micReady = (phase === 'turn' || phase === 'retry' || phase === 'redirect') && !c.speakingParent && !offline && !micOff;
  useEffect(() => {
    if (!micReady || !micFocusPending) return;
    micFocusPending = false;
    micRef.current?.focus();
  }, [micReady]);

  let title: ReactNode = null;
  let sub: ReactNode = null;
  let main: ReactNode;
  let extra: ReactNode = null;

  if (phase === 'feedback') {
    return (
      <footer className="shrink-0 border-t border-edge bg-surface pt-[56px] pb-[max(env(safe-area-inset-bottom),15px)]">
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => {
              requestMicFocus();
              c.goOn();
            }}
            disabled={c.advancing}
            aria-busy={c.advancing}
            className="flex h-[55.4px] w-[164.6px] items-center justify-center gap-[10px] rounded-full bg-action pl-[2px] text-[18px] font-bold text-on-action hover:bg-action-strong disabled:opacity-60"
          >
            {t.conversation.continue}
            <ChevronRightIcon size={19} strokeWidth={2.8} />
          </button>
        </div>
      </footer>
    );
  } else if (phase === 'listening') {
    title = t.conversation.speakPace;
    sub = t.conversation.speakPaceSub;
    main = (
      <BigMic label={t.conversation.stopRecording} onClick={() => void c.stopRecording()}>
        <span className="size-[24px] rounded-[5px] bg-surface" aria-hidden="true" />
      </BigMic>
    );
    extra = (
      <button type="button" className="mt-[5px] mb-[4.6px] inline-flex h-[24px] items-center gap-[9px] rounded-full text-[16.4px] font-bold text-action hover:underline" onClick={c.startOver}>
        <RetryIcon size={16} strokeWidth={2.6} />
        {t.conversation.startOver}
      </button>
    );
  } else if (phase === 'checking') {
    title = t.conversation.oneMoment;
    sub = t.conversation.readingYou;
    main = (
      <BigMic label={t.conversation.checking} disabled tone="idle">
        {MIC}
      </BigMic>
    );
  } else if (offline) {
    main = (
      <BigMic label={t.conversation.startRecording} disabled tone="idle">
        {MIC}
      </BigMic>
    );
  } else if (micOff) {
    title = t.conversation.placeSaved;
    sub = t.conversation.micOffFooter;
    main = (
      <BigMic label={t.conversation.startRecording} disabled tone="idle">
        {MIC}
      </BigMic>
    );
  } else if (c.speakingParent) {
    title = t.conversation.listenFirst;
    sub = t.conversation.listenFirstSub(c.moment ? lookFor(c.moment.character).kind === 'man' : false);
    main = (
      <BigMic label={t.conversation.startRecording} disabled tone="idle">
        {MIC}
      </BigMic>
    );
  } else {
    const again = phase === 'retry' || phase === 'redirect' || (requesting && Boolean(c.reply));
    title = again ? t.conversation.sayItOnceMore : t.conversation.tapToSpeak;
    sub = requesting
      ? t.conversation.waitingForMic
      : phase === 'not-heard'
        ? t.conversation.nothingSaved
        : again
          ? null
          : (c.moment?.lesson?.callTip ?? '') || t.conversation.accentNote;
    main = (
      <BigMic
        ref={micRef}
        label={t.conversation.startRecording}
        onClick={() => void c.startRecording()}
        disabled={requesting}
        busy={requesting}
      >
        {MIC}
      </BigMic>
    );
  }

  const said = title || sub || extra || c.actionError || c.micStatus === 'unsupported' || c.micStatus === 'error';
  return (
    <footer className="shrink-0 bg-surface">
      {said && (
        <div className="px-4 pb-[5.9px] text-center">
          {title && <p className="text-[17px] leading-6 font-bold text-ink">{title}</p>}
          {sub && <p className="mt-[1.3px] text-[14px] leading-5 text-ink-2">{sub}</p>}
          <MicMessage status={c.micStatus} />
          {c.actionError && !isNetwork(c.actionError) && (
            <p role="alert" className="mt-1 text-[13.5px] font-semibold text-stop">
              {c.actionError.message}
            </p>
          )}
          {extra && <div className="flex justify-center">{extra}</div>}
        </div>
      )}
      {main && (
        <div className="flex justify-center border-t border-edge pt-[11.6px] pb-[max(env(safe-area-inset-bottom),14.8px)]">{main}</div>
      )}
    </footer>
  );
}

function MicMessage({ status }: { status: RecorderStatus }) {
  const problem = status === 'unsupported' ? t.conversation.micUnsupported : status === 'error' ? t.conversation.micError : null;
  if (!problem) return null;
  return (
    <p role="alert" className="mx-auto mt-1 max-w-[320px] text-center text-[13.5px] font-semibold text-stop">
      {problem}
    </p>
  );
}

/** Screen-reader announcements for phase changes. */
function Announcer({ phase, reply }: { phase: ConversationPhase; reply: Reply | null }) {
  let message = '';
  if (phase === 'listening') message = t.conversation.listening;
  else if (phase === 'checking') message = t.conversation.checking;
  else if (phase === 'not-heard') message = t.conversation.notHeardTitle;
  else if ((phase === 'retry' || phase === 'redirect') && reply?.reprompt) message = reply.reprompt;
  else if (phase === 'feedback' && reply) {
    const fix = reply.feedback.fix;
    const movedOn = reply.reprompt && reply.answer ? `${reply.reprompt} ${reply.answer}` : null;
    message = [movedOn, ...reply.feedback.positives, fix ? `${t.conversation.grammarFix}: ${fix.better}` : t.conversation.wellSaidTitle]
      .filter(Boolean)
      .map((x) => String(x).replace(/[.!?:]+$/, ''))
      .join('. ');
  }
  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {message}
    </p>
  );
}
