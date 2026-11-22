/**
 * Home and My medications when the phone's medication storage can't be read (spec/product.md
 * done-list 2, 12; constitution 6): never "None saved yet", the same plain sentence on both, and
 * no Remove all when the storage won't even open (it would fail too). Requests stay blocked.
 */
import { render, screen } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeRoute from '../src/app/index';
import MedsRoute from '../src/app/meds';
import { medicationStore } from '../src/meds';
import { containsForbiddenTerm } from '../src/net';

// SQLite that cannot be opened at all (the Android side of the storage pair).
jest.mock('expo-sqlite', () => ({
  openDatabaseSync: () => {
    throw new Error('unable to open database file');
  },
}));

jest.mock('../src/firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('twin mode makes no Firebase call')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
    Link: ({ children }: { children: ReactNode }) => <Text>{children}</Text>,
  };
});

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const RESTART = 'Close Label Check completely and open it again. If this keeps happening, reinstall the app.';

async function show(route: ReactElement): Promise<void> {
  await render(<SafeAreaProvider initialMetrics={METRICS}>{route}</SafeAreaProvider>);
}

beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  medicationStore();
});

afterAll(() => jest.restoreAllMocks());

describe('medication storage that cannot be opened', () => {
  it('home does not say "None saved yet"; it shows the sentence My medications shows', async () => {
    await show(<HomeRoute />);
    expect(screen.queryByText(/None saved yet/)).toBeNull();
    const sentence = medicationStore().getSnapshot().loadError;
    expect(sentence).toContain(RESTART);
    expect(screen.getByText(sentence ?? '')).toBeTruthy();
  });

  it('My medications says to restart, then reinstall, and offers no Remove all', async () => {
    await show(<MedsRoute />);
    expect(screen.getByText(new RegExp(RESTART.replace(/\./g, '\\.')))).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove all' })).toBeNull();
    expect(screen.queryByText(/No medications saved yet/)).toBeNull();
  });

  it('stays fail-closed: every request is refused', () => {
    expect(containsForbiddenTerm('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=1')).toBe(true);
  });
});
