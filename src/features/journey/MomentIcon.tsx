import { memo, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { MomentIcon as Icon } from '@/types/tutor';
import { CheckIcon, LockIcon } from '@/components/ui/Icons';

/**
 * Line icons for the moments in soft tinted circles (the moments list and progress). The one she
 * is on is white on blue; locked ones are grey with a small lock; done ones get a green tick.
 */
const TONES: Record<Icon, { well: string; ink: string }> = {
  sun: { well: '#fff4cf', ink: '#e58a00' },
  backpack: { well: '#ffe3dc', ink: '#d9412b' },
  chat: { well: '#dff0ff', ink: '#1f6fe0' },
  handshake: { well: '#ffe4ee', ink: '#d6336c' },
  school: { well: '#e5f6e8', ink: '#1f8a45' },
  phone: { well: '#e1f7ee', ink: '#13795b' },
  bandage: { well: '#fbeedd', ink: '#b8641a' },
  star: { well: '#fff1cc', ink: '#c27c00' },
};

function Path({ icon }: { icon: Icon }): ReactNode {
  switch (icon) {
    case 'sun':
      return (
        <>
          <circle cx="12" cy="12" r="3.6" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <path key={a} d="M12 3.2v2.2" transform={`rotate(${a} 12 12)`} />
          ))}
        </>
      );
    case 'backpack':
      return (
        <>
          <rect x="4" y="7.5" width="16" height="12" rx="2.5" />
          <path d="M9 7.5V6a3 3 0 0 1 6 0v1.5M4 12.5h16M10.5 12.5v1.5h3v-1.5" />
        </>
      );
    case 'chat':
      return (
        <>
          <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h7A2.5 2.5 0 0 1 16 6.5v4a2.5 2.5 0 0 1-2.5 2.5H9l-3.2 2.4V13A2.5 2.5 0 0 1 4 10.5Z" />
          <path d="M16 9h1.5A2.5 2.5 0 0 1 20 11.5v4a2.5 2.5 0 0 1-2 2.45V20l-2.8-2H12a2.5 2.5 0 0 1-2.4-1.8" />
        </>
      );
    case 'handshake':
      return <path d="M12 19.5s-7.5-4.4-7.5-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7.5 1.9c0 5.2-7.5 9.6-7.5 9.6Z" />;
    case 'school':
      return (
        <>
          <path d="M4 20h16M5.5 20v-8.5L12 7l6.5 4.5V20M12 7V3.5h3.5v2H12M10 20v-4.5h4V20" />
        </>
      );
    case 'phone':
      return <path d="M7.5 4h-2A1.5 1.5 0 0 0 4 5.6 15 15 0 0 0 18.4 20a1.5 1.5 0 0 0 1.6-1.5v-2l-3.6-1.4-1.9 1.7a10.5 10.5 0 0 1-5.3-5.3l1.7-1.9Z" />;
    case 'bandage':
      return (
        <>
          <rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-35 12 12)" />
          <path d="M10.5 11.2h.01M13.5 12.8h.01M12 10.5h.01M12 13.5h.01" />
        </>
      );
    default:
      return <path d="M12 4l2.4 5 5.4.7-4 3.8 1 5.4L12 16.3 7.2 18.9l1-5.4-4-3.8 5.4-.7Z" />;
  }
}

export type GlyphState = 'done' | 'current' | 'open' | 'locked';

export const MomentIcon = memo(function MomentIcon({
  icon,
  state = 'open',
  size = 52,
  progress = 0,
  halo = true,
  className,
}: {
  icon: Icon;
  state?: GlyphState;
  size?: number;
  /** For the current moment: share of lines answered, drawn as a ring. */
  progress?: number;
  /** The current moment's soft halo (off where the icon sits inside a card). */
  halo?: boolean;
  className?: string;
}) {
  const tone = TONES[icon];
  const locked = state === 'locked';
  const current = state === 'current';
  const ring = current && halo && progress > 0;
  return (
    <span className={cn('relative inline-flex shrink-0', className)} style={{ width: size, height: size }} aria-hidden="true">
      {current && halo && <span className={cn('absolute rounded-full', ring ? '-inset-[6px] bg-halo' : '-inset-[7px] bg-halo')} />}
      {ring && (
        <svg className="absolute -inset-[6px]" viewBox="0 0 64 64" width={size + 12} height={size + 12} focusable="false">
          {/* Four short marks on the ring: she is part-way through. */}
          <circle cx="32" cy="32" r="30" fill="none" stroke="var(--color-action)" strokeWidth="4" strokeLinecap="round" pathLength="100" strokeDasharray="7 18" strokeDashoffset="3.5" transform="rotate(-90 32 32)" />
        </svg>
      )}
      <span
        className={cn('dim-in-dark relative flex size-full items-center justify-center rounded-full', current && 'bg-action text-on-action', locked && 'bg-locked-well text-quiet-2')}
        style={current || locked ? undefined : { background: tone.well, color: tone.ink }}
      >
        <svg viewBox="0 0 24 24" width={Math.round(size * 0.47)} height={Math.round(size * 0.47)} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" focusable="false">
          <Path icon={icon} />
        </svg>
      </span>
      {state === 'done' && (
        <span className="absolute -right-[3px] -bottom-[3px] flex size-[24px] items-center justify-center rounded-full border-2 border-surface bg-ok-strong text-surface">
          <CheckIcon size={12} strokeWidth={3.2} />
        </span>
      )}
      {locked && (
        <span className="absolute -right-[3px] -bottom-[4.6px] flex size-[22px] items-center justify-center rounded-full border border-edge bg-surface text-quiet">
          <LockIcon size={10} strokeWidth={2.2} />
        </span>
      )}
    </span>
  );
});
