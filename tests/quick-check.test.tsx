/**
 * Quick check (done-list 9, flow 6) below the router: the quick screen's list, the check it starts
 * running against that list and never the saved one, and the list cleared on leaving and on a
 * saved-list check. Lives here, not beside the route, because every file under src/app is a route.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import QuickRoute from '../src/app/quick';
import ResultRoute from '../src/app/result';
import { getCheckFlow, readLabel, startCheck } from '../src/check';
import { medicationStore, quickCheckList, searchLexicon } from '../src/meds';
import type { MedicationChoice } from '../src/types';

// The Firebase platform file needs a native Firebase app; twin mode never calls it.
jest.mock('../src/firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('twin mode makes no Firebase call')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

// Jest resolves the storage pair to its Android side: an in-memory SQLite stands in for the device.
jest.mock('expo-sqlite', () => {
  const { DatabaseSync } = jest.requireActual<typeof import('node:sqlite')>('node:sqlite');
  const sqlite = new DatabaseSync(':memory:');
  const copy = (row: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(row).map(([k, v]) => [k, ArrayBuffer.isView(v) ? Uint8Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) : v]));
  return {
    openDatabaseSync: () => ({
      execSync: (sql: string) => sqlite.exec(sql),
      getFirstSync: (sql: string) => {
        const row = sqlite.prepare(sql).get();
        return row === undefined ? null : copy(row);
      },
      getAllSync: (sql: string) => sqlite.prepare(sql).all().map(copy),
      runAsync: async (sql: string, params: (string | null)[]) => sqlite.prepare(sql).run(...params),
      withTransactionSync: (task: () => void) => {
        sqlite.exec('BEGIN');
        task();
        sqlite.exec('COMMIT');
      },
    }),
  };
});

type StateEvent = { data: { state: { routes: { name: string }[] } } };
const mockPush = jest.fn();
const mockNavigation = { listener: null as ((event: StateEvent) => void) | null };
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const navigation = {
    addListener: (type: string, listener: (event: StateEvent) => void) => {
      if (type === 'state') mockNavigation.listener = listener;
      return () => {
        if (mockNavigation.listener === listener) mockNavigation.listener = null;
      };
    },
  };
  return {
    useRouter: () => ({ push: mockPush, replace: mockPush }),
    useNavigation: () => navigation,
    Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
      <Text {...rest} testID={`link:${href}`}>
        {children}
      </Text>
    ),
  };
});

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const VITAMIN_K_LABEL = 'Supplement Facts: Vitamin K (as phytonadione) 120 mcg, Calcium 200 mg.';
const QUICK_SENTENCE = 'Checked against the medications you entered for this quick check.';

function choice(label: string): MedicationChoice {
  const hit = searchLexicon(label).find((s) => s.label === label);
  if (hit === undefined) throw new Error(`${label} is not in the lexicon`);
  return { displayName: hit.label, rxcui: hit.rxcui, ingredients: hit.ingredients };
}

async function saveMedications(labels: string[]) {
  await medicationStore().removeAll();
  for (const label of labels) await medicationStore().add(choice(label));
}

async function renderRoute(route: ReactNode) {
  return render(<SafeAreaProvider initialMetrics={METRICS}>{route}</SafeAreaProvider>);
}

async function addByTyping(name: string, pick: string) {
  await fireEvent.changeText(screen.getByLabelText('Medication name'), name);
  await act(async () => {
    jest.advanceTimersByTime(300);
  });
  await fireEvent.press(screen.getByRole('button', { name: pick }));
}

async function navigateTo(routes: string[]) {
  const listener = mockNavigation.listener;
  if (listener === null) throw new Error('quick check is not listening to the stack');
  await act(async () => listener({ data: { state: { routes: routes.map((name) => ({ name })) } } }));
}

/** Adds to the quick list from outside the screen, letting the screen re-render. */
async function add(label: string) {
  await act(async () => {
    quickCheckList().add(choice(label));
  });
}

const quickNames = () => quickCheckList().list().map((m) => m.displayName);

