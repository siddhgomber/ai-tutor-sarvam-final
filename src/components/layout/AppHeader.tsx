import type { ReactNode } from 'react';
import { t } from '@/i18n';
import { ChevronLeftIcon } from '@/components/ui/Icons';

interface AppHeaderProps {
  title: string;
  onBack: () => void;
  /** Optional item on the right (e.g. the call timer). */
  right?: ReactNode;
}

/** Blue app bar from the design: back chevron + bold white title. */
export function AppHeader({ title, onBack, right }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-20 bg-header pt-[env(safe-area-inset-top)] text-white">
      <div className="flex h-[59px] items-center gap-[6px] pr-5 pl-[5.3px]">
        <button
          type="button"
          onClick={onBack}
          aria-label={t.common.back}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-white/15 focus-visible:outline-white"
        >
          <ChevronLeftIcon size={24} />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[20.4px] leading-tight font-bold">{title}</h1>
        {right}
      </div>
    </header>
  );
}
