/**
 * "I understand" when the phone can't save it: the app still opens for this session, and the
 * person is told in one plain sentence that the disclaimer may show again, then continues home.
 */
import { fireEvent, screen } from 'expo-router/testing-library';

import { renderApp } from './gate-harness';

jest.mock('expo-sqlite/kv-store', () => ({
  Storage: {
    getItemSync: () => null,
    setItemSync: () => {
      throw new Error('database or disk is full');
    },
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

describe('acknowledgement that cannot be saved', () => {
  it('says so in plain words, then Continue goes home', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const app = await renderApp('/');
    expect(app.getPathname()).toBe('/welcome');

    await fireEvent.press(screen.getByRole('button', { name: 'I understand' }));
    expect(app.getPathname()).toBe('/welcome');
    expect(
      screen.getByText("Label Check couldn't save that you've read this, so it may show again next time."),
    ).toBeTruthy();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('could not save'), expect.any(Error));

    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(app.getPathname()).toBe('/');
    expect(screen.getByText('Home screen')).toBeTruthy();
  });
});
