import { twMerge } from 'tailwind-merge';

/** Join class names, skipping falsy values; a later Tailwind class wins over an earlier one it conflicts with. */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return twMerge(parts.filter(Boolean).join(' '));
}
