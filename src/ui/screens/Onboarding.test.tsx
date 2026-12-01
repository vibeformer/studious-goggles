// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { realContent, testClock } from '../../app/test-content';
import { IOS_GUIDANCE } from '../../push/client';
import { MockPushApi, type PushApi } from '../../push/api';
import { defaultProfile, deleteAllData, getProfile, putProfile } from '../../storage/db';
import { keyboard } from '../games/test-utils';
import { OnboardingScreen } from './Onboarding';
import { SettingsScreen } from './Settings';
import { renderScreen } from './test-render';

const realUA = navigator.userAgent;
const setUA = (ua: string) => Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });

afterEach(async () => {
  cleanup();
  setUA(realUA);
  location.hash = '#/';
  await deleteAllData();
});

describe('Onboarding', () => {
  it('walks through interests, reminder, and knocks to the first level with the keyboard', async () => {
    renderScreen(<OnboardingScreen />, { content: realContent(), clock: testClock() });
    const kb = keyboard();
    await kb.press(await screen.findByRole('button', { name: "Let's begin" }));
    const history = screen.getByRole('button', { name: 'History', pressed: false });
    await kb.press(history);
    expect(history.getAttribute('aria-pressed')).toBe('true');
    await kb.press(screen.getByRole('button', { name: 'Next' }));

    const reminder = screen.getByRole('group', { name: 'Daily knock time' });
    expect((reminder.querySelectorAll('select')[0] as HTMLSelectElement).value).toBe('08');
    expect((reminder.querySelectorAll('select')[1] as HTMLSelectElement).value).toBe('30');
    expect((screen.getByRole('group', { name: 'Quiet hours start' }).querySelector('select') as HTMLSelectElement).value).toBe('21');
    expect((screen.getByRole('group', { name: 'Quiet hours end' }).querySelector('select') as HTMLSelectElement).value).toBe('08');
    await kb.press(screen.getByRole('button', { name: 'Next' }));

    // jsdom has no Notification API: knocks are unsupported, and the app says so kindly.
    expect(screen.getByRole('button', { name: 'Maybe later' })).toBeTruthy();
    await kb.press(screen.getByRole('button', { name: 'Turn on daily knocks' }));
    expect(await screen.findByText(/can't show notifications/)).toBeTruthy();
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    await kb.press(screen.getByRole('button', { name: 'Open your first volume' }));
    // Picking History puts the history chapter (rulers) first.
    await waitFor(() => expect(location.hash).toBe('#/level/rulers-01'));
    expect(await getProfile()).toMatchObject({ onboarded: true, interests: ['history'], reminderTime: '08:30', quiet: { start: '21:00', end: '08:00' }, timeZone: 'Europe/London' });
  });

  it('shows the Add to Home Screen guidance on iPhone instead of asking for permission', async () => {
    setUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1');
    renderScreen(<OnboardingScreen />, { content: realContent(), clock: testClock() });
    const kb = keyboard();
    await kb.press(await screen.findByRole('button', { name: "Let's begin" }));
    await kb.press(screen.getByRole('button', { name: 'Next' }));
    await kb.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByTestId('ios-guidance').textContent).toBe(IOS_GUIDANCE);
    expect(screen.queryByRole('button', { name: 'Turn on daily knocks' })).toBeNull();
  });
});

describe('Settings: delete my data', () => {
  const seed = () => putProfile({ ...defaultProfile('Europe/London'), onboarded: true, anonId: 'id-1', knocksEnabled: true });

  it('removes the server record, wipes the device, and returns to onboarding', async () => {
    await seed();
    localStorage.setItem('kk-mock-push', JSON.stringify({ id: 'id-1' }));
    const api = new MockPushApi(localStorage, async () => {});
    const remove = vi.spyOn(api, 'remove');
    renderScreen(<SettingsScreen />, { content: realContent(), clock: testClock(), api });
    const kb = keyboard();
    expect(await screen.findByRole('button', { name: 'Knock now' })).toBeTruthy();
    // The screen heading takes focus after mount; wait for it so it cannot steal focus from the press.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Settings' })));
    await kb.press(screen.getByRole('button', { name: 'Delete my data' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete everything?' });
    expect(dialog).toBeTruthy();
    await kb.press(screen.getByRole('button', { name: 'Delete everything' }));
    await waitFor(() => expect(location.hash).toBe('#/onboarding'));
    expect(remove).toHaveBeenCalledWith('id-1');
    expect(await getProfile()).toBeUndefined();
    expect(localStorage.getItem('kk-mock-push')).toBeNull();
  });

  it('offers "Delete on this device anyway" when the server cannot be reached', async () => {
    await seed();
    const api: PushApi = {
      mode: 'mock',
      register: async () => {},
      remove: async () => {
        throw new Error('offline');
      },
      knockNow: async () => 'sent',
    };
    renderScreen(<SettingsScreen />, { content: realContent(), clock: testClock(), api });
    const kb = keyboard();
    expect(await screen.findByRole('button', { name: 'Knock now' })).toBeTruthy();
    // The screen heading takes focus after mount; wait for it so it cannot steal focus from the press.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Settings' })));
    await kb.press(screen.getByRole('button', { name: 'Delete my data' }));
    await kb.press(await screen.findByRole('button', { name: 'Delete everything' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(await getProfile()).toBeDefined();
    await kb.press(screen.getByRole('button', { name: 'Delete on this device anyway' }));
    await waitFor(() => expect(location.hash).toBe('#/onboarding'));
    expect(await getProfile()).toBeUndefined();
  });
});
