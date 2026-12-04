import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createMockApi } from '@/api/mock/mockApi';
import { memoryStore, renderRoute, testApi } from '@/test/utils';

describe('Home', () => {
  it('first visit: the moments in order, the first one ready to start', async () => {
    renderRoute('/');
    expect(await screen.findByRole('heading', { name: 'Hi Priya!' })).toBeInTheDocument();
    expect(screen.getByText('Practise speaking with parents, one moment at a time.')).toBeInTheDocument();
    expect(screen.getAllByText('0 of 5 moments done').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Your moments' })).toBeInTheDocument();
    expect(screen.queryByText('Where you left off')).not.toBeInTheDocument();

    const list = screen.getByRole('list', { name: 'Your moments' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Morning Greeting at Drop-off'),
      expect.stringContaining('Pick-up Update'),
      expect.stringContaining('Parent Meeting'),
      expect.stringContaining('Worried or Upset Parent'),
      expect.stringContaining('Admission Enquiry Tour'),
    ]);
    // The one to do now is highlighted with its Start button (to the Learn step first).
    expect(rows[0]).toHaveAttribute('aria-current', 'step');
    expect(rows[0]).toHaveTextContent(/\d+ responses/);
    expect(within(list).getByRole('link', { name: 'Start Morning Greeting at Drop-off' })).toHaveAttribute('href', '/moments/morning-greeting/learn');
    // Locked ones say what opens them and aren't links; moments open in order.
    expect(rows[1]).toHaveTextContent('Finish Morning Greeting to open');
    expect(within(rows[1] as HTMLElement).queryByRole('link')).not.toBeInTheDocument();
    expect(rows[2]).toHaveTextContent('Opens in order');
    expect(rows[4]).toHaveTextContent('The last moment · the school tour');

    // Day 0 (S02): the moments start straight after the hero; progress is one tap away; no tab bar (v5).
    expect(screen.queryByRole('heading', { name: 'How VANI works' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /See progress/ })).toHaveAttribute('href', '/progress');
    expect(screen.getByText('Only you see your practice')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  });

  it('Practise tab: story, rehearse and the anytime moments', async () => {
    renderRoute('/practise');
    expect(await screen.findByRole('heading', { name: 'Tell me what happened' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tell VANI' })).toHaveAttribute('href', '/story');
    expect(screen.getByRole('link', { name: 'Pick a moment' })).toHaveAttribute('href', '/rehearse');
    expect(screen.getByRole('link', { name: /A Parent Calls/ })).toHaveAttribute('href', '/moments/phone-call/learn');
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Practise' })).toHaveAttribute('aria-current', 'page');
  });

  it('Me tab: her numbers, then progress, certificate and settings', async () => {
    const api = testApi();
    api.seedDemoProgress();
    renderRoute('/me', api);
    expect(await screen.findByRole('heading', { name: 'Priya' })).toBeInTheDocument();
    expect(screen.getByText('Practice days').closest('div')).toHaveTextContent(/Practice days\d+/);
    expect(screen.getByRole('link', { name: /Your progress/i })).toHaveAttribute('href', '/progress');
    expect(screen.getByRole('link', { name: /Your certificate/i })).toHaveAttribute('href', '/certificate');
    expect(screen.getByRole('link', { name: /Settings and privacy/i })).toHaveAttribute('href', '/settings');
  });

  it('in progress: where she left off, done moments link to their summary', async () => {
    const api = testApi();
    api.seedDemoProgress();
    renderRoute('/', api);
    expect(await screen.findByText('Where you left off')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue Parent Meeting' })).toHaveAttribute('href', '/moments/parent-meeting');
    expect(screen.getAllByText('2 of 5 moments done').length).toBeGreaterThan(0);
    const list = screen.getByRole('list', { name: 'Your moments' });
    expect(within(list).getByRole('link', { name: 'Morning Greeting at Drop-off, done. View summary' })).toHaveAttribute(
      'href',
      '/moments/morning-greeting/summary',
    );
    expect(within(list).getByRole('link', { name: 'Continue Parent Meeting. In progress' })).toHaveAttribute('href', '/moments/parent-meeting');
    expect(screen.getByRole('link', { name: /See progress/ })).toHaveAttribute('href', '/progress');
    expect(screen.queryByRole('heading', { name: 'How VANI works' })).not.toBeInTheDocument();
  });

  it('sends a teacher who hasn’t accepted yet to the welcome screens', async () => {
    const api = createMockApi({ storage: memoryStore(), latencyMs: 0 });
    const { router } = renderRoute('/', api);
    expect(await screen.findByRole('heading', { name: 'Hi, I’m VANI' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/welcome');
  });
});
