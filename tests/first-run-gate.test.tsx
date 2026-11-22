/**
 * The first-run gate through the real root layout and router (spec/product.md flow 1), on a phone
 * with nothing stored: every route lands on /welcome until "I understand", which records the
 * acknowledgement on the phone and goes home. The next launch: tests/first-run-relaunch.test.tsx
 * (its own file, so the app's modules load afresh over storage that already holds it).
 */
import { router } from 'expo-router';
import { act, fireEvent, screen } from 'expo-router/testing-library';

import { CONFIG_DEFAULTS } from '../src/firebase';
import { disclaimerVersion } from '../src/onboarding';
import { ACK_KEY, protectedLog, renderApp } from './gate-harness';

const mockKv = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  Storage: {
    getItemSync: (key: string) => mockKv.get(key) ?? null,
    setItemSync: (key: string, value: string) => mockKv.set(key, value),
  },
}));
// The layout opens the medication store at load; it plays no part in the gate.
jest.mock('../src/meds', () => ({ medicationStore: jest.fn() }));
// Twin mode makes no Firebase call; the platform file needs a native Firebase app.
jest.mock('../src/firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('twin mode makes no Firebase call')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

const FIRST_PARAGRAPH = CONFIG_DEFAULTS.disclaimer_text.split('\n\n')[0] ?? '';

describe('first run, nothing stored', () => {
  it('sends a deep link, home and in-app navigation to /welcome; I understand records it and goes home', async () => {
    const app = await renderApp('/sources');
    expect(app.getPathname()).toBe('/welcome');
    expect(screen.getByText('Before you start')).toBeTruthy();
    expect(screen.getByText(FIRST_PARAGRAPH)).toBeTruthy();
    expect(screen.getByText(/It is not medical advice/)).toBeTruthy();
    expect(screen.getByText(/never tells you a product is safe/)).toBeTruthy();
    expect(screen.getByText(/list is not complete/)).toBeTruthy();
    expect(screen.getByText(/ask your pharmacist/i)).toBeTruthy();
    expect(screen.queryByText('Sources screen')).toBeNull();
    // Not even one frame: the protected screen never rendered and none of its effects ran.
    expect(protectedLog).toEqual([]);

    // Leaving without acknowledging (a back button, a link) lands on /welcome again.
    await act(async () => router.push('/'));
    expect(app.getPathname()).toBe('/welcome');
    expect(mockKv.has(ACK_KEY)).toBe(false);
    expect(protectedLog).toEqual([]);
    expect(screen.queryByText(/couldn't save/)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'I understand' }));
    expect(app.getPathname()).toBe('/');
    expect(screen.getByText('Home screen')).toBeTruthy();
    // Recorded with the version of the text that was on screen, then the time.
    const version = disclaimerVersion(CONFIG_DEFAULTS.disclaimer_text);
    expect(mockKv.get(ACK_KEY)).toMatch(new RegExp(`^${version} \\d{4}-\\d{2}-\\d{2}T`));

    // The gate is open for the rest of this session.
    await act(async () => router.push('/sources'));
    expect(app.getPathname()).toBe('/sources');
    expect(screen.getByText('Sources screen')).toBeTruthy();
    expect(protectedLog).toContain('effect');
  });
});
