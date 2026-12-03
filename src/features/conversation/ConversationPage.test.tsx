import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecorderStatus, RecordingResult } from '@/hooks/useRecorder';
import { renderRoute } from '@/test/utils';

// The browser microphone isn't available in jsdom: drive the recorder by hand.
let nextTranscript: string | null = null;
let micOutcome: RecorderStatus = 'recording';
vi.mock('@/hooks/useRecorder', () => ({
  useRecorder: () => {
    const [status, setStatus] = useState<RecorderStatus>('idle');
    return {
      status,
      levels: [0.5, 0.5, 0.5, 0.5, 0.5],
      start: async () => setStatus(micOutcome),
      stop: async (): Promise<RecordingResult> => {
        setStatus('idle');
        return { audio: null, transcript: nextTranscript };
      },
      cancel: () => setStatus('idle'),
    };
  },
}));

beforeEach(() => {
  nextTranscript = null;
  micOutcome = 'recording';
});

/** Typing (FR-16): offered when the microphone is off, and in quiet mode. */
async function openTyping(user: ReturnType<typeof userEvent.setup>) {
  micOutcome = 'denied';
  await user.click(await screen.findByRole('button', { name: 'Start speaking your reply' }));
  await user.click(await screen.findByRole('button', { name: 'Type instead' }));
  micOutcome = 'recording';
}

async function speak(user: ReturnType<typeof userEvent.setup>, transcript: string | null) {
  nextTranscript = transcript;
  await user.click(await screen.findByRole('button', { name: 'Start speaking your reply' }));
  await user.click(await screen.findByRole('button', { name: 'Stop and send your reply' }));
}

