import type { ReactNode, Ref } from 'react';
import { cn } from '@/lib/cn';
import { MicIcon } from './Icons';

/** The big round record / stop button at the bottom of a speaking screen. */
export function BigMic({
  label,
  onClick,
  disabled,
  busy,
  tone = 'go',
  ref,
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
  tone?: 'go' | 'idle';
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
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

export function MicGlyph() {
  return <MicIcon size={30} strokeWidth={2.3} />;
}

export function StopGlyph() {
  return <span className="size-[24px] rounded-[5px] bg-surface" aria-hidden="true" />;
}
