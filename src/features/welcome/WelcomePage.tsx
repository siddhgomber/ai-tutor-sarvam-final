import { useId, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { cn } from '@/lib/cn';
import { t } from '@/i18n';
import { useHome, useOnboard } from '@/hooks/queries';
import { exitTutor } from '@/hooks/useBack';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { Button } from '@/components/ui/Button';
import { ChevronLeftIcon, LockIcon, MicIcon } from '@/components/ui/Icons';
import { VaniMark } from '@/components/ui/VaniMark';

/**
 * "Meet VANI", shown once (S01b): who VANI is, how a practice goes in three steps, and the privacy promise.
 * "Let’s start" records that she has read how VANI works (FR-2) and opens her English check (it replaces
 * the first chat); she can do it later from Home.
 */
export default function WelcomePage() {
  const home = useHome();
  const onboard = useOnboard();
  const navigate = useNavigate();

  if (home.isPending || home.error) {
    return (
      <Screen>
        <AppHeader title={t.journey.title} onBack={exitTutor} />
        {home.error ? <ErrorBlock error={home.error} onRetry={() => void home.refetch()} /> : <LoadingBlock />}
      </Screen>
    );
  }
  if (home.data.consented) return <Navigate to="/" replace />;

  const start = () => onboard.mutate({ consent: true, hardestMomentId: null }, { onSuccess: () => void navigate('/english-test', { replace: true, viewTransition: true }) });

  return (
    <Screen className="min-h-dvh bg-[linear-gradient(180deg,#eaf3ff_0%,#f7faff_45%,#ffffff_100%)]">
      <div className="pt-[env(safe-area-inset-top)] pl-2">
        <button
          type="button"
          onClick={exitTutor}
          aria-label={t.common.back}
          className="mt-[8px] inline-flex size-10 items-center justify-center rounded-full text-ink-2 hover:bg-black/5"
        >
          <ChevronLeftIcon size={24} strokeWidth={2.4} />
        </button>
      </div>
      <main className="flex flex-1 flex-col px-[22px] pt-[8px]">
        <div className="flex flex-col items-center text-center">
          <VaniMark size={76} />
          <h1 className="text-[30px] leading-[38px] font-black text-ink">{t.meet.title}</h1>
          <p className="text-[16px] leading-[22px] font-extrabold text-brand-ink">{t.meet.subtitle}</p>
          <p className="text-[11px] leading-[15px] font-semibold tracking-[0.07em] text-action">{t.meet.kicker}</p>
        </div>

        <ol aria-label={t.meet.previewLabel} className="mt-[24px]">
          <Step n={1} title={t.meet.steps[0]} lift="teal" icon={<RiasMother />}>
            <p className="ml-[21px] w-[206px] max-w-full rounded-[4px_14px_14px_14px] border border-aqua-line bg-aqua px-[12px] py-[9px]">
              <span className="block text-[10.5px] leading-[13px] font-semibold text-ink-2">{t.meet.parentLabel}</span>
              <span className="mt-[4px] block text-[14px] leading-[19px] font-bold text-ink">{t.meet.parentLine}</span>
            </p>
          </Step>
          <Step n={2} title={t.meet.steps[1]} lift="blue" icon={<MicIcon size={16} strokeWidth={2.4} className="text-action" />} iconOffset={4}>
            <p className="ml-[12px] w-fit max-w-full rounded-[14px_4px_14px_14px] bg-me px-[12px] py-[9px] text-[14px] leading-[19px] font-bold text-ink">
              <span className="sr-only">{t.meet.youLabel}: </span>
              {t.meet.youLine}
            </p>
          </Step>
          <Step n={3} title={t.meet.steps[2]} lift="orange" icon={<VaniMark size={20} tone="orange" />} iconOffset={2} last>
            <p className="ml-[14.5px] w-fit max-w-full rounded-[14px] bg-peach px-[12px] py-[9px] text-[14px] leading-[19px] font-extrabold text-peach-ink">
              {t.meet.tryBefore}
              <span className="font-black text-ok-strong">{t.meet.tryWord}</span>
              {t.meet.tryAfter}
            </p>
            <p className="mt-[6px] text-[12px] leading-[15px] font-medium text-ink-2">{t.meet.noScores}</p>
          </Step>
        </ol>

        <section className="mt-[20px] flex items-center gap-[12px] rounded-[14px] bg-ok-wash px-[12px] py-[10px]">
          <span className="flex size-[36px] shrink-0 items-center justify-center rounded-[12px] bg-surface text-ok-strong" aria-hidden="true">
            <LockIcon size={20} strokeWidth={2.2} />
          </span>
          <p className="min-w-0 flex-1 text-[14px] leading-[19px] font-semibold text-ink-2">
            <b className="font-extrabold text-ink">{t.meet.privacyLead}</b> {t.meet.privacyBody}
          </p>
        </section>
      </main>
      <footer className="sticky bottom-0 mt-4 flex flex-col items-center gap-[8px] border-t border-edge bg-surface px-5 pt-[12px] pb-[max(env(safe-area-inset-bottom),18px)]">
        <Button block className="h-[52px] text-[17px] font-extrabold" onClick={start} disabled={onboard.isPending} aria-busy={onboard.isPending}>
          {t.meet.start}
        </Button>
        <p className="text-center text-[12px] leading-[15px] font-medium text-muted">{t.meet.once}</p>
        {onboard.error && (
          <p role="alert" className="text-center text-[13px] font-semibold text-stop">
            {onboard.error.message}
          </p>
        )}
      </footer>
    </Screen>
  );
}

const LIFT = { teal: '#1FA6A6', blue: '#0040EC', orange: '#FF8C00' } as const;

/**
 * One step of "how a practice goes": a numbered rail, the step's title, and a little scene from a
 * practice. The icon at the side "speaks" into the bubble through a soft V-shaped beam.
 */
function Step({
  n,
  title,
  lift,
  icon,
  iconOffset = 0,
  last = false,
  children,
}: {
  n: number;
  title: string;
  lift: keyof typeof LIFT;
  icon: ReactNode;
  iconOffset?: number;
  last?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const color = LIFT[lift];
  // The beam runs from the icon (left, at the rail) to the bubble's left edge.
  const beam = lift === 'teal' ? { left: 23, w: 35, h: 44, path: 'M0 14L35 0V44L0 18V14Z' } : lift === 'blue' ? { left: 19, w: 30, h: 25, path: 'M0 10L30 0V25L0 14V10Z' } : { left: 21, w: 30.5, h: 25, path: 'M0 12L30.5 0V25L0 16V12Z' };
  return (
    <li className="relative flex items-start gap-[12px]">
      <svg
        className="pointer-events-none absolute top-[38px]"
        style={{ left: beam.left }}
        width={beam.w}
        height={beam.h}
        viewBox={`0 0 ${beam.w} ${beam.h}`}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2={beam.w} y2="0" gradientUnits="userSpaceOnUse">
            <stop stopColor={color} stopOpacity="0.3" />
            <stop offset="1" stopColor={color} stopOpacity="0.04" />
          </linearGradient>
        </defs>
        <path d={beam.path} fill={`url(#${id})`} />
      </svg>
      <div className={cn('flex flex-col items-center gap-[4px]', last ? 'self-stretch' : 'h-[38px]')} aria-hidden="true">
        <span className="flex size-[24px] items-center justify-center rounded-[12px] bg-action text-[12px] font-black text-on-action">{n}</span>
        <span className={cn('w-[2px] rounded-[1px] bg-step-line', last ? 'h-[10px]' : 'min-h-px flex-1')} />
      </div>
      <span className="absolute top-[42px]" style={{ left: iconOffset }} aria-hidden="true">
        {icon}
      </span>
      <div className={cn('flex min-w-0 flex-1 flex-col gap-[8px]', !last && 'pb-[18px]')}>
        <h2 className="text-[15.5px] leading-[24px] font-extrabold text-ink">
          {title}
        </h2>
        <div>{children}</div>
      </div>
    </li>
  );
}

/** Ria's mother, as a tiny portrait (24px). */
function RiasMother() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" className="block rounded-full" aria-hidden="true" focusable="false">
      <path d="M24 0H0V24H24V0Z" fill="#FFE6C2" />
      <path d="M3.2 24C4 18.4 7.2 16 12 16C16.8 16 20 18.4 20.8 24H3.2Z" fill="#2FA59C" />
      <path d="M5.6 11.2C5.6 6.4 8.48 3.2 12 3.2C15.52 3.2 18.4 6.4 18.4 11.2C18.4 13.6 17.6 16.8 16.8 17.6H7.2C6.4 16.8 5.6 13.6 5.6 11.2Z" fill="#2B1A14" />
      <ellipse cx="12" cy="11.6" rx="4.64" ry="5.44" fill="#C98657" />
      <path d="M7.36 10.4C8 7.2 9.76 5.6 12 5.6C14.24 5.6 16 7.2 16.64 10.4C15.2 8.8 13.6 8 12 8C10.4 8 8.8 8.8 7.36 10.4Z" fill="#2B1A14" />
      <circle cx="12" cy="7.84" r="0.64" fill="#D8263F" />
    </svg>
  );
}
