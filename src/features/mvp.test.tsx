import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeMic } from '@/test/fakeMic';
import { createMockApi } from '@/api/mock/mockApi';
import { memoryStore, renderRoute, testApi } from '@/test/utils';

vi.mock('@/hooks/useRecorder', () => import('@/test/fakeMic'));
beforeEach(() => fakeMic.reset());

describe('Meet ELSA (day 0)', () => {
  it('shows once, then starts on Home', async () => {
    const user = userEvent.setup();
    const api = createMockApi({ storage: memoryStore(), latencyMs: 0 });
    const { router } = renderRoute('/welcome', api);
    expect(await screen.findByRole('heading', { name: 'Hi, I’m ELSA' })).toBeInTheDocument();
    expect(screen.getByText('Your AI practice partner')).toBeInTheDocument();
    expect(screen.getByText('You’ll see this screen only once.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Let’s start' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect((await api.getHome()).consented).toBe(true);
  });
});

describe('Learn step', () => {
  it('shows key phrases to hear and save, and the tip', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/moments/morning-greeting/learn');
    expect(await screen.findByRole('heading', { name: 'Drop-off: calm and clear' })).toBeInTheDocument();
    expect(screen.getByText('“Just to confirm: five ml at eleven?”')).toBeInTheDocument();
    expect(screen.getByText(/Use “will” for promises/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start the role-play' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/moments/morning-greeting'));
  });
});

describe('Rehearse now', () => {
  it('lists open moments and starts a quick run', async () => {
    renderRoute('/rehearse');
    const programme = await screen.findByRole('heading', { name: 'Programme moments' });
    expect(programme).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Morning Greeting at Drop-off/ })).toHaveAttribute('href', '/moments/morning-greeting');
    expect(screen.queryByRole('link', { name: /Parent Meeting/ })).not.toBeInTheDocument(); // still locked
  });
});

describe('Tell me what happened', () => {
  it('spoken story (recorded and uploaded): one fix, a better line, names removed', async () => {
    const user = userEvent.setup();
    renderRoute('/story');
    // jsdom has no sockets, so the story is recorded and uploaded.
    fakeMic.transcript = 'A boy named Rohan cried and I told his mother he eat well.';
    await user.click(await screen.findByRole('button', { name: 'Tap and tell me' }));
    await user.click(await screen.findByRole('button', { name: 'Stop and send' }));
    expect(await screen.findByRole('heading', { name: 'Next time, you could say' })).toBeInTheDocument();
    expect(screen.queryByText(/Rohan/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Grammar fix' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tell another' }));
    expect(await screen.findByRole('heading', { name: 'Earlier stories' })).toBeInTheDocument();
  });
});

describe('Certificate', () => {
  it('shows what is left before it is earned', async () => {
    renderRoute('/certificate');
    expect(await screen.findByRole('heading', { name: 'Not yet earned' })).toBeInTheDocument();
    expect(screen.getByText('15 more practice days')).toBeInTheDocument();
  });
});

describe('Settings', () => {
  it('saves preferences and deletes practice data after confirming', async () => {
    const user = userEvent.setup();
    const api = testApi();
    renderRoute('/settings', api);
    await user.click(await screen.findByRole('button', { name: /After lunch/ }));
    await vi.waitFor(async () => expect((await api.getPreferences()).nudgeTime).toBe('13:30'));

    await user.click(screen.getByRole('button', { name: 'Delete my data' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    await user.click(within(dialog).getByRole('button', { name: 'Delete', hidden: true }));
    expect(await screen.findByText('Your practice data was deleted.')).toBeInTheDocument();
  });
});
