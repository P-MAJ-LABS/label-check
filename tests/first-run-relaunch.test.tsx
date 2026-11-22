/**
 * A launch after the disclaimer was acknowledged (spec/product.md flow 1: "Next launch goes
 * straight to home"): the stored acknowledgement is read back, no route is redirected, and the
 * disclaimer stays reachable (from Settings) with Back instead of "I understand".
 */
import { fireEvent, screen } from 'expo-router/testing-library';

import { ACK_KEY, protectedLog, renderApp } from './gate-harness';

// Stored by an earlier launch, before any app module reads it.
const mockKv = new Map<string, string>([['label-check.disclaimer-acknowledged', '2026-11-21T10:00:00.000Z']]);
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

describe('launch after acknowledging', () => {
  it('uses the same storage key the first run writes', () => {
    expect([...mockKv.keys()]).toEqual([ACK_KEY]);
  });

  it('opens a deep link directly', async () => {
    const app = await renderApp('/sources');
    expect(app.getPathname()).toBe('/sources');
    expect(screen.getByText('Sources screen')).toBeTruthy();
    expect(protectedLog).toContain('effect');
    app.unmount();
  });

  it('shows the disclaimer on request with Back, not I understand', async () => {
    const app = await renderApp('/welcome');
    expect(app.getPathname()).toBe('/welcome');
    expect(screen.getByText('Disclaimer')).toBeTruthy();
    expect(screen.getByText(/It is not medical advice/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'I understand' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(app.getPathname()).toBe('/');
  });
});
