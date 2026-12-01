import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import { useBack } from '@/hooks/useBack';
import { ApiError } from '@/api/types';
import type { Moment, Reply, Run } from '@/types/tutor';
import type { RecorderStatus } from '@/hooks/useRecorder';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { Button } from '@/components/ui/Button';
import { BottomSheet } from '@/components/ui/Controls';
import { ChatsIcon, ChevronRightIcon, EarIcon, MicIcon, MicOffIcon, RetryIcon, StopIcon, WifiOffIcon } from '@/components/ui/Icons';
import { Pill } from '@/components/ui/Pill';
import { ProgressBar } from '@/components/ui/Progress';
import { AvatarStage } from './AvatarStage';
import { CorrectionCard, LiveBubble, ParentBubble, UserBubble } from './ChatBubbles';
import { HintPanel } from './HintPanel';
import { sceneFor } from './portraitLook';
import { useConversation, type ConversationPhase } from './useConversation';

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
 * The role-play: the parent on screen with the scene and her line, "Your turn" with a few words to
 * start from, one big mic. Her reply gets a grammar fix or "Well said!" right under her words, then
 * Continue. "Show chat" swaps the picture for the whole conversation so far.
 */
export default function ConversationPage() {
  const { momentId = '' } = useParams();
  const c = useConversation(momentId);
  const back = useBack('/');
  const online = useOnline();
  const [chat, setChat] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [fullAnswer, setFullAnswer] = useState(false);
  const turnId = c.turn?.id;
  useEffect(() => setFullAnswer(false), [turnId]);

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
  const waiting = phase === 'turn' || phase === 'not-heard' || phase === 'requesting';
  const responseLabel = t.conversation.responseOf(position, total);
  const showStage = !chat && phase !== 'feedback';
  const sayAgain = () => {
    c.sayItAgain();
    if (c.typing) requestTypingFocus();
  };
  const askLeave = () => (run.turnIndex > 0 || run.replies.length > 0 || phase !== 'turn' ? setLeaving(true) : back());

  return (
    <Screen className="h-dvh min-h-0">
      <AppHeader title={moment.title} onBack={askLeave} />

      <main className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 px-5 pt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[17px] font-bold text-ink" aria-hidden="true">
              {responseLabel}
            </span>
            {c.quick && <Pill className="mr-auto shrink-0 text-[12px]">{t.conversation.quick}</Pill>}
            <button
              type="button"
              onClick={() => setChat((v) => !v)}
              aria-pressed={chat}
              className={cn(
                'inline-flex h-10 shrink-0 items-center gap-2 rounded-full border-2 border-action px-4 text-[16px] font-bold transition-colors',
                chat ? 'bg-action text-on-action hover:bg-action-strong' : 'bg-surface text-action hover:bg-sky/50',
              )}
            >
              <ChatsIcon size={18} />
              {chat ? t.conversation.hideChat : t.conversation.showChat}
            </button>
          </div>
          <ProgressBar value={position} max={total} label={responseLabel} className="mt-3" />
        </div>

        <Talk dep={`${run.turnIndex}:${phase}:${c.caption}:${chat}:${c.reply?.attempt ?? 0}`}>
          {showStage && (
            <div className="-mx-4">
              <AvatarStage
                character={moment.character}
                line={turn.parentLine}
                speaking={c.speakingParent}
                compact={false}
                videoUrl={turn.videoUrl}
                scene={sceneFor(moment)}
                mood={turn.mood}
                thinking={phase === 'checking'}
                onHearAgain={waiting && !c.speakingParent ? c.hearAgain : undefined}
              />
            </div>
          )}
          {showStage && phase !== 'listening' && phase !== 'checking' && (
            <p className="mt-3 rounded-card bg-mist px-4 py-3 text-[15px] leading-[22px] text-ink-2">
              <b className="font-bold text-ink">{t.conversation.sceneLabel}:</b> {moment.scene}
            </p>
          )}

          <Transcript moment={moment} run={run} phase={phase} reply={c.reply} caption={c.caption} all={chat || phase === 'feedback'} baseline={c.isBaseline} onSayAgain={sayAgain} />

          {phase === 'checking' && (
            <p className="mt-2 flex items-center justify-end gap-2 text-[14.5px] font-semibold text-ink-2" role="status">
              <span className="flex gap-1" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="size-2 animate-bounce rounded-full bg-action" style={{ animationDelay: `${i * 140}ms`, opacity: 1 - i * 0.3 }} />
                ))}
              </span>
              {t.conversation.checking}
            </p>
          )}

          {phase === 'feedback' && c.reply && !c.isBaseline && (
            <div className="mt-3">
              <CorrectionCard reply={c.reply} momentId={moment.id} onRetry={sayAgain} />
            </div>
          )}

          {waiting && (
            <div className="mt-3 flex flex-col items-start gap-3">
              {offline ? (
                <OfflineCard position={position} onRetry={() => void c.startRecording()} />
              ) : micOff && !c.typing ? (
                <MicOffCard onRetry={() => void c.startRecording()} onType={() => {
                  c.setTyping(true);
                  requestTypingFocus();
                }} />
              ) : (
                <>
                  {!c.speakingParent && (
                    <Pill className="gap-1.5 px-3 py-1 text-[15px]">
                      <MicIcon size={16} />
                      {t.conversation.yourTurn}
                    </Pill>
                  )}
                  {phase === 'not-heard' ? (
                    <Notice icon={<EarIcon size={22} />} title={t.conversation.notHeardTitle} body={t.conversation.notHeardBody} alert />
                  ) : c.typing || c.speakingParent ? null : (
                    // The suggestion waits until she has heard the parent out.
                    <div className="w-full">
                      <HintPanel key={turn.id} hint={turn.hint} turnId={turn.id} redo={run.runNumber > 1 && !c.isBaseline} onReveal={setFullAnswer} />
                    </div>
                  )}
                  {c.typing && <TypingBox key={turn.id} onSend={c.sendTyped} />}
                </>
              )}
            </div>
          )}
        </Talk>
      </main>

      <Footer c={c} offline={offline} micOff={micOff} fullAnswer={fullAnswer} />
      <Announcer phase={phase} reply={c.reply} />

      <BottomSheet open={leaving} title={t.conversation.leaveTitle} onClose={() => setLeaving(false)}>
        <p className="mx-auto mt-2 max-w-[300px] text-[15.5px] leading-[22px] text-ink-2">{t.conversation.leaveBody(position)}</p>
        <Button block className="mt-6" onClick={() => setLeaving(false)}>
          {t.conversation.keepPractising}
        </Button>
        <button type="button" onClick={back} className="mt-3 h-11 w-full rounded-full text-[17px] font-bold text-danger-ink hover:bg-danger-wash">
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
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-4">
      {children}
    </div>
  );
}

