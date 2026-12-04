import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeMic } from '@/test/fakeMic';
import { renderRoute, testApi } from '@/test/utils';
import { ApiError } from '@/api/types';

vi.mock('@/hooks/useRecorder', () => import('@/test/fakeMic'));

beforeEach(() => {
  fakeMic.reset();
});

async function speak(user: ReturnType<typeof userEvent.setup>, transcript: string | null) {
  fakeMic.transcript = transcript;
  await user.click(await screen.findByRole('button', { name: 'Start speaking your reply' }));
  await user.click(await screen.findByRole('button', { name: 'Stop and send your reply' }));
}

describe('Conversation', () => {
  it('runs a turn: starters → listening → a text reprompt with hints → well said → the parent answers', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');

    expect(await screen.findByText('Response 1 of 5')).toBeInTheDocument();
    expect(screen.getByText('Ria’s mother at the gate, in Ria’s first week of school.', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Tap and speak your reply')).toBeInTheDocument();
    // A few words to start from — and no full answer to read out: she builds the reply herself.
    // Folded by default (Figma "open the hint"); opened, it shows the starters.
    const hint = screen.getByRole('region', { name: 'Suggested reply' });
    expect(within(hint).queryByText('She will…')).not.toBeInTheDocument();
    await user.click(within(hint).getByRole('button', { name: 'open the hint' }));
    expect(within(hint).getByText('She will…')).toBeInTheDocument();
    expect(within(hint).getByRole('button', { name: 'Hide the hint' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('button', { name: /full answer/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/We will start with her favourite songs/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Start speaking your reply' }));
    expect(await screen.findByText('Speak at your own pace')).toBeInTheDocument();
    expect(screen.getByText('Recording · we’re listening')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stop and send your reply' }));

    // A slip: a text reprompt (nothing spoken), how much to fix, and hints — never the correction itself.
    const retry = await screen.findByRole('region', { name: 'Have another go' });
    expect(retry).toHaveTextContent('Almost! Have another go at your reply to Ria’s mother.');
    expect(retry).toHaveTextContent('There is 1 small thing to fix. 2 tries left for this line.');
    expect(retry).not.toHaveTextContent('will settle');
    expect(screen.queryByRole('heading', { name: 'Grammar fix' })).not.toBeInTheDocument();
    expect(within(retry).getByText('3 hints left')).toBeInTheDocument();
    await user.click(within(retry).getByRole('button', { name: 'open the hint' }));
    const hints = await within(retry).findByRole('list', { name: 'Hints' });
    expect(hints).toHaveTextContent('Hint 1: Think about when this happens.');
    expect(within(retry).getByText('2 hints left')).toBeInTheDocument();
    expect(within(retry).getByRole('button', { name: 'Show another hint' })).toBeInTheDocument();
    expect(screen.getByText('Tap the mic and say your reply again')).toBeInTheDocument();

    await speak(user, 'Don’t worry, she will settle in quickly.');
    expect(await screen.findByRole('heading', { name: 'Well said!' })).toBeInTheDocument();
    expect(screen.getByText(/You fixed it: “will”/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Say it again' })).not.toBeInTheDocument(); // the lesson moves on

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Response 2 of 5')).toBeInTheDocument();
    // The parent reacts to what she said, then carries on with her next line.
    const chat = screen.getByRole('list', { name: 'Conversation so far' });
    expect(chat).toHaveTextContent(/(Thank you, ma’am\.|Okay, ma’am\.|Oh, I see\.|That’s good to hear\.|That’s a relief!) She cried a lot last night/);
  });

  it('after three tries the answer is shown and the conversation moves on', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await speak(user, null);
    await screen.findByRole('region', { name: 'Have another go' });
    await speak(user, null);
    await vi.waitFor(() => expect(screen.getByRole('region', { name: 'Have another go' })).toHaveTextContent(/So close! One more try.*Last try for this line\./));
    await speak(user, null);
    const moved = await screen.findByRole('region', { name: 'Let’s keep going' });
    expect(moved).toHaveTextContent('Let’s keep going. Here is one way to say it:');
    expect(moved).toHaveTextContent('“Good morning. Don’t worry, she will settle quickly.');
    const card = screen.getByRole('region', { name: 'Grammar fix' });
    expect(card).toHaveTextContent('Tense');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Response 2 of 5')).toBeInTheDocument();
  });

  it('an error on another try keeps the reprompt and the hints she opened', async () => {
    const user = userEvent.setup();
    const api = testApi();
    renderRoute('/moments/morning-greeting', api);
    await speak(user, 'Don’t worry, she settle quickly.');
    const card = await screen.findByRole('region', { name: 'Have another go' });
    await user.click(within(card).getByRole('button', { name: 'open the hint' }));
    await within(card).findByText('Think about when this happens.');
    const real = api.submitReply.bind(api);
    api.submitReply = () => Promise.reject(new ApiError('Couldn’t check that reply. Please try again.', 502, 'unavailable'));
    await speak(user, 'Don’t worry, she will settle in quickly.');
    expect(await screen.findByText('Couldn’t check that reply. Please try again.')).toBeInTheDocument();
    const still = screen.getByRole('region', { name: 'Have another go' });
    expect(within(still).getByText('Think about when this happens.')).toBeInTheDocument();
    api.submitReply = real;
    await speak(user, 'Don’t worry, she will settle in quickly.');
    expect(await screen.findByRole('heading', { name: 'Well said!' })).toBeInTheDocument();
  });

  it('a rude reply is asked to speak with compassion and try again; nothing of VANI is spoken', async () => {
    const user = userEvent.setup();
    const { useSpeech } = await import('@/lib/speech');
    const spoken: string[] = [];
    const unsub = useSpeech.subscribe((s) => s.speakingId && spoken.push(s.speakingId));
    renderRoute('/moments/morning-greeting');
    await speak(user, 'Shut up, you is very stupid mother.');
    expect(await screen.findByText('Let’s keep it kind')).toBeInTheDocument();
    expect(screen.getAllByText('Please don’t be rude. Speak to Ria’s mother with compassion, and try again.').length).toBeGreaterThan(0);
    expect(screen.getByText('Response 1 of 5')).toBeInTheDocument(); // the line stays
    await speak(user, 'Don’t worry, she will settle in quickly.');
    expect(await screen.findByRole('heading', { name: 'Well said!' })).toBeInTheDocument();
    expect(spoken.every((id) => id.startsWith('parent:'))).toBe(true);
    unsub();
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
    fakeMic.outcome = 'denied';
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await user.click(await screen.findByRole('button', { name: 'Start speaking your reply' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Microphone is off');
    expect(screen.getByText('Your work is saved')).toBeInTheDocument();
    expect(screen.getByText('Please allow VANI to use your mic for replies')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start speaking your reply' })).toBeDisabled();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument(); // no typing fallback
  });

  it('the chat is open by default: the whole conversation, each fix folded under her line', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    // Open from the start: no picture of the parent until she asks for it.
    expect(await screen.findByRole('button', { name: 'Hide chat' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('figure')).not.toBeInTheDocument();
    for (let i = 0; i < 3; i++) await speak(user, null); // three tries with the slip: the line moves on
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await screen.findByText('Response 2 of 5');
    const chat = screen.getByRole('list', { name: 'Conversation so far' });
    expect(chat).toHaveTextContent('Good morning, Priya ma’am! Ria is a little nervous today.');
    expect(chat).toHaveTextContent('Good morning. Don’t worry, she settle quickly.');
    expect(chat).toHaveTextContent('She cried a lot last night about school.');
    await user.click(within(chat).getByRole('button', { name: /1 fix · Tap to see/ }));
    expect(chat).toHaveTextContent(/Try\s+Don’t worry, she will settle quickly\./);
    // "Hide chat": the parent's picture (a still 2D avatar) and just this line.
    await user.click(screen.getByRole('button', { name: 'Hide chat' }));
    expect(screen.getByRole('figure')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Conversation so far' })).not.toHaveTextContent('Ria is a little nervous today.');
    expect(screen.getByRole('button', { name: 'Show chat' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('back asks before leaving, and the place is saved', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await speak(user, 'Don’t worry, she will settle in quickly.');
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
      await speak(user, i === 1 ? 'Don’t worry, she will settle in quickly.' : 'Thank you ma’am, I will check today itself.');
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
    expect(screen.getByRole('link', { name: 'Next moment' })).toHaveAttribute('href', '/moments/pickup-update/learn');
    await act(async () => {
      await router.navigate('/moments/morning-greeting/summary');
    });
    expect(await screen.findByRole('heading', { name: 'Your summary' })).toBeInTheDocument();
    expect(screen.getByText('correct')).toBeInTheDocument();
  });

  it('notices several slips at once and sorts them by category once the line is done', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    const said = 'Don’t worry, she settle quickly. She have many friends and he like the songs.';
    await speak(user, said);
    expect(await screen.findByText('There are 3 small things to fix. 2 tries left for this line.')).toBeInTheDocument();
    await speak(user, said);
    await vi.waitFor(() => expect(screen.getByRole('region', { name: 'Have another go' })).toHaveTextContent(/So close!/));
    await speak(user, said);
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
    // Every slip is marked in her own words in the chat.
    const marks = screen.getByRole('list', { name: 'Conversation so far' }).querySelectorAll('mark');
    expect([...marks].map((m) => m.textContent)).toEqual(['(mistake: settle)', '(mistake: have)', '(mistake: like)']);
  });

  it('after another try, highlights what she fixed and the summary lists it', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/moments/morning-greeting');
    await speak(user, 'Don’t worry, she settle quickly.');
    expect(await screen.findByRole('region', { name: 'Have another go' })).toBeInTheDocument();
    await speak(user, 'Don’t worry, she will settle in quickly.');
    expect(await screen.findByText(/You fixed it: “will”/)).toBeInTheDocument();
    const marks = [...screen.getByRole('list', { name: 'Conversation so far' }).querySelectorAll('mark')].map((m) => m.textContent);
    expect(marks).toContain('(improved: will)');

    // Finish the role-play: the summary shows the line under "You improved".
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    for (let i = 2; i <= 5; i++) {
      await screen.findByText(`Response ${i} of 5`);
      await speak(user, 'Thank you ma’am, I will check today itself.');
      await user.click(await screen.findByRole('button', { name: 'Continue' }));
    }
    await act(async () => {
      await router.navigate('/moments/morning-greeting/summary');
    });
    const improved = await screen.findByRole('region', { name: 'You improved' });
    expect(improved).toHaveTextContent(/On another try\s*Don’t worry, she \(mistake: settle\) quickly\./);
    expect(improved).toHaveTextContent(/This time\s*Don’t worry, she \(improved: will\) settle in quickly\./);
  });

  it('keyboard flow: focus lands on the reprompt, then on each hint she opens', async () => {
    const user = userEvent.setup();
    renderRoute('/moments/morning-greeting');
    await speak(user, 'Don’t worry, she settle quickly.');
    const card = await screen.findByRole('region', { name: 'Have another go' });
    expect(card).toHaveFocus();
    await user.click(within(card).getByRole('button', { name: 'open the hint' }));
    await vi.waitFor(() => expect(within(card).getByText('Think about when this happens.').closest('li')).toHaveFocus());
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
