/**
 * The My medications screen (src/app/meds.tsx) over the app's store. Lives here, not beside the
 * route, because every file under src/app is a route.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import MedsRoute from '../src/app/meds';
import { medicationStore, STORAGE_FULL } from '../src/meds';

// True stands for a phone whose storage is full: inserts fail as SQLite does then.
let mockDiskFull = false;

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
      runAsync: async (sql: string, params: (string | null)[]) => {
        if (mockDiskFull && sql.startsWith('INSERT')) {
          throw new Error("Call to function 'NativeStatement.runAsync' has been rejected.", { cause: new Error('database or disk is full') });
        }
        return sqlite.prepare(sql).run(...params);
      },
      withTransactionSync: (task: () => void) => {
        sqlite.exec('BEGIN');
        task();
        sqlite.exec('COMMIT');
      },
    }),
  };
});

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

async function addByTyping(name: string, pick: string) {
  await fireEvent.changeText(screen.getByLabelText('Medication name'), name);
  await act(async () => {
    jest.advanceTimersByTime(300); // the search settles well within flow 2's 300 ms
  });
  await fireEvent.press(screen.getByRole('button', { name: pick }));
}

describe('My medications screen', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('adds, tags the unrecognised, removes one, and Remove all asks first', async () => {
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <MedsRoute />
      </SafeAreaProvider>,
    );
    expect(screen.getByText(/No medications saved yet/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    await addByTyping('warf', 'warfarin');
    await addByTyping('Lanox', 'Lanoxin (digoxin)');
    await addByTyping('zzqx', 'Save as not recognised');
    expect(medicationStore().list().map((m) => m.displayName)).toEqual(['warfarin', 'Lanoxin (digoxin)', 'zzqx']);
    expect(screen.getAllByText(/Not recognised — can't be checked/)).toHaveLength(1);

    await addByTyping('Lanox', 'Lanoxin (digoxin)');
    expect(screen.getByText('Lanoxin (digoxin) is already in your list.')).toBeTruthy();
    expect(medicationStore().list()).toHaveLength(3);

    await fireEvent.press(screen.getByRole('button', { name: 'Remove warfarin' }));
    expect(screen.queryByText('warfarin')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Remove all' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Lanoxin (digoxin)')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Remove all' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Yes, remove all' }));
    expect(screen.getByText(/No medications saved yet/)).toBeTruthy();
    expect(medicationStore().list()).toEqual([]);
  });

  it("storage full while adding: says the phone's storage is full and offers quick check", async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockDiskFull = true;
    try {
      await render(
        <SafeAreaProvider initialMetrics={METRICS}>
          <MedsRoute />
        </SafeAreaProvider>,
      );
      await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
      await addByTyping('warf', 'warfarin');
      await act(async () => undefined);
      expect(screen.getByText(STORAGE_FULL)).toBeTruthy();
      expect(STORAGE_FULL).toMatch(/storage is full/);
      expect(STORAGE_FULL).toMatch(/Free up some space/);
      expect(STORAGE_FULL).toMatch(/quick check/);
      expect(screen.queryByText("That medication couldn't be saved on this phone. Try again.")).toBeNull();
      expect(medicationStore().list()).toEqual([]);
    } finally {
      mockDiskFull = false;
      jest.restoreAllMocks();
    }
  });
});
