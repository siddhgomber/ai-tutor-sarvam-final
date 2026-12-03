import { useState } from 'react';
import type { RecorderStatus, RecordingResult } from '@/hooks/useRecorder';

/**
 * The browser microphone isn't available in jsdom: tests drive the recorder by hand. Use with
 * `vi.mock('@/hooks/useRecorder', () => import('@/test/fakeMic'))`.
 */
export const fakeMic = {
  /** What the browser "heard" on the next stop (null: no speech-to-text). */
  transcript: null as string | null,
  /** What pressing the mic leads to. */
  outcome: 'recording' as RecorderStatus,
  reset() {
    this.transcript = null;
    this.outcome = 'recording';
  },
};

export function useRecorder() {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  return {
    status,
    caption: '',
    levels: [0.5, 0.5, 0.5, 0.5, 0.5],
    start: async () => setStatus(fakeMic.outcome),
    stop: async (): Promise<RecordingResult> => {
      setStatus('idle');
      return { audio: null, transcript: fakeMic.transcript };
    },
    cancel: () => setStatus('idle'),
  };
}
