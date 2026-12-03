import { t } from '@/i18n';
import type { MomentProgress } from '@/types/tutor';

/**
 * The programme as one ordered list of moments (the home screen's "Your moments"): done ones lead
 * to their summary, the one she is on is highlighted, later ones wait their turn. Pure, so it is
 * easy to test.
 */
export type RowState = 'done' | 'current' | 'open' | 'locked';

export interface MomentRowModel {
  moment: MomentProgress;
  state: RowState;
  /** The line under the title ("5 responses", "Finish Morning Greeting to open", …). */
  sub: string;
  to: string | null;
  /** Share of lines answered in the run she left unfinished (0 when none). */
  progress: number;
  last: boolean;
}

/** "Morning Greeting at Drop-off" → "Morning Greeting", for short mentions like "Finish … to open". */
export const shortTitle = (title: string) => title.split(' at ')[0] ?? title;

const finished = (m: MomentProgress) => (m.status === 'done' || m.firstTry !== null) && m.status !== 'in_progress';

/** The programme moments, in order. */
export function programmeMoments(moments: MomentProgress[]): MomentProgress[] {
  return moments.filter((m) => m.kind === 'programme').sort((a, b) => a.order - b.order);
}

/** Where a moment should lead: its summary, the role-play in progress, or its Learn step. */
export function momentHref(m: MomentProgress): string | null {
  if (m.status === 'locked') return null;
  if (finished(m)) return `/moments/${m.id}/summary`;
  if (m.status === 'in_progress') return `/moments/${m.id}`;
  return `/moments/${m.id}/learn`;
}

/** "Response 5 of 11" for a run she left part-way. */
export const resumeLabel = (m: MomentProgress) => t.journey.responseOf(Math.min(m.responsesDone + 1, m.responsesTotal), m.responsesTotal);

export function buildMomentRows(moments: MomentProgress[]): MomentRowModel[] {
  const list = programmeMoments(moments);
  const rows = list.map((m, i): MomentRowModel => {
    const prev = list[i - 1];
    const last = i === list.length - 1;
    if (m.status === 'locked') {
      // Only the moment right after the one she can do now names what opens it; later ones wait in order.
      const sub = last
        ? t.moments.last(t.moments.tagline[m.id] ?? t.moments.opensInOrder.toLowerCase())
        : prev && prev.status !== 'locked' && !finished(prev)
          ? t.moments.finishFirst(shortTitle(prev.title))
          : t.moments.opensInOrder;
      return { moment: m, state: 'locked', sub, to: null, progress: 0, last };
    }
    if (finished(m)) return { moment: m, state: 'done', sub: t.moments.done, to: momentHref(m), progress: 0, last };
    const going = m.status === 'in_progress';
    return {
      moment: m,
      state: 'open',
      sub: going ? t.moments.inProgress : t.moments.responses(m.responsesTotal),
      to: momentHref(m),
      progress: going ? m.responsesDone / Math.max(1, m.responsesTotal) : 0,
      last,
    };
  });
  // The one to do next: a run she left part-way first, else the first open moment in order.
  const current = rows.find((r) => r.state === 'open' && r.moment.status === 'in_progress') ?? rows.find((r) => r.state === 'open');
  if (current) current.state = 'current';
  return rows;
}

/** The run she left part-way, for "Where you left off" (programme first, then anything else). */
export function leftOff(moments: MomentProgress[]): MomentProgress | null {
  const going = moments.filter((m) => m.status === 'in_progress' && m.kind !== 'baseline' && m.responsesDone > 0);
  return going.find((m) => m.kind === 'programme') ?? going[0] ?? null;
}
