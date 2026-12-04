import { memo, useMemo, type ReactNode } from 'react';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import type { Character, Mood } from '@/types/tutor';
import { SpeakerIcon, SpeakingBarsIcon } from '@/components/ui/Icons';
import { Portrait } from './Portrait';
import type { SceneKind } from './portraitLook';

interface AvatarStageProps {
  character: Character;
  /** The line being said; used as the video's caption track. */
  line: string;
  speaking: boolean;
  /** 'chat' when the chat history is open, 'feedback' while feedback shows: the tile shrinks. */
  compact: false | 'chat' | 'feedback';
  scene: SceneKind;
  mood: Mood;
  /** Provider clip for the current line. Null → the parent's 2D avatar. */
  videoUrl: string | null;
  /** Her own camera, picture-in-picture (top right). */
  pip?: ReactNode;
  /** Shows a "Hear again" button on the tile while the parent isn't speaking. */
  onHearAgain?: () => void;
  /** The tall tile beside the conversation on tablet and web. */
  tall?: boolean;
  /** The landscape scene in the tablet and web sidebar (W01): the phone's stage, scaled up. */
  wide?: boolean;
}

/**
 * The parent's tile: a simple, still 2D avatar of the parent in the moment's illustrated scene (no
 * animation; a "Speaking" badge shows while the parent's line plays). A `videoUrl` (and poster) shows
 * real video instead, with no layout change.
 */
export const AvatarStage = memo(function AvatarStage({
  character,
  line,
  speaking,
  compact,
  videoUrl,
  scene,
  mood,
  pip,
  onHearAgain,
  tall = false,
  wide = false,
}: AvatarStageProps) {
  const captions = useMemo(() => `data:text/vtt;charset=utf-8,${encodeURIComponent(`WEBVTT\n\n00:00.000 --> 10:00.000\n${line}\n`)}`, [line]);
  return (
    <figure
      className={cn(
        'relative overflow-hidden rounded-[3px] bg-[#26313d] transition-[height] duration-300 ease-out',
        tall ? 'h-[471px]' : wide ? 'h-[240px]' : compact === 'feedback' ? 'h-[150px]' : compact === 'chat' ? 'h-[160px]' : 'h-[172.3px]',
      )}
    >
      {videoUrl ? (
        <video
          key={videoUrl}
          className="size-full object-cover"
          src={videoUrl}
          poster={character.posterUrl ?? undefined}
          autoPlay
          playsInline
          preload="auto"
          aria-label={character.name}
        >
          <track kind="captions" srcLang="en" label="English" src={captions} default />
        </video>
      ) : (
        <Portrait character={character} scene={scene} mood={mood} tight={compact !== false} stage={compact === false && !tall} tall={tall} />
      )}
      <figcaption className="sr-only">{character.name}</figcaption>
      {speaking && (
        <span className="absolute top-[12.3px] left-[12.3px] inline-flex h-[28.5px] animate-pop items-center gap-[6px] rounded-full bg-speaking pr-[13px] pl-[11px] text-[14.6px] font-bold text-white">
          <SpeakingBarsIcon size={17} strokeWidth={2.6} />
          {t.conversation.speaking}
        </span>
      )}
      {!speaking && onHearAgain && (
        <button
          type="button"
          onClick={onHearAgain}
          className="absolute top-[12.3px] left-[12.3px] inline-flex h-[28.5px] items-center gap-1.5 rounded-full bg-black/45 pr-3 pl-2.5 text-[13.5px] font-bold text-white backdrop-blur-sm hover:bg-black/60 focus-visible:outline-white"
        >
          <SpeakerIcon size={15} />
          {t.conversation.hearAgain}
        </button>
      )}
      {pip}
    </figure>
  );
});