describe('quick check', () => {
  // The app's AppState, as the quick list watches it while it holds anything.
  const appState: { onChange: ((state: AppStateStatus) => void) | null } = { onChange: null };
  beforeEach(() => {
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      appState.onChange = listener;
      return { remove: () => (appState.onChange = null) };
    });
    mockPush.mockClear();
    quickCheckList().clear();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('says it is not saved, adds and removes, and a check uses only the quick list (quick warfarin flags)', async () => {
    await saveMedications(['levothyroxine']);
    jest.useFakeTimers(); // the name search's debounce
    await renderRoute(<QuickRoute />);
    expect(screen.getByText('Not saved. Cleared when you leave.')).toBeTruthy();

    await addByTyping('warf', 'warfarin');
    await addByTyping('Lanox', 'Lanoxin (digoxin)');
    expect(screen.getByText('warfarin')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Lanoxin (digoxin)' }));
    expect(quickNames()).toEqual(['warfarin']);
    await addByTyping('warf', 'warfarin');
    expect(screen.getByText('warfarin is already in this list.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Type ingredients' }));
    jest.useRealTimers();
    expect(mockPush).toHaveBeenCalledWith('/check/type');
    expect(getCheckFlow().medications.kind).toBe('quick');
    expect(medicationStore().list().map((m) => m.displayName)).toEqual(['levothyroxine']);

    await act(async () => {
      expect(await readLabel(VITAMIN_K_LABEL, 'typed')).toEqual({ ok: true });
    });
    // The result opens above quick check, which stays mounted beneath it as in the stack.
    await screen.rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <QuickRoute />
        <ResultRoute />
      </SafeAreaProvider>,
    );
    expect(screen.getByText('Ask your pharmacist about taking vitamin K with warfarin')).toBeTruthy();
    expect(screen.queryByText(/levothyroxine/i)).toBeNull();
    expect(screen.getByText(QUICK_SENTENCE)).toBeTruthy();

    // Leaving quick check (its screen unmounts) clears the list; the result then has nothing to check.
    await screen.rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ResultRoute />
      </SafeAreaProvider>,
    );
    expect(quickNames()).toEqual([]);
    expect(screen.getByText(/No medications were entered for this quick check/)).toBeTruthy();
    expect(screen.queryByText(/with warfarin/)).toBeNull();
  });

  it('the inverse: a saved warfarin is not checked when the quick list has levothyroxine only', async () => {
    await saveMedications(['warfarin']);
    quickCheckList().add(choice('levothyroxine'));
    startCheck({ kind: 'quick', read: () => quickCheckList().list() });
    await act(async () => {
      await readLabel(VITAMIN_K_LABEL, 'typed');
    });
    await renderRoute(<ResultRoute />);
    expect(screen.getByText('Ask your pharmacist about taking calcium with levothyroxine')).toBeTruthy();
    expect(screen.queryByText(/warfarin/)).toBeNull();
    expect(screen.getByText(QUICK_SENTENCE)).toBeTruthy();
  });

  it('a saved-list check does not say it used the quick list', async () => {
    await saveMedications(['warfarin']);
    startCheck();
    await act(async () => {
      await readLabel(VITAMIN_K_LABEL, 'typed');
    });
    await renderRoute(<ResultRoute />);
    expect(screen.getByText('Ask your pharmacist about taking vitamin K with warfarin')).toBeTruthy();
    expect(screen.queryByText(QUICK_SENTENCE)).toBeNull();
  });

  it('keeps the list through the check steps, clears it on leaving to home or another screen, and on unmount', async () => {
    await renderRoute(<QuickRoute />);
    await add('warfarin');
    await navigateTo(['index', 'quick', 'check/type', 'check/review', 'result']);
    await navigateTo(['index', 'quick']);
    expect(quickNames()).toEqual(['warfarin']);
    await navigateTo(['index', 'quick', 'check/type', 'check/review', 'index']);
    expect(quickNames()).toEqual([]);
    expect(screen.getByText(/None added yet/)).toBeTruthy();

    await add('warfarin');
    await navigateTo(['index', 'quick', 'meds']);
    expect(quickNames()).toEqual([]);

    await add('warfarin');
    await screen.unmount();
    expect(quickNames()).toEqual([]);
  });

  it('going to the background while the result is open clears the list and the result stops showing it', async () => {
    await saveMedications([]);
    await add('warfarin');
    startCheck({ kind: 'quick', read: () => quickCheckList().list() });
    await act(async () => {
      await readLabel(VITAMIN_K_LABEL, 'typed');
    });
    await renderRoute(<ResultRoute />);
    expect(screen.getByText('Ask your pharmacist about taking vitamin K with warfarin')).toBeTruthy();

    await act(async () => {
      if (appState.onChange === null) throw new Error('quick check is not watching AppState');
      appState.onChange('background');
    });
    expect(quickNames()).toEqual([]);
    expect(screen.queryByText(/warfarin/)).toBeNull();
    expect(screen.getByText(/No medications were entered for this quick check/)).toBeTruthy();
  });

  it('is cleared when a check against the saved list starts', () => {
    quickCheckList().add(choice('warfarin'));
    startCheck({ kind: 'quick', read: () => quickCheckList().list() });
    expect(quickNames()).toEqual(['warfarin']);
    startCheck();
    expect(quickNames()).toEqual([]);
  });
});
