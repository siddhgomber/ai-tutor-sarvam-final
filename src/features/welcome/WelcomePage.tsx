import { Navigate, useNavigate } from 'react-router';
import { t } from '@/i18n';
import { useHome, useOnboard } from '@/hooks/queries';
import { exitTutor } from '@/hooks/useBack';
import { AppHeader } from '@/components/layout/AppHeader';
import { Screen } from '@/components/layout/Screen';
import { ErrorBlock, LoadingBlock } from '@/components/layout/StatusScreens';
import { Button } from '@/components/ui/Button';
import { ChevronLeftIcon, LockIcon, MicIcon, StarIcon } from '@/components/ui/Icons';

/**
 * "Meet ELSA", shown once (S01b): who ELSA is, what a practice looks like, and the three promises.
 * "Let’s start" records that she has read how ELSA works (FR-2) and opens her moments.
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

  const start = () => onboard.mutate({ consent: true, hardestMomentId: null }, { onSuccess: () => void navigate('/', { replace: true, viewTransition: true }) });

  return (
    <Screen className="min-h-dvh bg-[linear-gradient(180deg,#e8f2ff_0%,#f4f8ff_45%,#ffffff_85%)]">
      <div className="pt-[env(safe-area-inset-top)] pl-2">
        <button
          type="button"
          onClick={exitTutor}
          aria-label={t.common.back}
          className="mt-[7px] inline-flex size-10 items-center justify-center rounded-full text-ink hover:bg-black/5"
        >
          <ChevronLeftIcon size={25} strokeWidth={2.2} />
        </button>
      </div>
      <main className="flex flex-1 flex-col px-[22.3px]">
        <div className="flex flex-col items-center text-center">
          <ElsaMark />
          <h1 className="mt-[21.4px] text-[30.7px] leading-[36px] font-extrabold text-ink-strong">{t.meet.title}</h1>
          <p className="mt-[3.4px] text-[16px] leading-[20px] font-extrabold text-action">{t.meet.subtitle}</p>
          <p className="mt-[6.5px] text-[10.7px] leading-[14px] font-semibold tracking-[0.15em] text-muted uppercase">{t.meet.kicker}</p>
        </div>

        <figure aria-label={t.meet.previewLabel} className="mt-[15.7px] rounded-[18px] border border-edge bg-surface px-[14.3px] pt-[14.8px] pb-[13.8px] shadow-[0_4px_12px_rgb(30_45_80/0.08)]">
          <p className="text-[11.2px] leading-[16px] font-semibold text-muted">{t.meet.parentLabel}</p>
          <p className="mt-[0.5px] w-fit rounded-[11px] border border-aqua-line bg-[#e7fbfa] px-3 py-[8px] text-[14px] leading-[20px] font-bold">{t.meet.parentLine}</p>
          <p className="mt-[9px] text-right text-[11.2px] leading-[16px] font-semibold text-muted">{t.meet.youLabel}</p>
          <p className="mt-[0.5px] ml-auto w-fit rounded-[11px] bg-me px-[11.2px] py-[8px] text-[14px] leading-[20px] font-bold">{t.meet.youLine}</p>
          <p className="mt-[10.7px] flex items-start gap-[10.7px] rounded-[11px] bg-peach pt-[9px] pb-[9.1px] pr-3 pl-[13.5px] text-[14px] leading-[19px] font-bold text-peach-ink">
            <ElsaMark size={17} className="mt-[1px] shrink-0" />
            <span>
              {t.meet.tryBefore}
              <span className="text-ok">{t.meet.tryWord}</span>
              {t.meet.tryAfter}
            </span>
          </p>
        </figure>

        <ul className="mt-[14.3px] -mr-[4px] space-y-[10.9px]">
          {t.meet.points.map((p, i) => (
            <li key={p.lead} className="flex items-center gap-[12.8px]">
              <span
                className={[
                  'flex size-[35px] shrink-0 items-center justify-center rounded-[10px]',
                  i === 0 ? 'bg-action-wash-2 text-action' : i === 1 ? 'bg-peach text-[#e58a00]' : 'bg-ok-wash text-ok',
                ].join(' ')}
                aria-hidden="true"
              >
                {i === 0 ? <MicIcon size={18} /> : i === 1 ? <StarIcon size={18} /> : <LockIcon size={18} />}
              </span>
              <p className="pt-[1px] text-[14.85px] leading-[20.35px] text-ink-soft">
                <b className="font-bold text-ink-strong">{p.lead}</b> {p.body}
              </p>
            </li>
          ))}
        </ul>
      </main>
      <footer className="sticky bottom-0 mt-4 border-t border-edge bg-surface px-5 pt-[11.8px] pb-[max(env(safe-area-inset-bottom),14.8px)]">
        <Button block className="h-[52.3px] text-[18px]" onClick={start} disabled={onboard.isPending} aria-busy={onboard.isPending}>
          {t.meet.start}
        </Button>
        <p className="mt-[8.6px] text-center text-[12.5px] leading-[16px] text-muted">{t.meet.once}</p>
        {onboard.error && (
          <p role="alert" className="mt-1 text-center text-[13px] font-semibold text-stop">
            {onboard.error.message}
          </p>
        )}
      </footer>
    </Screen>
  );
}

const WAVE: Array<[number, number]> = [
  [18, 10],
  [26.5, 24],
  [35, 16],
  [43.4, 30],
  [52.2, 10],
];

/** ELSA's mark: an orange speech bubble with a voice wave. */
function ElsaMark({ size = 64, className = 'mt-[15px]' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={(size * 62) / 64} viewBox="0 0 64 62" aria-hidden="true" focusable="false" className={className}>
      <ellipse cx="31.9" cy="27" rx="31.6" ry="27" fill="#ff9503" />
      <path d="M10.3 44 L8.6 61 Q8.8 62.2 10.2 61.4 L25.5 53 Z" fill="#ff9503" />
      {WAVE.map(([x, h]) => (
        <rect key={x} x={x - 2.3} y={28 - h / 2} width="4.6" height={h} rx="2.3" fill="#fff" />
      ))}
    </svg>
  );
}
