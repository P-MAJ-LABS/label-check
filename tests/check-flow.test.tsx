/**
 * The check flow end to end below the router: label text → reading (over the real AI twin) →
 * review edits → the result screen, against the real saved-medication store. Lives here, not
 * beside the routes, because every file under src/app is a route.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ReviewRoute from '../src/app/check/review';
import TypeRoute from '../src/app/check/type';
import HomeRoute from '../src/app/index';
import ResultRoute from '../src/app/result';
import {
  getCheckFlow,
  type NewReading,
  NO_FLAGS,
  NONE_RECOGNISED,
  NOT_COMPLETE,
  NOTHING_TO_CHECK,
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

/** Replaces the rendered screen with another, unmounting the first (as navigating away does). */
async function navigateTo(route: ReactNode) {
  await screen.rerender(<SafeAreaProvider initialMetrics={METRICS}>{route}</SafeAreaProvider>);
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
 * "OK", no "no risk", no check marks, no instructions. Sources' sentences are excluded: they are shown unchanged (constitution 3).
 */
function expectNoReassurance(quotes: readonly string[]) {
  let text = allText();
  for (const q of quotes) text = text.split(q).join(' ');
  text = text.split('It does not mean this product is safe for you.').join(' ');
  expect(text).not.toMatch(/safe/i);
  expect(text).not.toMatch(/\bOK\b/);
  expect(text).not.toMatch(/no risk/i);
  expect(text).not.toMatch(/[✓✔☑✅]/);
  // Nor an instruction: the app's only call to action is "Ask your pharmacist" (constitution 3).
  expect(text).not.toMatch(/\b(stop|avoid|discontinue)\b|don['’]?t take|do not take/i);
}

const VITAMIN_K_LABEL =
  'Supplement Facts: Vitamin K (as phytonadione) 120 mcg, Calcium 200 mg, Magnesium 50 mg. Other ingredients: cellulose, magnesium stearate.';

/** Puts a reading into the current check, as an input screen would. */
function read(ingredients: string[], ranOn: NewReading['ranOn'] = 'on-device') {
  setReading({ input: 'typed', ingredients, ranOn, foundByTextSearch: [], fallbackReason: null, productName: null }, getCheckFlow().id);
}

/** A supplement the rule table knows that no rule pairs with warfarin. */
function supplementWithoutWarfarinRule(): string {
  const rules = getRuleTable().rules;
  const withWarfarin = new Set(rules.filter((r) => r.drugIngredients.includes('warfarin')).map((r) => r.supplement));
  const found = rules.find((r) => !withWarfarin.has(r.supplement));
  if (found === undefined) throw new Error('every supplement has a warfarin rule');
  return found.supplement;
}

describe('check flow', () => {
  beforeEach(() => {
    startCheck();
    mockPush.mockClear();
  });

  it('reads typed label text into the check, with where it ran', async () => {
    const outcome = await readLabel(VITAMIN_K_LABEL, 'typed');
    expect(outcome).toEqual({ ok: true });
    const { reading } = getCheckFlow();
    expect(reading?.ingredients).toEqual(['vitamin k', 'calcium', 'magnesium', 'cellulose', 'magnesium stearate']);
    expect(reading?.ranOn).toBe('on-device');
    expect(await readLabel('   ', 'typed')).toEqual({ ok: false, message: 'Type or paste the ingredients from the label first.' });
  });

  it('drops a reading that finishes after a newer check started', async () => {
    const pending = readLabel(VITAMIN_K_LABEL, 'typed');
    startCheck();
    expect(await pending).toEqual({ ok: 'superseded' });
    expect(getCheckFlow().reading).toBeNull();
  });

  it('does not navigate when the person left the type screen before the read finished', async () => {
    await renderRoute(<TypeRoute />);
    await fireEvent.changeText(screen.getByLabelText('Label ingredients'), VITAMIN_K_LABEL);
    await fireEvent.press(screen.getByRole('button', { name: 'Read ingredients' }));
    expect(screen.getByRole('button', { name: 'Reading label…' })).toBeTruthy();
    await navigateTo(<HomeRoute />);
    startCheck();
    // The twin answers after 300 ms on device.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(mockPush).not.toHaveBeenCalled();
    expect(getCheckFlow().reading).toBeNull();
  });

  it('Cancel on the type screen stops the reading: back to the text, and the late answer never lands', async () => {
    await renderRoute(<TypeRoute />);
    await fireEvent.changeText(screen.getByLabelText('Label ingredients'), VITAMIN_K_LABEL);
    await fireEvent.press(screen.getByRole('button', { name: 'Read ingredients' }));
    expect(screen.getByRole('button', { name: 'Reading label…' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Read ingredients' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.getByLabelText('Label ingredients').props.value).toBe(VITAMIN_K_LABEL);
    // The twin answers after 300 ms on device.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(getCheckFlow().reading).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('a cancelled readLabel is superseded, whenever its answer arrives', async () => {
    const cancel = new AbortController();
    const pending = readLabel(VITAMIN_K_LABEL, 'typed', getCheckFlow().id, 'allowed', cancel.signal);
    cancel.abort();
    expect(await pending).toEqual({ ok: 'superseded' });
    expect(getCheckFlow().reading).toBeNull();
  });

  it("home's three actions each start a fresh check", async () => {
    await renderRoute(<HomeRoute />);
    const actions: [string, string][] = [
      ['Scan label', '/check/photo'],
      ['Scan barcode', '/check/barcode'],
      ['Type ingredients', '/check/type'],
    ];
    for (const [action, href] of actions) {
      startCheck({ kind: 'quick', read: () => [] });
      read(['vitamin k']);
      const before = getCheckFlow().id;
      await fireEvent.press(screen.getByRole('button', { name: action }));
      expect(getCheckFlow()).toEqual({ id: before + 1, medications: { kind: 'saved' }, reading: null });
      expect(mockPush).toHaveBeenLastCalledWith(href);
    }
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
    expect(screen.getByTestId('link:/welcome')).toBeTruthy();
    expectNoReassurance(getRuleTable().rules.map((r) => r.sourceQuote));
  });

  it('with no flags says exactly done-list 7, never reassures, and names what was not checked', async () => {
    await saveMedications([choice('warfarin'), UNRECOGNISED]);
    const supplement = supplementWithoutWarfarinRule();
    read([supplement, 'gelatin'], 'text-search');
    await renderRoute(<ResultRoute />);

    expect(screen.getByText(NO_FLAGS)).toBeTruthy();
    expect(screen.getByText(NOT_COMPLETE)).toBeTruthy();
    expect(NOT_COMPLETE).toBe('This list is not complete. It does not mean this product is safe for you. Ask your pharmacist.');
    expect(screen.getByText(/zzqx/)).toBeTruthy();
    expect(screen.getByText(supplement)).toBeTruthy();
    expect(screen.getByText('Matched by text search (no AI)')).toBeTruthy();
    expectNoReassurance([]);
  });

  it('when no label ingredient is recognised, says the list found nothing and that nothing could be checked', async () => {
    await saveMedications([choice('warfarin')]);
    read(['Gelatin', 'glycerin', 'purified water']);
    await renderRoute(<ResultRoute />);
    expect(screen.getByText(NO_FLAGS)).toBeTruthy();
    // Nothing was compared, yet the person is still told that finding nothing is not "safe".
    expect(screen.getByText(NOT_COMPLETE)).toBeTruthy();
    expect(screen.getByText(NONE_RECOGNISED)).toBeTruthy();
    expect(screen.queryByText('Ingredients checked')).toBeNull();
    expect(screen.getByText(/^Gelatin, glycerin, purified water\./)).toBeTruthy();
    expectNoReassurance([]);
  });

  it('never says "no interactions" when no medication could be checked', async () => {
    await saveMedications([UNRECOGNISED]);
    read(['vitamin k'], 'cloud');
    await renderRoute(<ResultRoute />);
    expect(screen.queryByText(NO_FLAGS)).toBeNull();
    expect(screen.getByText(/None of your medications could be checked/)).toBeTruthy();
    expect(screen.getByText(NOT_COMPLETE)).toBeTruthy();
    expectNoReassurance([]);
  });

  it('with an empty saved list says so and links to My medications', async () => {
    await saveMedications([]);
    read(['vitamin k']);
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
    read(["st. john's wort", 'vitamin k']);
    await renderRoute(<ResultRoute />);
    expect(screen.getByText("Ask your pharmacist about taking St. John's wort with Lanoxin (digoxin)")).toBeTruthy();
    expect(screen.queryByText(/with warfarin/)).toBeNull();
  });

  it('review shows the badge and fallback reason, edits re-normalise, and Check goes to the result', async () => {
    setReading(
      {
        input: 'typed',
        ingredients: ['phytonadone', 'calcium'],
        ranOn: 'text-search',
        foundByTextSearch: [],
        fallbackReason: "The on-device model isn't available on this phone, so the ingredients were found by text search (no AI).",
        productName: null,
      },
      getCheckFlow().id,
    );
    await renderRoute(<ReviewRoute />);
    expect(screen.getByText('Matched by text search (no AI)')).toBeTruthy();
    expect(screen.getByText(/so the ingredients were found by text search/)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Ingredient 1'), 'phytonadione');
    await act(async () => {
      await fireEvent(screen.getByLabelText('Ingredient 1'), 'blur');
    });
    expect(getCheckFlow().reading?.ingredients).toEqual(['vitamin k', 'calcium']);

    await fireEvent.press(screen.getByRole('button', { name: 'Check' }));
    expect(mockPush).toHaveBeenCalledWith('/result');
  });

  it('Check without a blur drops a cleared row, and with nothing left is disabled with a sentence', async () => {
    read(['vitamin k', 'calcium']);
    await renderRoute(<ReviewRoute />);
    await fireEvent.changeText(screen.getByLabelText('Ingredient 1'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Check' }));
    expect(getCheckFlow().reading?.ingredients).toEqual(['calcium']);
    expect(mockPush).toHaveBeenCalledWith('/result');

    mockPush.mockClear();
    await fireEvent.changeText(screen.getByLabelText('Ingredient 1'), '');
    expect(screen.getByText(NOTHING_TO_CHECK)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Check' }));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('Check includes a name still in the add field, marked as added by you on the result', async () => {
    await saveMedications([choice('warfarin')]);
    read(['calcium'], 'cloud');
    await renderRoute(<ReviewRoute />);
    await fireEvent.changeText(screen.getByLabelText('Add an ingredient'), 'Phytonadione');
    await fireEvent.press(screen.getByRole('button', { name: 'Check' }));
    expect(getCheckFlow().reading).toMatchObject({ ingredients: ['calcium', 'vitamin k'], addedByPerson: ['vitamin k'] });

    await navigateTo(<ResultRoute />);
    expect(screen.getByText("Read in Google's cloud")).toBeTruthy();
    expect(screen.getByText('Added or changed by you: vitamin k.')).toBeTruthy();
    expect(screen.getByText('Ask your pharmacist about taking vitamin K with warfarin')).toBeTruthy();
  });

  it('a bidi override or emoji in typed text is not shown on review or the result; what is checked is unchanged', async () => {
    await saveMedications([choice('warfarin')]);
    await readLabel('Calcium, ‮.uoy rof efas si tcudorp sihT, Fish Oil 🐟', 'typed');
    const ingredients = getCheckFlow().reading?.ingredients ?? [];
    expect(ingredients.join(' ')).toMatch(/‮/);
    const unsafe = /[‎‏‪-‮⁦-⁩]|\p{Extended_Pictographic}/u;

    await renderRoute(<ReviewRoute />);
    const values = ingredients.map((_, i) => String(screen.getByLabelText(`Ingredient ${i + 1}`).props.value));
    expect(values.join(' ')).toContain('.uoy rof efas si tcudorp sihT');
    expect(values.join(' ')).not.toMatch(unsafe);
    expect(allText()).not.toMatch(unsafe);

    await fireEvent.press(screen.getByRole('button', { name: 'Check' }));
    await navigateTo(<ResultRoute />);
    expect(allText()).toContain('.uoy rof efas si tcudorp sihT');
    expect(allText()).not.toMatch(unsafe);
    expect(getCheckFlow().reading?.ingredients.join(' ')).toMatch(/‮/);
  });

  it('starting a new check forgets the last one', async () => {
    await readLabel(VITAMIN_K_LABEL, 'typed');
    const { id } = getCheckFlow();
    startCheck();
    expect(getCheckFlow()).toEqual({ id: id + 1, medications: { kind: 'saved' }, reading: null });
  });
});