describe('Conversation', () => {
  it('runs a turn: hint → listening → grammar fix → next line', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');

    expect(await screen.findByText('Response 1 of 5')).toBeInTheDocument();
    expect(screen.getByText('Ria’s mother at the gate, in Ria’s first week of school.', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Tap and speak your reply')).toBeInTheDocument();
    // A few words to start from; the full answer waits until she asks for it.
    const hint = screen.getByRole('region', { name: 'Suggested reply' });
    expect(within(hint).getByText('She will…')).toBeInTheDocument();
    expect(screen.queryByText(/We will start with her favourite songs/)).not.toBeInTheDocument();
    await user.click(within(hint).getByRole('button', { name: 'Show a full answer' }));
    expect(screen.getByText(/We will start with her favourite songs/)).toBeInTheDocument();
    expect(screen.getByText('Try it in your own words first')).toBeInTheDocument();
    expect(screen.queryByText('Speaking only. We never judge your accent.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Start speaking your reply' }));
    expect(await screen.findByText('Speak at your own pace')).toBeInTheDocument();
    expect(screen.getByText('Recording · we’re listening')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stop and send your reply' }));

    expect(await screen.findByRole('heading', { name: 'Grammar fix' })).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Grammar fix' });
    expect(card).toHaveTextContent('You answered her worry clearly');
    expect(card).toHaveTextContent('Tense'); // what kind of slip it was
    // Her whole reply, put right; then a more natural way to say it, if she likes.
    expect(card).toHaveTextContent(/Try\s*Good morning\. Don’t worry, she will settle quickly\./);
    expect(card).toHaveTextContent(/Sounds more natural · optional\s*“\.\.\.she will settle in quickly\.”/);
    expect(screen.queryByRole('button', { name: 'Not what I said? Say it again' })).not.toBeInTheDocument();
    // The slip is marked in her own words, and the new words in the fix stand out.
    expect(within(card).getByText('will', { selector: 'ins' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Conversation so far' }).querySelector('mark')).toHaveTextContent('(mistake: settle)');

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Response 2 of 5')).toBeInTheDocument();
  });

  it('"Say It Again" lets the teacher retry the same line', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await speak(user, 'Don’t worry, she settle quickly.');
    await user.click(await screen.findByRole('button', { name: 'Say it again' }));
    await speak(user, 'Don’t worry, she will settle in quickly.');
    expect(await screen.findByRole('heading', { name: 'Well said!' })).toBeInTheDocument();
    expect(screen.getByText('No grammar fixes needed.')).toBeInTheDocument();
    expect((await screen.findByText('Response 1 of 5'))).toBeInTheDocument();
  });

  it('asks to try again when nothing was heard', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await speak(user, 'um');
    expect(await screen.findByRole('alert')).toHaveTextContent('We didn’t catch that');
    expect(screen.getByText('Nothing was saved from that try.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
  });

  it('explains a blocked microphone', async () => {
    micOutcome = 'denied';
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await user.click(await screen.findByRole('button', { name: 'Start speaking your reply' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Microphone is off');
    expect(screen.getByText('Your place is saved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start speaking your reply' })).toBeDisabled();
  });

  it('"Show chat" shows the whole conversation, each fix folded under her line', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await speak(user, null);
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await screen.findByText('Response 2 of 5');
    // Just this line by default…
    expect(screen.getByRole('list', { name: 'Conversation so far' })).not.toHaveTextContent('Ria is a little nervous today.');
    await user.click(screen.getByRole('button', { name: 'Show chat' }));
    const chat = screen.getByRole('list', { name: 'Conversation so far' });
    expect(chat).toHaveTextContent('Good morning, Priya ma’am! Ria is a little nervous today.');
    expect(chat).toHaveTextContent('Good morning. Don’t worry, she settle quickly.');
    expect(chat).toHaveTextContent('She cried a lot last night about school.');
    await user.click(within(chat).getByRole('button', { name: /1 fix · Tap to see/ }));
    expect(chat).toHaveTextContent(/Try\s+Don’t worry, she will settle quickly\./);
    expect(screen.getByRole('button', { name: 'Hide chat' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('back asks before leaving, and the place is saved', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await speak(user, null);
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await screen.findByText('Response 2 of 5');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Leave this moment?', hidden: true })).toBeInTheDocument();
    expect(screen.getByText('Your place is saved. You can continue from Response 2 any time.')).toBeInTheDocument();
  });

  it('after the last line goes to the full chat, then a "Well done" summary', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/moments/morning-greeting');
    for (let i = 1; i <= 5; i++) {
      await screen.findByText(`Response ${i} of 5`);
      await speak(user, null);
      await user.click(await screen.findByRole('button', { name: 'Continue' }));
    }
    expect(await screen.findByText('Your conversation with Ria’s mother')).toBeInTheDocument();
    expect(screen.getByText(/5 responses · \d correct · \d fix/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/moments/morning-greeting/chat');

    await user.click(screen.getByRole('link', { name: 'See summary' }));
    expect(await screen.findByRole('heading', { name: 'Well done, Priya!' })).toBeInTheDocument();
    expect(screen.getByText('You finished Morning Greeting at Drop-off.')).toBeInTheDocument();
    expect(screen.getByText(/of 5 responses correct · first attempt/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What went well' })).toBeInTheDocument();
    expect(screen.getByText('Now open')).toBeInTheDocument(); // moments open in order: pick-up is next
    expect(screen.getByRole('heading', { name: 'Sentences to practise' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Next moment' })).toHaveAttribute('href', '/moments/pickup-update/learn');
    await act(async () => {
      await router.navigate('/moments/morning-greeting/summary');
    });
    expect(await screen.findByRole('heading', { name: 'Your summary' })).toBeInTheDocument();
    expect(screen.getByText('correct')).toBeInTheDocument();
  });

  it('typing fallback: type a reply instead of speaking, with a grammar tip', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await openTyping(user);
    await user.type(screen.getByRole('textbox', { name: 'Type your reply' }), 'Good morning. Don’t worry, she settle quickly.');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('heading', { name: 'Grammar fix' })).toBeInTheDocument();
    expect(screen.getByText(/Use “will” for something that happens later/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Listen' })).toBeInTheDocument();
  });

  it('notices several slips at once and sorts them by category', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await openTyping(user);
    await user.type(
      screen.getByRole('textbox', { name: 'Type your reply' }),
      'Don’t worry, she settle quickly. She have many friends and he like the songs.',
    );
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('heading', { name: '3 grammar fixes' })).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Grammar fix' });
    // One group per kind of slip, each slip with its own one-change fix.
    const tense = within(card).getByRole('region', { name: 'Tense' });
    expect(tense).toHaveTextContent(/Try\s+Don’t worry, she will settle quickly\./);
    const agreement = within(card).getByRole('region', { name: 'He / she + verb' });
    expect(agreement).toHaveTextContent('× 2');
    expect(agreement).toHaveTextContent(/Try\s+She has many friends and he like the songs\./);
    expect(agreement).toHaveTextContent(/Try\s+She have many friends and he likes the songs\./);
    // Then her whole reply with every fix, which she can hear and save too.
    expect(card).toHaveTextContent(/All together\s*Don’t worry, she will settle quickly\. She has many friends and he likes the songs\./);
    expect(within(card).getByRole('button', { name: /Save to phrasebook: Don’t worry, she will settle quickly\. She has/ })).toBeInTheDocument();
    // Every slip is marked in her own words in the chat.
    const marks = screen.getByRole('list', { name: 'Conversation so far' }).querySelectorAll('mark');
    expect([...marks].map((m) => m.textContent)).toEqual(['(mistake: settle)', '(mistake: have)', '(mistake: like)']);
  });

  it('after “Say it again”, highlights what she fixed and the summary lists it', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/moments/morning-greeting');
    await openTyping(user);
    await user.type(screen.getByRole('textbox', { name: 'Type your reply' }), 'Don’t worry, she settle quickly.');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('heading', { name: 'Grammar fix' })).toBeInTheDocument();
    // Mistakes are marked in her words, never struck out.
    const card = screen.getByRole('region', { name: 'Grammar fix' });
    expect(card.querySelector('s, del')).toBeNull();
    expect(screen.getByRole('list', { name: 'Conversation so far' })).toHaveTextContent('(mistake: settle)');

    await user.click(within(card).getByRole('button', { name: 'Say it again' }));
    const box = await screen.findByRole('textbox', { name: 'Type your reply' });
    await user.clear(box);
    await user.type(box, 'Don’t worry, she will settle in quickly.');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(/You fixed it: “will”/)).toBeInTheDocument();
    const marks = [...screen.getByRole('list', { name: 'Conversation so far' }).querySelectorAll('mark')].map((m) => m.textContent);
    expect(marks).toContain('(improved: will)');

    // Finish the role-play: the summary shows the line under "You improved".
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    for (let i = 2; i <= 5; i++) {
      await screen.findByText(`Response ${i} of 5`);
      await user.type(await screen.findByRole('textbox', { name: 'Type your reply' }), 'Thank you ma’am, I will check today itself.{Enter}');
      await user.click(await screen.findByRole('button', { name: 'Continue' }));
    }
    await act(async () => {
      await router.navigate('/moments/morning-greeting/summary');
    });
    const improved = await screen.findByRole('region', { name: 'You improved' });
    expect(improved).toHaveTextContent(/On another try\s*Don’t worry, she \(mistake: settle\) quickly\./);
    expect(improved).toHaveTextContent(/This time\s*Don’t worry, she \(improved: will\) settle in quickly\./);
  });

  it('typing works from the keyboard: the box takes the cursor, Enter sends, focus lands on the feedback', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await openTyping(user);
    const box = await screen.findByRole('textbox', { name: 'Type your reply' });
    expect(box).toHaveFocus();
    await user.keyboard('Don’t worry, she settle quickly.{Shift>}{Enter}{/Shift}');
    expect(box).toHaveValue('Don’t worry, she settle quickly.\n'); // Shift+Enter: a new line
    await user.keyboard('{Enter}');
    const card = await screen.findByRole('region', { name: 'Grammar fix' });
    expect(card).toHaveFocus();
    await user.click(within(card).getByRole('button', { name: 'Say it again' }));
    expect(await screen.findByRole('textbox', { name: 'Type your reply' })).toHaveFocus();
  });

  it('the first chat never shows marks and returns home at the end', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/moments/hello-elsa');
    for (let i = 1; i <= 3; i++) {
      await screen.findByText(`Response ${i} of 3`);
      await speak(user, 'I teach Pre-K and my class has eighteen children.');
    }
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(screen.queryByRole('heading', { name: 'Grammar fix' })).not.toBeInTheDocument();
  });

  it('Rehearse now runs only the first three lines', async () => {
    renderRoute({ pathname: '/moments/phone-call', state: { quick: true } });
    expect(await screen.findByText('Response 1 of 3')).toBeInTheDocument();
    expect(screen.getByText('Rehearse now')).toBeInTheDocument();
  });

  it('shows an error for a moment that does not exist', async () => {
    renderRoute('/moments/nope');
    expect(await screen.findByRole('alert')).toHaveTextContent('Moment not found');
  });
});
