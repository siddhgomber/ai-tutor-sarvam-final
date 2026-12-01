/** A few words to start each sentence of the model answer ("Don’t worry, she…"). */
export function startersOf(text: string, max = 3): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim().split(/\s+/))
    .filter((words) => words.length > 0 && words[0])
    .map((words) => (words.length <= 2 ? words.join(' ').replace(/[.!?]+$/, '') : `${words.slice(0, 3).join(' ').replace(/[.,!?;:]+$/, '')}…`))
    .slice(0, max);
}
