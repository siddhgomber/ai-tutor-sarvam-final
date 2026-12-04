import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderRoute, testApi } from '@/test/utils';

describe('Progress', () => {
  it('shows the empty state before any moment is finished', async () => {
    renderRoute('/progress');
    expect(await screen.findByText('Finish your first moment to see your progress here.')).toBeInTheDocument();
    const first = screen.getByRole('heading', { name: 'Morning Greeting at Drop-off' }).closest('li') as HTMLElement;
    expect(first).toHaveTextContent('Not started yet');
    expect(within(first).getByRole('link', { name: 'Start Morning Greeting at Drop-off' })).toHaveAttribute('href', '/moments/morning-greeting/learn');
    expect(screen.getAllByText('Locked')).toHaveLength(4);
    expect(screen.getByText('Only you can see this. Your centre head never does.')).toBeInTheDocument();
  });

  it('compares the first and latest attempt per moment', async () => {
    const api = testApi();
    api.seedDemoProgress();
    renderRoute('/progress', api);
    expect(await screen.findByRole('heading', { name: 'Your moments' })).toBeInTheDocument();
    expect(screen.getByText('of 5 moments done')).toBeInTheDocument();
    expect(screen.getByText('Your latest attempts have more correct responses than your first.')).toBeInTheDocument();
    const greeting = screen.getByRole('heading', { name: 'Morning Greeting at Drop-off' }).closest('li') as HTMLElement;
    expect(greeting).toHaveTextContent('2 attempts');
    expect(within(greeting).getByRole('img', { name: 'First attempt: 3 of 5 correct' })).toBeInTheDocument();
    expect(within(greeting).getByRole('img', { name: 'Latest attempt: 4 of 5 correct' })).toBeInTheDocument();
    const pickup = screen.getByRole('heading', { name: 'Pick-up Update' }).closest('li') as HTMLElement;
    expect(within(pickup).getByRole('img', { name: 'First attempt: 5 of 8 correct' })).toBeInTheDocument();
    expect(within(pickup).getByRole('link', { name: 'Redo to see your latest attempt' })).toHaveAttribute('href', '/moments/pickup-update/summary');
    expect(screen.getByText(/Response 5 of 11 · first attempt in progress/)).toBeInTheDocument();
    expect(screen.getAllByText('Locked')).toHaveLength(2);
    expect(screen.queryByRole('heading', { name: 'Gently, over time' })).not.toBeInTheDocument(); // not in v5
    expect(screen.getByText('Only you can see this. Your centre head never does.')).toBeInTheDocument();
  });
});
