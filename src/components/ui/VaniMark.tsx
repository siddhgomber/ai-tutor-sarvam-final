/** Bars of the voice wave inside VANI's mark: [x, top, bottom] on the 76px grid. */
const BARS: Array<[number, number, number]> = [
  [21, 29, 40],
  [29.5, 22, 47],
  [38, 26, 43],
  [46.5, 19, 50],
  [55, 29, 40],
];

/**
 * VANI's mark: a speech bubble with a voice wave (Figma "VANI mark"). Blue on the welcome screen,
 * orange where VANI speaks in a mini conversation.
 */
export function VaniMark({ size = 76, tone = 'blue', className }: { size?: number; tone?: 'blue' | 'orange'; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 76 76" aria-hidden="true" focusable="false" className={className}>
      <path
        d="M38 6C55.7 6 70 18.6 70 34.2C70 49.8 55.7 62.4 38 62.4C34.4 62.4 31 61.9 27.8 61L14 69L16.6 55.8C10 50.7 6 43 6 34.2C6 18.6 20.3 6 38 6Z"
        fill={tone === 'blue' ? '#0040EC' : '#FF9407'}
      />
      {BARS.map(([x, top, bottom]) => (
        <rect key={x} x={x} y={top} width="5" height={bottom - top} rx="2.5" fill="#fff" />
      ))}
    </svg>
  );
}
