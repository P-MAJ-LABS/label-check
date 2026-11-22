/**
 * The check flow end to end below the router: label text → reading (over the real AI twin) →
 * review edits → the result screen, against the real saved-medication store. Lives here, not
 * beside the routes, because every file under src/app is a route.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ReviewRoute from '../src/app/check/review';
import ResultRoute from '../src/app/result';
import {
  getCheckFlow,
  NO_FLAGS,
  NOT_COMPLETE,
  readLabel,
  setReading,
  startCheck,
} from '../src/check';
import { medicationStore, searchLexicon } from '../src/meds';
import { getRuleTable } from '../src/rules';
import type { MedicationChoice, StoredMedication } from '../src/types';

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

const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ push: mockPush, replace: mockPush }),
    Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
      <Text {...rest} testID={`link:${href}`}>
        {children}
      </Text>
    ),
  };
});

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function choice(label: string): MedicationChoice {
  const hit = searchLexicon(label.split(' (')[0] ?? label).find((s) => s.label === label);
  if (hit === undefined) throw new Error(`${label} is not in the lexicon`);
  return { displayName: hit.label, rxcui: hit.rxcui, ingredients: hit.ingredients };
}

const UNRECOGNISED: MedicationChoice = { displayName: 'zzqx', rxcui: null, ingredients: [] };

async function saveMedications(choices: MedicationChoice[]) {
  await medicationStore().removeAll();
  for (const c of choices) await medicationStore().add(c);
}

async function renderRoute(route: ReactNode) {
  await render(<SafeAreaProvider initialMetrics={METRICS}>{route}</SafeAreaProvider>);
}

type Node = { children?: (Node | string)[] | null; props?: { accessibilityLabel?: unknown } } | string;

/** Every word a person could read or hear: text content and accessibility labels. */
function allText(node: Node | Node[] | null = screen.toJSON() as Node | Node[] | null): string {
  if (node === null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(allText).join(' ');
  const label = typeof node.props?.accessibilityLabel === 'string' ? node.props.accessibilityLabel : '';
  return `${label} ${(node.children ?? []).map(allText).join(' ')}`;
}

/**
 * Constitution 3 over the rendered words: no "safe" except inside the one allowed sentence, no
 * "OK", no "no risk", no check marks. Sources' sentences are excluded: they are shown unchanged (constitution 3).
 */
function expectNoReassurance(quotes: readonly string[]) {
  let text = allText();
  for (const q of quotes) text = text.split(q).join(' ');
  text = text.split('It does not mean this product is safe for you.').join(' ');
  expect(text).not.toMatch(/safe/i);
  expect(text).not.toMatch(/\bOK\b/);
  expect(text).not.toMatch(/no risk/i);
  expect(text).not.toMatch(/[✓✔☑✅]/);
}

const VITAMIN_K_LABEL =
  'Supplement Facts: Vitamin K (as phytonadione) 120 mcg, Calcium 200 mg, Magnesium 50 mg. Other ingredients: cellulose, magnesium stearate.';

describe('check flow', () => {
  beforeEach(() => startCheck());

  it('reads typed label text into the check, with where it ran', async () => {
    const outcome = await readLabel(VITAMIN_K_LABEL, 'typed');
    expect(outcome).toEqual({ ok: true });
    const { reading } = getCheckFlow();
    expect(reading?.ingredients).toEqual(['vitamin k', 'calcium', 'magnesium', 'cellulose', 'magnesium stearate']);
    expect(reading?.ranOn).toBe('on-device');
    expect(await readLabel('   ', 'typed')).toEqual({ ok: false, message: 'Type or paste the ingredients from the label first.' });
  });

  it('shows the vitamin K flag, what was checked, and the unchecked medication', async () => {
    await saveMedications([choice('warfarin'), choice('Lanoxin (digoxin)'), UNRECOGNISED]);
    await readLabel(VITAMIN_K_LABEL, 'typed');
    await renderRoute(<ResultRoute />);

    expect(screen.getByText('Ask your pharmacist about taking vitamin K with warfarin')).toBeTruthy();
    expect(screen.queryByText(NO_FLAGS)).toBeNull();
    expect(screen.getByText('vitamin k, calcium, magnesium')).toBeTruthy();
    expect(screen.getByText(/^cellulose, magnesium stearate\./)).toBeTruthy();
    expect(screen.getByText(/so it was not checked: zzqx\./)).toBeTruthy();
    expect(screen.getByText('Read on this phone')).toBeTruthy();
    expect(screen.getByText('Not medical advice. The list is not complete. Ask your pharmacist.')).toBeTruthy();
    expectNoReassurance(getRuleTable().rules.map((r) => r.sourceQuote));
  });

  it('with no flags says exactly done-list 7, never reassures, and names what was not checked', async () => {
    await saveMedications([choice('warfarin'), UNRECOGNISED]);
    setReading({ input: 'typed', ingredients: ['gelatin', 'glycerin', 'purified water'], ranOn: 'text-search', foundByTextSearch: [], fallbackReason: null, productName: null });
    await renderRoute(<ResultRoute />);

    expect(screen.getByText(NO_FLAGS)).toBeTruthy();
    expect(screen.getByText(NOT_COMPLETE)).toBeTruthy();
    expect(NOT_COMPLETE).toBe('This list is not complete. It does not mean this product is safe for you. Ask your pharmacist.');
    expect(screen.getByText(/zzqx/)).toBeTruthy();
    expect(screen.getByText("None of these ingredients are in Label Check's list.")).toBeTruthy();
    expect(screen.getByText('Matched by text search (no AI)')).toBeTruthy();
    expectNoReassurance([]);
  });

  it('never says "no interactions" when no medication could be checked', async () => {
    await saveMedications([UNRECOGNISED]);
    setReading({ input: 'typed', ingredients: ['vitamin k'], ranOn: 'cloud', foundByTextSearch: [], fallbackReason: null, productName: null });
    await renderRoute(<ResultRoute />);
    expect(screen.queryByText(NO_FLAGS)).toBeNull();
    expect(screen.getByText(/None of your medications could be checked/)).toBeTruthy();
    expectNoReassurance([]);
  });

  it('with an empty saved list says so and links to My medications', async () => {
    await saveMedications([]);
    setReading({ input: 'typed', ingredients: ['vitamin k'], ranOn: 'on-device', foundByTextSearch: [], fallbackReason: null, productName: null });
    await renderRoute(<ResultRoute />);
    expect(screen.queryByText(NO_FLAGS)).toBeNull();
    expect(screen.getByText(/You haven't saved any medications/)).toBeTruthy();
    expect(screen.getByTestId('link:/meds')).toBeTruthy();
    expectNoReassurance([]);
  });

  it('checks a quick-check list instead of the saved one when the check was started with it', async () => {
    await saveMedications([choice('warfarin')]);
    const quick: StoredMedication[] = [{ id: 'q1', displayName: 'Lanoxin (digoxin)', rxcui: '1', ingredients: ['digoxin'], addedAt: '' }];
    startCheck({ kind: 'quick', read: () => quick });
    setReading({ input: 'typed', ingredients: ["st. john's wort", 'vitamin k'], ranOn: 'on-device', foundByTextSearch: [], fallbackReason: null, productName: null });
    await renderRoute(<ResultRoute />);
    expect(screen.getByText("Ask your pharmacist about taking St. John's wort with Lanoxin (digoxin)")).toBeTruthy();
    expect(screen.queryByText(/with warfarin/)).toBeNull();
  });

  it('review shows the badge and fallback reason, edits re-normalise, and Check goes to the result', async () => {
    setReading({
      input: 'typed',
      ingredients: ['phytonadone', 'calcium'],
      ranOn: 'text-search',
      foundByTextSearch: [],
      fallbackReason: 'The on-device model isn\'t available on this phone, so the ingredients were found by text search (no AI).',
      productName: null,
    });
    await renderRoute(<ReviewRoute />);
    expect(screen.getByText('Matched by text search (no AI)')).toBeTruthy();
    expect(screen.getByText(/so the ingredients were found by text search/)).toBeTruthy();

    const field = screen.getByLabelText('Ingredient 1');
    await fireEvent.changeText(field, 'phytonadione');
    await act(async () => {
      await fireEvent(screen.getByLabelText('Ingredient 1'), 'blur');
    });
    expect(getCheckFlow().reading?.ingredients).toEqual(['vitamin k', 'calcium']);

    await fireEvent.press(screen.getByRole('button', { name: 'Check' }));
    expect(mockPush).toHaveBeenCalledWith('/result');
  });

  it('starting a new check forgets the last one', async () => {
    await readLabel(VITAMIN_K_LABEL, 'typed');
    startCheck();
    expect(getCheckFlow()).toEqual({ medications: { kind: 'saved' }, reading: null });
  });
});
