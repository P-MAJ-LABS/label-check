/**
 * The disclaimer changes after it was acknowledged (Remote Config `disclaimer_text` edited by the
 * owner): through the real root layout and router, the person sees /welcome once more with the new
 * text, and after "I understand" the app stays open, including on later loads of the same text.
 *
 * Until Remote Config is applied this session the earlier acknowledgement holds (no /welcome flash
 * at launch while the fetch is in flight); the launch below shows that, then applies the new text.
 */
import { router } from 'expo-router';
import { act, fireEvent, screen } from 'expo-router/testing-library';

import { CONFIG_DEFAULTS } from '../src/firebase';
import { loadConfig } from '../src/firebase/config';
import { disclaimerVersion } from '../src/onboarding';
import { ACK_KEY, protectedLog, renderApp } from './gate-harness';

const NEW_TEXT = 'Label Check has a new disclaimer.\n\nIt is still not medical advice.';

// An earlier launch acknowledged the bundled disclaimer.
const mockKv = new Map<string, string>([
  ['label-check.disclaimer-acknowledged', `${disclaimerVersion(CONFIG_DEFAULTS.disclaimer_text)} 2026-11-20T10:00:00.000Z`],
]);
jest.mock('expo-sqlite/kv-store', () => ({
  Storage: {
    getItemSync: (key: string) => mockKv.get(key) ?? null,
    setItemSync: (key: string, value: string) => mockKv.set(key, value),
  },
}));
jest.mock('../src/meds', () => ({ medicationStore: jest.fn() }));
jest.mock('../src/firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('twin mode makes no Firebase call')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

const applyRemote = (disclaimer_text: string) =>
  act(async () => {
    await loadConfig(async () => ({ raw: { disclaimer_text } }));
  });

describe('the disclaimer changed since it was acknowledged', () => {
  it('shows /welcome once with the new text, then stays open', async () => {
    const app = await renderApp('/sources');
    expect(app.getPathname()).toBe('/sources');
    expect(screen.getByText('Sources screen')).toBeTruthy();

    // Remote Config lands with a new disclaimer: every route goes to /welcome again.
    await applyRemote(NEW_TEXT);
    await act(async () => {});
    expect(app.getPathname()).toBe('/welcome');
    expect(screen.getByText('Before you start')).toBeTruthy();
    expect(screen.getByText('Label Check has a new disclaimer.')).toBeTruthy();
    expect(screen.getByText('It is still not medical advice.')).toBeTruthy();

    // Leaving without acknowledging lands on /welcome again, and no protected screen renders.
    protectedLog.length = 0;
    await act(async () => router.push('/sources'));
    expect(app.getPathname()).toBe('/welcome');
    expect(protectedLog).toEqual([]);

    await fireEvent.press(screen.getByRole('button', { name: 'I understand' }));
    expect(app.getPathname()).toBe('/');
    expect(mockKv.get(ACK_KEY)?.split(' ')[0]).toBe(disclaimerVersion(NEW_TEXT));

    // Once: the same text loaded again keeps the app open.
    await applyRemote(NEW_TEXT);
    await act(async () => router.push('/sources'));
    expect(app.getPathname()).toBe('/sources');
    expect(screen.getByText('Sources screen')).toBeTruthy();
    app.unmount();
  });
});