function Notice({ icon, title, body, alert, children }: { icon: ReactNode; title: string; body: string; alert?: boolean; children?: ReactNode }) {
  return (
    <section role={alert ? 'alert' : undefined} className="w-full rounded-card bg-mist px-4 py-4">
      <div className="flex items-start gap-3.5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-action" aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] leading-6 font-bold">{title}</h2>
          <p className="mt-0.5 text-[15px] leading-[22px] text-ink-2">{body}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function OfflineCard({ position, onRetry }: { position: number; onRetry: () => void }) {
  return (
    <Notice icon={<WifiOffIcon size={20} className="text-ink" />} title={t.conversation.offlineTitle} body={t.conversation.offlineBody(position)} alert>
      <Button variant="outline" block className="mt-4" onClick={onRetry}>
        <RetryIcon size={18} />
        {t.conversation.tryAgain}
      </Button>
    </Notice>
  );
}

function MicOffCard({ onRetry, onType }: { onRetry: () => void; onType: () => void }) {
  return (
    <Notice icon={<MicOffIcon size={20} className="text-stop" />} title={t.conversation.micOffTitle} body={t.conversation.micOffBody} alert>
      <Button block className="mt-4" onClick={onRetry}>
        {t.conversation.tryAgain}
      </Button>
      <Button variant="ghost" size="md" block className="mt-1" onClick={onType}>
        {t.conversation.typeInstead}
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
  baseline,
  onSayAgain,
}: {
  moment: Moment;
  run: Run;
  phase: ConversationPhase;
  reply: Reply | null;
  caption: string;
  /** The whole conversation so far ("Show chat"), else just this line. */
  all: boolean;
  baseline: boolean;
  onSayAgain: () => void;
}) {
  const items = run.turnIds
    .slice(0, run.turnIndex + 1)
    .map((id) => moment.turns.find((x) => x.id === id))
    .filter((x): x is Moment['turns'][number] => Boolean(x));
  const plain = (r: Reply): Reply => ({ ...r, feedback: { ...r.feedback, fix: null, moreFixes: [] } });
  const shown = all && phase !== 'feedback' ? items : items.slice(-1);

  return (
    <ol aria-label={t.conversation.chatLabel} className="mt-3 flex flex-col gap-3">
      {shown.map((turn) => {
        const isCurrent = turn.id === items[items.length - 1]?.id;
        const past = run.replies.find((r) => r.turnId === turn.id);
        const parent = <ParentBubble key={`${turn.id}-p`} character={moment.character} text={turn.parentLine} speechId={`chat:${turn.id}`} />;
        if (!isCurrent) return [parent, past ? <UserBubble key={`${turn.id}-r`} reply={baseline ? plain(past) : past} showCorrection={!baseline} /> : null];
        let mine: ReactNode = null;
        if (phase === 'listening' || phase === 'checking') {
          mine = <LiveBubble key={`${turn.id}-live`} text={caption} active={phase === 'listening'} />;
        } else if (phase === 'feedback' && reply) {
          // The verdict card sits right under her words.
          mine = <UserBubble key={`${turn.id}-now`} reply={baseline ? plain(reply) : reply} showCorrection={false} onSayAgain={onSayAgain} />;
        }
        return [parent, mine];
      })}
    </ol>
  );
}

type Conversation = ReturnType<typeof useConversation>;

function BigMic({ label, onClick, disabled, busy, tone = 'go', level = 0, children }: { label: string; onClick?: () => void; disabled?: boolean; busy?: boolean; tone?: 'go' | 'idle'; level?: number; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy}
      aria-label={label}
      className={cn(
        'flex size-[72px] items-center justify-center rounded-full transition-[transform,box-shadow] duration-75 active:scale-95',
        tone === 'go' ? 'bg-action text-on-action hover:bg-action-strong' : 'bg-line text-surface',
        busy && 'animate-pulse',
      )}
      style={tone === 'go' && level > 0 ? { boxShadow: `0 0 0 ${Math.round(level * 12)}px rgb(0 62 242 / 0.16), 0 0 0 ${Math.round(level * 22)}px rgb(0 62 242 / 0.07)` } : undefined}
    >
      {children}
    </button>
  );
}

