/**
 * Quick check under Expo Router's real navigator (not hand-built states): the real stack's `state`
 * events and unmounts decide when the customer's list is cleared, and the result's ways back return
 * to the quick-check screen already in the stack.
 */
import { router, Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import TypeRoute from '../src/app/check/type';
import ReviewRoute from '../src/app/check/review';
import QuickRoute from '../src/app/quick';
import ResultRoute from '../src/app/result';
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

const VITAMIN_K_LABEL = 'Supplement Facts: Vitamin K (as phytonadione) 120 mcg, Calcium 200 mg.';
const WARFARIN_FLAG = 'Ask your pharmacist about taking vitamin K with warfarin';

function choice(label: string): MedicationChoice {
  const hit = searchLexicon(label).find((s) => s.label === label);
  if (hit === undefined) throw new Error(`${label} is not in the lexicon`);
  return { displayName: hit.label, rxcui: hit.rxcui, ingredients: hit.ingredients };
}

const quickNames = () => quickCheckList().list().map((m) => m.displayName);

async function renderApp() {
  const app = renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => <Text>Home screen</Text>,
      quick: QuickRoute,
      'check/type': TypeRoute,
      'check/review': ReviewRoute,
      result: ResultRoute,
    },
    { initialUrl: '/' },
  );
  // With @testing-library/react-native 14 render is async: renderRouter returns the render's promise
  // with the path helpers attached (returning it from here would unwrap it).
  await app;
  return { getPathname: () => app.getPathname() };
}

/** Runs a navigation and lets the stack settle. */
async function go(navigate: () => void) {
  await act(async () => navigate());
}

/** From quick check, checks the vitamin K label by typing, through review, to the result. */
async function typeAndCheck(app: { getPathname(): string }) {
  await fireEvent.press(screen.getByRole('button', { name: 'Type ingredients' }));
  expect(app.getPathname()).toBe('/check/type');
  await fireEvent.changeText(screen.getByLabelText('Label ingredients'), VITAMIN_K_LABEL);
  await fireEvent.press(screen.getByRole('button', { name: 'Read ingredients' }));
  await screen.findByRole('button', { name: 'Check' });
  expect(app.getPathname()).toBe('/check/review');
  await fireEvent.press(screen.getByRole('button', { name: 'Check' }));
  expect(app.getPathname()).toBe('/result');
}

describe('quick check in the real navigator', () => {
  beforeEach(async () => {
    quickCheckList().clear();
    await medicationStore().removeAll();
    await medicationStore().add(choice('levothyroxine'));
  });

  it('keeps the list through type → review → result, returns to it for another label, and clears it on going home', async () => {
    const app = await renderApp();
    await go(() => router.push('/quick'));
    await act(async () => {
      quickCheckList().add(choice('warfarin'));
    });

    await typeAndCheck(app);
    expect(screen.getByText(WARFARIN_FLAG)).toBeTruthy();
    expect(screen.queryByText(/levothyroxine/)).toBeNull();
    expect(quickNames()).toEqual(['warfarin']);

    await fireEvent.press(screen.getByRole('button', { name: 'Check another label' }));
    expect(app.getPathname()).toBe('/quick');
    expect(quickNames()).toEqual(['warfarin']);

    // The same quick-check screen, not a second one: back from it is home, and leaving clears the list.
    await go(() => router.back());
    expect(app.getPathname()).toBe('/');
    expect(quickNames()).toEqual([]);
  });

  it('opening home on top of the result (the quick screen still mounted beneath) clears the list', async () => {
    const app = await renderApp();
    await go(() => router.push('/quick'));
    await act(async () => {
      quickCheckList().add(choice('warfarin'));
    });
    await typeAndCheck(app);
    expect(quickNames()).toEqual(['warfarin']);

    await go(() => router.replace('/'));
    expect(app.getPathname()).toBe('/');
    expect(quickNames()).toEqual([]);
  });

  it('"Back to quick check" returns to the quick-check screen in the stack, not a new one', async () => {
    const app = await renderApp();
    await go(() => router.push('/quick'));
    await typeAndCheck(app);
    expect(screen.getByText(/No medications were entered for this quick check/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('link', { name: 'Back to quick check' }));
    expect(app.getPathname()).toBe('/quick');
    await act(async () => {
      quickCheckList().add(choice('warfarin'));
    });
    await go(() => router.back());
    expect(app.getPathname()).toBe('/');
    expect(quickNames()).toEqual([]);
  });
});
