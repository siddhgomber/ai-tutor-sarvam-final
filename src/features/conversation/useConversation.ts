import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '@/api/types';
import { useApplyReply, useApplyRun, useMoment, useRevealHint, useRun, useStartRun, useSubmitReply } from '@/hooks/queries';
import { useLocationState } from '@/hooks/useLocationState';
import { liveReplySupported, useLiveReply } from '@/hooks/useLiveReply';
import { useRecorder } from '@/hooks/useRecorder';
import { prefetchVoice } from '@/lib/audio/voice';
import { newReplyId } from '@/lib/replyId';
import { useSpeech } from '@/lib/speech';
import type { MomentId, Reply, Run } from '@/types/tutor';
import { buzz } from '@/lib/haptics';

/**
 * - `turn`       parent line playing / waiting for the teacher (03, 04, 10, 15)
 * - `requesting` waiting for microphone permission (05)
 * - `listening`  recording (06)
 * - `checking`   reply sent, waiting for feedback
 * - `retry`      a grammar slip: a text reprompt and hints; she says the same line again (nothing spoken)
 * - `feedback`   the line is done (right, or after three tries): the verdict, then Continue (07, 08, 09)
 * - `redirect`   her words weren't a reply to the parent: a text asks her to reply to the parent
 * - `not-heard`  nothing usable was captured
 */
export type ConversationPhase = 'turn' | 'requesting' | 'listening' | 'checking' | 'retry' | 'feedback' | 'redirect' | 'not-heard';

export interface JustFinishedState {
  justFinished: true;
}

/** Navigation state into the conversation: `quick` = "Rehearse now" (first 3 lines). */
export interface StartState {
  quick?: boolean;
}

/**
 * How the reply reaches the backend:
 * - `live`   streamed while speaking over the realtime socket (Sarvam Saaras captions; feedback soon after Stop)
 * - `upload` recorded, then uploaded when the teacher stops (demo build, or when sockets are blocked)
 */
type CaptureMode = 'live' | 'upload';

const parentSpeechId = (turnId: string) => `parent:${turnId}`;
const coachSpeechId = (turnId: string) => `coach:${turnId}`;
const RESEND_DELAY_MS = 1500;

/** What the parent says for line `index` of a run: her adaptive reply after the line before, else the script. */
export function parentLineAt(run: Run | null | undefined, index: number, scripted: string): string {
  if (!run || index <= 0) return scripted;
  const before = run.replies.find((r) => r.turnId === run.turnIds[index - 1]);
  const done = before?.outcome === 'next' || before?.outcome === 'moved_on';
  return (done && before.followUp) || scripted;
}

