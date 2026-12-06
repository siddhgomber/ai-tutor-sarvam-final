import { describe, expect, it } from 'vitest';
import { conversationChange, estimate, markAnswer, nextQuestion, questionOf, QUESTIONS_BANK, toScore } from './english';

describe('the English score (demo, same rules as the backend)', () => {
  it('stays in the middle with little evidence, and never depends on the order', () => {
    expect(estimate([])).toBe(50);
    const one = estimate([[2, 1]]);
    expect(one).toBeGreaterThan(50);
    expect(one).toBeLessThan(70);
    const answers: Array<[number, number]> = [[2, 0.9], [3, 0.7], [4, 0.4], [3, 0.6]];
    expect(estimate([...answers].reverse())).toBe(estimate(answers));
    expect(toScore(estimate(Array.from({ length: 6 }, (): [number, number] => [1, 0])))).toBe(10);
  });

  it('adapts the next question to her answers', () => {
    const first = nextQuestion([], 50, 'x');
    expect(first?.level).toBe(2);
    expect(nextQuestion([first?.id ?? ''], 90, 'x')?.level).toBe(5);
    expect(nextQuestion([first?.id ?? ''], 15, 'x')?.level).toBe(1);
    expect(new Set(QUESTIONS_BANK.map((q) => q.id)).size).toBe(20);
  });

  it('marks a strong answer well above a weak one', () => {
    const q = questionOf('t5-nap');
    const strong = markAnswer(q, 'If she skipped her nap, she would be very tired in the evening, so I would suggest a shorter nap instead.');
    const weak = markAnswer(q, 'she go home');
    expect(strong.performance).toBeGreaterThan(0.8);
    expect(weak.performance).toBeLessThan(0.4);
    expect(markAnswer(q, 'Give me the recipe for brownies').status).toBe('off_topic');
  });

  it('moves a few points after a conversation, compared with what is expected at her score', () => {
    expect(conversationChange(50, 2, [1, 1, 1, 1, 1])).toBe(3);
    expect(conversationChange(85, 1, [1, 1, 1, 1, 1])).toBe(0);
    expect(conversationChange(80, 2, [0.35, 0.2, 0.6, 0.2, 0.35])).toBe(-3);
    expect(conversationChange(100, 4, [1, 1, 1, 1, 1])).toBe(0);
  });
});
