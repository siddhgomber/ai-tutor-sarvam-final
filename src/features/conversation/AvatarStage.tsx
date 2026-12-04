import { Component, lazy, memo, Suspense, useMemo, useState, type ReactNode } from 'react';
import { t } from '@/i18n';
import { cn } from '@/lib/cn';
import type { Character, Mood } from '@/types/tutor';
import { SpeakerIcon, SpeakingBarsIcon } from '@/components/ui/Icons';
import { wants3dAvatar } from '@/lib/avatar3d';
import { Portrait } from './Portrait';
import { lookFor, type SceneKind } from './portraitLook';

const TalkingParent = lazy(() => import('./TalkingParent'));

/** If the 3D code can't load (offline, old phone), quietly keep the illustrated parent. */
class Fallback extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface AvatarStageProps {
  character: Character;
  /** The line being said; used as the video's caption track. */
  line: string;
  speaking: boolean;
  /** 'chat' when the chat history is open, 'feedback' while feedback shows: the tile shrinks. */
  compact: false | 'chat' | 'feedback';
  scene: SceneKind;
  mood: Mood;
  /** Provider clip for the current line. Null → the talking 3D parent, or the illustrated one. */
  videoUrl: string | null;
  /** Her reply is being checked: the parent waits, looking thoughtful. */
  thinking?: boolean;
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
 * The parent's tile. A talking 3D head lip-synced to the line's audio where the phone can draw it
 * (TalkingParent), drawn over the moment's illustrated scene; the illustrated, animated portrait
 * meanwhile (while the 3D head loads) and wherever it can't. A `videoUrl` (and poster) shows real
 * video instead, with no layout change.
 */
export const AvatarStage = memo(function AvatarStage({
  character,
  line,
  speaking,
  compact,
  videoUrl,
  scene,
  mood,
  thinking = false,
  pip,
  onHearAgain,
  tall = false,
  wide = false,
}: AvatarStageProps) {
  const look = lookFor(character);
  // Parents get the talking 3D head; VANI, the coach, keeps her own illustrated look.
  const [three, setThree] = useState<'off' | 'loading' | 'on'>(() => (look.kind !== 'coach' && wants3dAvatar() ? 'loading' : 'off'));
  const man = look.kind === 'man';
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
        <>
          <Portrait character={character} scene={scene} mood={mood} speaking={speaking} tight={compact !== false} stage={compact === false && !tall} tall={tall} person={three !== 'on'} />
          {three !== 'off' && (
            <div className={cn('absolute inset-0 transition-opacity duration-500', three === 'on' ? 'opacity-100' : 'opacity-0')}>
              <Fallback onError={() => setThree('off')}>
                <Suspense fallback={null}>
                  <TalkingParent man={man} thinking={thinking} onReady={() => setThree('on')} onFail={() => setThree('off')} />
                </Suspense>
              </Fallback>
            </div>
          )}
        </>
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