export function useConversation(momentId: MomentId) {
  const navigate = useNavigate();
  const moment = useMoment(momentId);
  const runQuery = useRun(momentId);
  const startRun = useStartRun(momentId);
  const submit = useSubmitReply(momentId);
  const applyReply = useApplyReply();
  const applyRun = useApplyRun(momentId);
  const revealHint = useRevealHint(momentId);
  const speak = useSpeech((s) => s.speak);
  const stopSpeech = useSpeech((s) => s.stop);
  const speakingId = useSpeech((s) => s.speakingId);
  const quick = useLocationState<StartState>()?.quick === true;

  const [phase, setPhase] = useState<ConversationPhase>('turn');
  const [reply, setReply] = useState<Reply | null>(null);
  const [pendingRun, setPendingRun] = useState<Run | null>(null);
  const [hints, setHints] = useState<string[]>([]);
  const [hintsAvailable, setHintsAvailable] = useState(0);
  const [hintError, setHintError] = useState<string | null>(null);
  const [mode, setMode] = useState<CaptureMode>(() => (liveReplySupported() ? 'live' : 'upload'));
  const [liveError, setLiveError] = useState<ApiError | null>(null);
  const stopRef = useRef<() => void>(() => undefined);
  const onMaxDuration = useCallback(() => stopRef.current(), []);
  const live = useLiveReply(momentId, { onMaxDuration });
  const recorder = useRecorder({ onMaxDuration });
  const capture = mode === 'live' ? live : recorder;
  const replyId = useRef<string>(newReplyId());

  // Resume the unfinished run or start a new one, once per visit.
  const started = useRef(false);
  const { mutate: start } = startRun;
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start(quick ? { quick: true } : undefined);
  }, [start, quick]);

  const run = startRun.isSuccess ? (runQuery.data ?? startRun.data) : null;
  const turnAt = (index: number) => {
    const id = run?.turnIds[index];
    return (id && moment.data?.turns.find((x) => x.id === id)) || null;
  };
  const turn = run && !run.completed ? turnAt(run.turnIndex) : null;
  const parentLine = turn && run ? parentLineAt(run, run.turnIndex, turn.parentLine) : '';
  const isBaseline = moment.data?.kind === 'baseline';
  const speakingParent = useSpeech((s) => (turn ? s.speakingId === parentSpeechId(turn.id) : false));

  // Picking up where she left off (reload, lost connection): a line she was retrying comes back with
  // its reprompt and the hints she had already revealed.
  const resumed = useRef<string | null>(null);
  useEffect(() => {
    if (!run || !turn || resumed.current === turn.id) return;
    resumed.current = turn.id;
    const saved = run.replies.find((r) => r.turnId === turn.id);
    if (saved?.outcome === 'retry' && phase === 'turn') {
      setReply(saved);
      setHints(saved.hints ?? []);
      setHintsAvailable(saved.hintsAvailable ?? 0);
      setPhase('retry');
    }
  }, [run, turn, phase]);

  // Fetch the voice ahead of time: this line and its model reply now, the parent's next line and the
  // praise as soon as a reply comes back.
  useEffect(() => {
    prefetchVoice(parentLine);
    if (turn?.hint.kind === 'sentence') prefetchVoice(turn.hint.text);
  }, [turn, parentLine]);
  useEffect(() => {
    if (phase !== 'feedback') return;
    prefetchVoice(reply?.followUp);
    prefetchVoice(reply?.feedback.fix?.better);
  }, [phase, reply]);

  // The parent says each new line once, automatically — but only after the user has interacted
  // with the page (browsers block un-prompted audio; on a cold load "Hear Again" plays it).
  const spokenTurn = useRef<string | null>(null);
  useEffect(() => {
    if (!turn || phase !== 'turn' || spokenTurn.current === turn.id) return;
    spokenTurn.current = turn.id;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    speak(parentLine, parentSpeechId(turn.id));
  }, [turn, phase, speak, parentLine]);

  // After the last line the parent says goodbye right after the coach's praise (there is no next line).
  const afterPraise = useRef<{ text: string; id: string } | null>(null);
  useEffect(() => {
    if (speakingId !== null || !afterPraise.current) return;
    const next = afterPraise.current;
    afterPraise.current = null;
    speak(next.text, next.id);
  }, [speakingId, speak]);

  useEffect(() => () => stopSpeech(), [stopSpeech]);

  const hearAgain = useCallback(() => {
    if (turn) speak(parentLine, parentSpeechId(turn.id));
  }, [turn, speak, parentLine]);

  /** Show the run as the server has it now, and go to its next line (or the end). */
  const moveOn = useCallback(
    (next: Run) => {
      applyRun(next);
      setReply(null);
      setPendingRun(null);
      setHints([]);
      setHintsAvailable(0);
      if (next.completed && isBaseline) {
        void navigate('/', { replace: true });
      } else if (next.completed) {
        void navigate(`/moments/${momentId}/chat`, { replace: true, state: { justFinished: true } satisfies JustFinishedState });
      } else {
        setPhase('turn');
      }
    },
    [applyRun, isBaseline, momentId, navigate],
  );

  const showReply = useCallback(
    (r: Reply) => {
      applyReply(r);
      setHintError(null);
      const outcome = r.outcome ?? (r.feedback.heard ? 'next' : 'not_heard');
      if (outcome === 'not_heard') {
        setReply(null);
        return setPhase('not-heard');
      }
      if (outcome === 'redirect') {
        if (r.run) applyRun(r.run);
        setReply(r);
        return setPhase('redirect');
      }
      if (outcome === 'retry') {
        if (r.run) applyRun(r.run);
        setReply(r);
        setHints(r.hints ?? []);
        setHintsAvailable(r.hintsAvailable ?? 0);
        buzz(12);
        return setPhase('retry');
      }
      // The line is done (right, or after three tries): the verdict, then Continue moves on.
      if (isBaseline) return r.run ? moveOn(r.run) : setPhase('turn'); // the first chat is never marked
      setReply(r);
      setPendingRun(r.run ?? null);
      buzz(outcome === 'next' ? [14, 60, 14] : 12);
      setPhase('feedback');
      const id = r.turnId;
      const goodbye = r.run?.completed && r.followUp ? { text: r.followUp, id: parentSpeechId(id) } : null;
      if (r.spoken) {
        afterPraise.current = goodbye;
        speak(r.spoken, coachSpeechId(id));
      } else if (goodbye) {
        speak(goodbye.text, goodbye.id);
      }
    },
    [applyReply, applyRun, isBaseline, moveOn, speak],
  );

  /** The line moved on elsewhere (another tab, or a reply whose answer was lost): catch up with the server. */
  const resync = useCallback(() => {
    resumed.current = null;
    setReply(null);
    setPhase('turn');
    void runQuery.refetch();
  }, [runQuery]);

  /** Where she was before this try: the line's reprompt (with its hints) stays up after an error. */
  const restingPhase = useCallback(
    (): ConversationPhase => (reply?.outcome === 'retry' ? 'retry' : reply?.outcome === 'redirect' ? 'redirect' : 'turn'),
    [reply],
  );

  const failed = useCallback(
    (err: unknown) => {
      const error = err instanceof ApiError ? err : new ApiError('Something went wrong. Please try again.', 0, 'server');
      setLiveError(error);
      if (error.code === 'conflict') return resync();
      setPhase(restingPhase());
    },
    [restingPhase, resync],
  );

  const startRecording = useCallback(async () => {
    if (!turn) return;
    stopSpeech();
    setLiveError(null);
    // A new recording is a new reply. (Only the same recording, sent again after a dropped connection,
    // reuses its id, so the server never counts it twice.)
    replyId.current = newReplyId();
    setPhase('requesting');
    if (mode === 'upload') {
      await recorder.start();
      return;
    }
    const result = await live.start(turn.id, replyId.current);
    if (result.ok || result.reason === 'denied') return; // phase follows the mic status
    if (result.reason === 'transport') {
      // Realtime socket blocked (proxy, old browser): record and upload instead, from now on.
      setMode('upload');
      await recorder.start();
      return;
    }
    failed(result.error ?? null);
  }, [failed, live, mode, recorder, stopSpeech, turn]);

  const stopRecording = useCallback(async () => {
    if (!turn) return;
    setPhase('checking');
    if (mode === 'live') {
      try {
        showReply(await live.finish());
      } catch (err) {
        failed(err);
      }
      return;
    }
    const { audio, transcript } = await recorder.stop();
    const input = { turnId: turn.id, audio, transcript, replyId: replyId.current };
    submit.mutate(input, {
      onSuccess: showReply,
      onError: (err) => {
        // A dropped connection: send the same reply once more (the server never counts it twice).
        if (err instanceof ApiError && err.code === 'network') {
          setTimeout(() => submit.mutate(input, { onSuccess: showReply, onError: failed }), RESEND_DELAY_MS);
          return;
        }
        failed(err);
      },
    });
  }, [failed, live, mode, recorder, showReply, submit, turn]);

  useEffect(() => {
    stopRef.current = () => void stopRecording();
  }, [stopRecording]);

  const startOver = useCallback(() => {
    capture.cancel();
    setPhase(restingPhase());
  }, [capture, restingPhase]);

  const nextHint = useCallback(() => {
    if (!turn || phase !== 'retry') return;
    setHintError(null);
    revealHint.mutate(
      { turnId: turn.id, number: hints.length + 1 },
      {
        onSuccess: (h) => {
          setHints((shown) => (h.number > shown.length ? [...shown, h.text] : shown));
          setHintsAvailable(h.hintsAvailable);
        },
        onError: (err) => {
          if (err instanceof ApiError && err.code === 'conflict') setHintsAvailable(hints.length);
          setHintError(err instanceof ApiError && err.code !== 'conflict' ? err.message : null);
        },
      },
    );
  }, [hints.length, phase, revealHint, turn]);

  const goOn = useCallback(() => {
    stopSpeech();
    afterPraise.current = null;
    if (pendingRun) return moveOn(pendingRun);
    resync();
  }, [moveOn, pendingRun, resync, stopSpeech]);

  // Map microphone status onto the visible phase.
  const micStatus = capture.status;
  useEffect(() => {
    if (phase !== 'requesting') return;
    if (micStatus === 'recording') setPhase('listening');
    if (micStatus === 'denied' || micStatus === 'error' || micStatus === 'unsupported') setPhase(restingPhase());
  }, [phase, micStatus, restingPhase]);

  return {
    moment: moment.data,
    run,
    turn,
    /** What the parent says on this line (her adaptive reply after the line before, else the script). */
    parentLine,
    phase,
    isBaseline,
    quick: run?.kind === 'quick',
    reply,
    hints,
    hintsAvailable,
    hintBusy: revealHint.isPending,
    hintError,
    speakingParent,
    levels: capture.levels,
    /** What Saaras heard so far (realtime mode). */
    caption: mode === 'live' ? live.caption : recorder.caption,
    micStatus,
    isLoading: moment.isPending || startRun.isPending || (!run && !startRun.isError),
    error: moment.error ?? startRun.error ?? null,
    actionError: liveError ?? submit.error ?? null,
    advancing: false,
    retryLoad: () => {
      void moment.refetch();
      start(quick ? { quick: true } : undefined);
    },
    hearAgain,
    startRecording,
    stopRecording,
    startOver,
    nextHint,
    goOn,
  };
}