function Footer({ c, offline, micOff, fullAnswer }: { c: Conversation; offline: boolean; micOff: boolean; fullAnswer: boolean }) {
  const { phase } = c;
  const level = c.levels.length ? c.levels.reduce((a, b) => a + b, 0) / c.levels.length : 0;
  const requesting = phase === 'requesting';
  const who = c.moment?.character.name ?? '';

  let title: ReactNode = null;
  let sub: ReactNode = null;
  let main: ReactNode;
  let extra: ReactNode = null;

  if (phase === 'feedback') {
    main = (
      <button
        type="button"
        onClick={() => {
          if (c.typing) requestTypingFocus(); // the next line's reply box takes the cursor
          c.goOn();
        }}
        disabled={c.advancing}
        aria-busy={c.advancing}
        className="flex h-[60px] items-center gap-2 rounded-full bg-action px-9 text-[19px] font-bold text-on-action hover:bg-action-strong disabled:opacity-60"
      >
        {t.conversation.continue}
        <ChevronRightIcon size={20} />
      </button>
    );
  } else if (phase === 'listening') {
    title = (
      <span className="inline-flex items-center gap-2 font-bold text-stop">
        <span className="size-2.5 animate-pulse rounded-full bg-stop" aria-hidden="true" />
        {t.conversation.recordingTitle} · <span className="font-semibold">{t.conversation.recordingSub}</span>
      </span>
    );
    sub = t.conversation.recordingHelp;
    main = (
      <BigMic label={t.conversation.stopRecording} onClick={() => void c.stopRecording()} level={level}>
        <StopIcon size={26} />
      </BigMic>
    );
    extra = (
      <Button variant="ghost" size="md" className="h-9 text-[15.5px]" onClick={c.startOver}>
        <RetryIcon size={16} />
        {t.conversation.startOver}
      </Button>
    );
  } else if (phase === 'checking') {
    title = t.conversation.oneMoment;
    sub = t.conversation.readingYou;
    main = (
      <BigMic label={t.conversation.checking} disabled tone="idle">
        <MicIcon size={30} />
      </BigMic>
    );
  } else if (offline) {
    main = (
      <BigMic label={t.conversation.startRecording} disabled tone="idle">
        <MicIcon size={30} />
      </BigMic>
    );
  } else if (micOff && !c.typing) {
    title = t.conversation.placeSaved;
    sub = t.conversation.micOffFooter;
    main = (
      <BigMic label={t.conversation.startRecording} disabled tone="idle">
        <MicIcon size={30} />
      </BigMic>
    );
  } else if (c.speakingParent) {
    title = t.conversation.listenFirst;
    sub = t.conversation.listenFirstSub(who);
    main = (
      <BigMic label={t.conversation.startRecording} disabled tone="idle">
        <MicIcon size={30} />
      </BigMic>
    );
  } else {
    title = fullAnswer ? t.conversation.ownWordsFirst : t.conversation.tapToSpeak;
    sub = requesting ? t.conversation.waitingForMic : phase === 'not-heard' ? t.conversation.nothingSaved : t.conversation.accentNote;
    main = c.typing ? null : (
      <BigMic
        label={t.conversation.startRecording}
        onClick={() => {
          c.setTyping(false);
          void c.startRecording();
        }}
        disabled={requesting}
        busy={requesting}
      >
        <MicIcon size={30} />
      </BigMic>
    );
    if (c.typing || c.micStatus === 'unsupported' || c.micStatus === 'error') {
      extra = (
        <Button variant="ghost" size="md" className="h-9 text-[15.5px]" onClick={() => {
          if (!c.typing) requestTypingFocus();
          c.setTyping(!c.typing);
        }}>
          {c.typing ? t.conversation.speakInstead : t.conversation.typeInstead}
        </Button>
      );
    }
  }

  return (
    <footer className="shrink-0 border-t border-line bg-surface px-4 pt-3 pb-[max(env(safe-area-inset-bottom),14px)]">
      {title && <p className="text-center text-[18px] leading-6 font-bold text-ink">{title}</p>}
      {sub && <p className="mt-0.5 text-center text-[14.5px] leading-5 text-ink-2">{sub}</p>}
      <MicMessage status={c.micStatus} />
      {c.actionError && !isNetwork(c.actionError) && (
        <p role="alert" className="mt-1 text-center text-[13.5px] font-semibold text-stop">
          {c.actionError.message}
        </p>
      )}
      {extra && <div className="flex justify-center">{extra}</div>}
      {main && <div className={cn('flex justify-center', title || sub || extra ? 'mt-3' : 'mt-0.5')}>{main}</div>}
    </footer>
  );
}

