import type {
  Certificate,
  GroupStatus,
  HintResult,
  Home,
  Moment,
  MomentId,
  OnboardingInput,
  Preferences,
  PreferencesUpdate,
  Progress,
  Reply,
  Run,
  Story,
  Summary,
} from '@/types/tutor';

/** A spoken story from the upload path: the recording and the browser's transcript, if any. */
export interface StoryInput {
  audio: Blob | null;
  transcript: string | null;
}

export interface SubmitReplyInput {
  turnId: string;
  /** Recorded audio. The real backend transcribes it (Sarvam Saaras) and checks it (GPT-6 Luna). */
  audio: Blob | null;
  /** Browser-side transcript (Web Speech API): used only by the offline demo, never by the real backend. */
  transcript: string | null;
  /** One id per recording, so a resend after a dropped connection is never checked or counted twice. */
  replyId?: string;
}

/**
 * Everything the UI needs from the tutor backend. Two implementations:
 * - `createMockApi` — in-browser, demo data in localStorage (default; no backend needed)
 * - `createHttpApi` — FastAPI backend (`VITE_API_MODE=http`)
 */
export interface TutorApi {
  getHome(): Promise<Home>;
  onboard(input: OnboardingInput): Promise<Preferences>;
  getPreferences(): Promise<Preferences>;
  savePreferences(update: PreferencesUpdate): Promise<Preferences>;
  /** Deletes her practice history and stories (keeps her consent). */
  deleteMyData(): Promise<void>;
  getProgress(): Promise<Progress>;
  getMoment(momentId: MomentId): Promise<Moment>;
  /** The unfinished run, else the latest completed one; null if never practised. */
  getRun(momentId: MomentId): Promise<Run | null>;
  /** Resume the unfinished run, or start a new one (`restart` always starts fresh; `quick` = Rehearse now). */
  startRun(momentId: MomentId, options?: { restart?: boolean; quick?: boolean }): Promise<Run>;
  /** Check a reply. A correct one (or a third try) moves the run on by itself: `reply.run` is the run after it. */
  submitReply(momentId: MomentId, input: SubmitReplyInput): Promise<Reply>;
  /** Reveal hint `number` (1-4) after a reply with a slip; asking again for a shown hint is free. */
  revealHint(momentId: MomentId, turnId: string, number: number): Promise<HintResult>;
  /** Summary of the latest completed run. */
  getSummary(momentId: MomentId): Promise<Summary>;
  getStories(): Promise<Story[]>;
  /** "Tell me what happened", recorded and uploaded when the realtime socket isn't available. */
  tellStory(input: StoryInput): Promise<Story>;
  deleteStory(id: number): Promise<void>;
  getCertificate(): Promise<Certificate>;
  /** Her practice group (named, same centre, up to 5), or null. */
  getGroup(): Promise<GroupStatus>;
  createGroup(name: string): Promise<GroupStatus>;
  /** Join with a colleague's invite code (letters and digits; spaces and dashes are ignored). */
  joinGroup(code: string): Promise<GroupStatus>;
  /** She can leave any time. */
  leaveGroup(): Promise<void>;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code:
      | 'forbidden'
      | 'not_found'
      | 'locked'
      | 'conflict'
      | 'consent_required'
      | 'rate_limited'
      | 'unavailable'
      | 'network'
      | 'invalid_response'
      | 'server',
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
