import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function expectAccessible(page: Page) {
  // Let entrance animations finish first: half-faded text would read as low contrast. A short
  // settle first, so cards that mount a moment after the page (rewards, toasts) are counted too.
  await page.waitForTimeout(300);
  await page
    .waitForFunction(
      `document.getAnimations().every((a) => {
        const t = a.effect && a.effect.getComputedTiming();
        const short = t && t.iterations !== Infinity && Number(t.endTime || 0) <= 2000;
        return !short || a.playState === 'finished';
      })`,
      undefined,
      { timeout: 3000 },
    )
    .catch(() => undefined);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

/**
 * Stand-in speech-to-text: the browser "hears" whatever `say(page, …)` set last (or nothing, and
 * the demo build then uses each line's scripted reply). The microphone itself is Chrome's fake device.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = globalThis as unknown as Record<string, unknown>;
    class FakeRecognition {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      heard = false;
      hear() {
        const words = w.__elsaWords;
        if (this.heard || typeof words !== 'string') return;
        this.heard = true;
        this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: words } }] });
      }
      start() {
        setTimeout(() => this.hear(), 50);
      }
      stop() {
        this.hear(); // however quickly she stops, the words arrive first
        setTimeout(() => this.onend?.(), 0);
      }
      abort() {
        this.stop();
      }
    }
    w.SpeechRecognition = FakeRecognition;
    w.webkitSpeechRecognition = FakeRecognition;
  });
});

async function say(page: Page, words: string) {
  await page.evaluate((text) => {
    (globalThis as unknown as Record<string, unknown>).__elsaWords = text;
  }, words);
}

/**
 * Several slips at once: a text reprompt with hints on the first two tries, then (after the third)
 * every fix sorted by kind, with the whole reply fixed at the end — spoken.
 */
async function speakSeveralSlips(page: Page) {
  await page.goto('/moments/pickup-update');
  await say(page, 'Yes ma’am, she have her bag. He like the new teacher.');
  await replyOnce(page);
  await expect(page.getByRole('region', { name: 'Have another go' })).toContainText('There are 2 small things to fix.');
  await replyOnce(page);
  await replyOnce(page);
  await expect(page.getByRole('heading', { name: '2 grammar fixes' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Let’s keep going. Here is one way to say it:' })).toBeVisible();
  await expect(page.getByText('All together')).toBeVisible();
}

async function replyOnce(page: Page) {
  await page.getByRole('button', { name: 'Start speaking your reply' }).click();
  await page.getByRole('button', { name: 'Stop and send your reply' }).click();
}

/** Reply until the line is done (a slip is tried again, at most three times), then Continue. */
async function finishLine(page: Page) {
  const done = page.getByRole('button', { name: 'Continue' });
  for (let i = 0; i < 3 && !(await done.isVisible()); i++) {
    await replyOnce(page);
    await expect(done.or(page.getByRole('region', { name: 'Have another go' }))).toBeVisible();
  }
  await done.click();
}

test('day 0 to a finished moment, end to end', async ({ page }) => {
  test.setTimeout(90_000); // a whole moment, with an accessibility check on every screen
  // Meet VANI: shown once, then Home.
  await page.goto('/?demo=reset');
  await expect(page.getByRole('heading', { name: 'Hi, I’m VANI' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Let’s start' }).click();

  // Home: no moments done yet; the first one is ready to start.
  await expect(page.getByRole('heading', { name: 'Hi Priya!' })).toBeVisible();
  await expect(page.getByText('0 of 5 moments done').first()).toBeVisible();
  await expect(page.getByText('Only you see your practice')).toBeVisible();
  await expectAccessible(page);

  // Learn → role-play.
  await page.getByRole('link', { name: 'Start Morning Greeting at Drop-off' }).click();
  await expect(page.getByRole('heading', { name: 'Drop-off: calm and clear' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Start the role-play' }).click();
  await expect(page.getByText('Response 1 of 5')).toBeVisible();
  // Speaking only: no reply box.
  await expect(page.getByText('Tap and speak your reply')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expectAccessible(page);
  // No full answer to read out: a few words to start from. The whole chat and the leave sheet are accessible too.
  await expect(page.getByRole('button', { name: /full answer/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'open the hint' }).click();
  await expect(page.getByText('She will…')).toBeVisible();
  await expectAccessible(page);
  // The chat is open by default; "Hide chat" shows the parent's still 2D picture instead.
  await page.getByRole('button', { name: 'Hide chat' }).click();
  await expect(page.getByRole('figure')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Show chat' }).click();

  // A rude reply (with grammar mistakes) is asked to speak with compassion; the line stays.
  await say(page, 'Shut up, you is very stupid mother.');
  await replyOnce(page);
  await expect(page.getByText('Let’s keep it kind')).toBeVisible();
  await expect(page.getByText('Response 1 of 5')).toBeVisible();
  await expectAccessible(page);
  await page.evaluate(() => delete (globalThis as unknown as Record<string, unknown>).__elsaWords); // back to the demo line

  // A slip: a text reprompt and hints she reveals one at a time; then she says it again.
  await replyOnce(page);
  const retry = page.getByRole('region', { name: 'Have another go' });
  await expect(retry).toContainText('Almost! Have another go at your reply to Ria’s mother.');
  await retry.getByRole('button', { name: 'open the hint' }).click();
  await expect(retry.getByText('Think about when this happens.')).toBeVisible();
  await expectAccessible(page);
  await say(page, 'Good morning! Don’t worry, she will settle in quickly.');
  await replyOnce(page);
  await expect(page.getByRole('heading', { name: 'Well said!' })).toBeVisible();
  await expect(page.getByText(/You fixed it: “will”/)).toBeVisible();
  await expectAccessible(page);
  await say(page, '');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Response 2 of 5')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Leave this moment?' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Keep practising' }).click();

  for (let i = 2; i <= 5; i++) {
    await expect(page.getByText(`Response ${i} of 5`)).toBeVisible();
    await finishLine(page);
  }

  await expect(page.getByText('Your conversation with Ria’s mother')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'See summary' }).click();
  await expect(page.getByRole('heading', { name: 'Well done, Priya!' })).toBeVisible();
  await expect(page.getByText('Now open')).toBeVisible(); // moments open in order
  await expectAccessible(page);

  await page.goto('/progress');
  await expect(page.getByRole('img', { name: 'First attempt: 3 of 5 correct' })).toBeVisible();
  await expectAccessible(page);
});

test('story, rehearse, certificate and settings screens are accessible', async ({ page }) => {
  await page.goto('/?demo=progress');
  await expect(page.getByText('Where you left off')).toBeVisible();
  await expectAccessible(page);

  await page.goto('/story'); // the demo build has no realtime socket: the story is recorded and uploaded
  await say(page, 'A parent asked me about lunch and I said he eat well today.');
  await page.getByRole('button', { name: 'Tap and tell me' }).click();
  await page.getByRole('button', { name: 'Stop and send' }).click();
  await expect(page.getByRole('heading', { name: 'Next time, you could say' })).toBeVisible();
  await expectAccessible(page);

  await speakSeveralSlips(page);
  await expectAccessible(page);

  await page.goto('/rehearse');
  await expect(page.getByRole('heading', { name: 'Programme moments' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: /A Parent Calls/ }).click();
  await expect(page.getByText('Response 1 of 3')).toBeVisible();

  await page.goto('/practise');
  await expect(page.getByRole('heading', { name: 'Tell me what happened' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Me', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Priya' })).toBeVisible();
  await expectAccessible(page);

  await page.goto('/certificate');
  await expect(page.getByRole('heading', { name: 'Not yet earned' })).toBeVisible();
  await expectAccessible(page);

  // Groups: start one, see the invite code, then join the demo group instead.
  await page.goto('/group');
  await expect(page.getByRole('heading', { name: 'Practise together' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('textbox', { name: 'Group name' }).fill('Lotus Room');
  await page.getByRole('button', { name: 'Start group' }).click();
  await expect(page.getByRole('heading', { name: 'Lotus Room' })).toBeVisible();
  await expect(page.getByText('Teachers (1 of 5)')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Leave group' }).click();
  await page.getByRole('button', { name: 'Yes, leave' }).click();
  await page.getByRole('textbox', { name: 'Invite code' }).fill('sun-4kd');
  await page.getByRole('button', { name: 'Join group' }).click();
  await expect(page.getByRole('heading', { name: 'Sunflower Room' })).toBeVisible();
  await expect(page.getByText('Meera Iyer')).toBeVisible();
  await expectAccessible(page);

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings and privacy' })).toBeVisible();
  await expectAccessible(page);
});

test.describe('dark appearance', () => {
  test.use({ colorScheme: 'dark' });

  test('every main screen stays readable (WCAG AA) in the dark', async ({ page }) => {
    await page.goto('/?demo=group');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expectAccessible(page);

    await page.goto('/moments/morning-greeting/learn');
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Start the role-play' }).click();
    await replyOnce(page);
    const retry = page.getByRole('region', { name: 'Have another go' });
    await retry.getByRole('button', { name: 'open the hint' }).click();
    await expect(retry.getByText('Think about when this happens.')).toBeVisible();
    await expectAccessible(page);

    await speakSeveralSlips(page);
    await expectAccessible(page);

    for (const path of ['/practise', '/me', '/group', '/progress', '/rehearse', '/certificate', '/settings']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expectAccessible(page);
    }
    await page.getByRole('radio', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});
