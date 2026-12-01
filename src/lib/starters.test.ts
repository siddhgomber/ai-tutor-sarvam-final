import { describe, expect, it } from 'vitest';
import { startersOf } from './starters';

describe('startersOf', () => {
  it('takes the first words of each sentence of the model answer', () => {
    expect(startersOf('Good morning! Don’t worry, she will settle in quickly. We will start with her favourite songs.')).toEqual([
      'Good morning',
      'Don’t worry, she…',
      'We will start…',
    ]);
  });

  it('keeps at most three', () => {
    expect(startersOf('One two three four. Five six seven. Eight nine ten. Eleven twelve thirteen.')).toHaveLength(3);
  });
});