/**
 * Keyboard flow: switching to typing, or "Say it again" while typing, puts the cursor in the reply
 * box. A flag covers the box that's about to mount; the event covers the one already there.
 */
const TYPING_FOCUS = 'elsa:typing-focus';
let typingFocusPending = false;
function requestTypingFocus() {
  typingFocusPending = true;
  window.dispatchEvent(new Event(TYPING_FOCUS));
}

function TypingBox({ onSend }: { onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const focus = () => {
      typingFocusPending = false;
      box.current?.focus();
    };
    if (typingFocusPending) focus();
    window.addEventListener(TYPING_FOCUS, focus);
    return () => window.removeEventListener(TYPING_FOCUS, focus);
  }, []);
  return (
    <form
      className="flex w-full items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSend(text);
      }}
    >
      <label className="flex-1">
        <span className="sr-only">{t.conversation.typeLabel}</span>
        <textarea
          ref={box}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, like a chat; Shift+Enter makes a new line.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (text.trim()) onSend(text);
            }
          }}
          aria-keyshortcuts="Enter"
          enterKeyHint="send"
          rows={2}
          maxLength={2000}
          placeholder={t.conversation.typePlaceholder}
          className="block w-full resize-none rounded-[18px] border-2 border-line bg-surface px-3.5 py-2.5 text-[16px] leading-6 focus:border-action focus-visible:outline-offset-1"
        />
      </label>
      <Button type="submit" size="md" disabled={!text.trim()}>
        {t.conversation.send}
      </Button>
    </form>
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
  else if (phase === 'feedback' && reply) {
    const fix = reply.feedback.fix;
    message = [...reply.feedback.positives, fix ? `${t.conversation.grammarFix}: ${fix.better}` : t.conversation.wellSaidTitle].filter(Boolean).join('. ');
  }
  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {message}
    </p>
  );
}
