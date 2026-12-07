import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import type { MicIssue } from '@/lib/audio/silence';
import { MicOffIcon } from './Icons';

/**
 * `dead`: no sound at all is reaching the browser (the recording is pure silence). On Windows this is
 * usually the microphone privacy setting, the wrong input device, or a mute key, so say exactly where to look.
 * `quiet`: some sound, but too little for her words to be caught: say how to turn the microphone up.
 */
export function MicHelp({ live = false, kind = 'dead', className }: { live?: boolean; kind?: MicIssue; className?: string }) {
  const quiet = kind === 'quiet' && !live;
  const title = quiet ? t.micHelp.quietTitle : t.micHelp.title;
  const steps = quiet ? t.micHelp.quietSteps : t.micHelp.steps;
  return (
    <section role="alert" aria-label={title} className={cn('rounded-[16px] bg-peach px-[14px] pt-[11px] pb-[12px] text-left text-peach-ink', className)}>
      <h2 className="flex items-center gap-[7px] text-[15.5px] leading-[21px] font-extrabold">
        <MicOffIcon size={18} strokeWidth={2.4} />
        {title}
      </h2>
      <p className="mt-[3px] text-[14px] leading-5 font-semibold">{live ? t.micHelp.liveBody : quiet ? t.micHelp.quietBody : t.micHelp.body}</p>
      <ul className="mt-[5px] flex list-disc flex-col gap-[3px] pl-[18px] text-[13.5px] leading-[19px]">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
      {!live && <p className="mt-[6px] text-[13.5px] leading-[19px] font-bold">{t.micHelp.thenRetry}</p>}
    </section>
  );
}
