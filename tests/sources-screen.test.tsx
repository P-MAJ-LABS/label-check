/**
 * The Sources screen (src/app/sources.tsx) over the real bundled rule table: grouping, the
 * verbatim quote in quotation marks, the link, the date, the version, the review notice
 * (Remote Config rules_reviewed) and the credits.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, SectionList } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import SourcesRoute from '../src/app/sources';
import { getRuleTable } from '../src/rules';
import type { InteractionRule } from '../src/types';

let mockReviewed = false;
jest.mock('../src/firebase', () => {
  const actual = jest.requireActual<typeof import('../src/firebase')>('../src/firebase');
  return { ...actual, getConfig: () => ({ ...actual.getConfig(), rules_reviewed: mockReviewed }) };
});
jest.mock('../src/firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('no Firebase in tests')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const NOTICE = 'This list has not yet been reviewed by a pharmacist.';

const show = () =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <SourcesRoute />
    </SafeAreaProvider>,
  );

function firstOf<T>(items: T[]): T {
  const [item] = items;
  if (item === undefined) throw new Error('expected at least one');
  return item;
}

describe('Sources screen', () => {
  const table = getRuleTable();
  const first = firstOf(table.rules.filter((r) => r.id === 'biotin-anticonvulsants'));

  it('has rules to show (the bundled table is not empty)', () => {
    expect(table.rules.length).toBeGreaterThan(0);
    expect(first.supplement).toBe('biotin');
  });

  afterEach(() => {
    mockReviewed = false;
    jest.restoreAllMocks();
  });

  it('shows the version, the review notice, and a rule with its medicines, quote, source, link and date', async () => {
    await show();
    expect(screen.getByText(new RegExp(`Rule table version ${table.version.replace(/\./g, '\\.')}, ${table.rules.length} rules`))).toBeTruthy();
    expect(screen.getByText(NOTICE)).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Biotin' })).toBeTruthy();
    expect(screen.getByText(`Medicines: ${first.drugClassLabel}`)).toBeTruthy();
    expect(screen.getByText(`Ingredients covered: ${first.drugIngredients.join(', ')}`)).toBeTruthy();
    expect(screen.getByText(`\u201C${first.sourceQuote}\u201D`)).toBeTruthy();
    // Sections are alphabetical, so Biotin is first and rendered; Vitamin K is further down.
    expect(screen.queryByRole('header', { name: 'Vitamin K' })).toBeNull();
    expect(screen.getAllByText(`NIH Office of Dietary Supplements, \u201C${first.sourceTitle}\u201D`).length).toBeGreaterThan(0);
    expect(screen.getAllByText(`Retrieved ${first.retrieved}`).length).toBeGreaterThan(0);

    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await fireEvent.press(firstOf(screen.getAllByRole('link', { name: `Open ${first.sourceTitle}` })));
    expect(open).toHaveBeenCalledWith(first.sourceUrl);
  });

  it('hands every rule in the table to the list exactly once, and the header counts what the list holds', async () => {
    // The sections the screen hands its SectionList, read from the list's own props as it renders.
    const renders = jest.spyOn(SectionList.prototype, 'render');
    await show();
    const list: unknown = renders.mock.contexts.at(-1);
    if (!(list instanceof SectionList)) throw new Error('the Sources screen rendered no SectionList');
    const sections = list.props.sections as readonly { title: string; data: readonly InteractionRule[] }[];
    const listed = sections.flatMap((s) => s.data.map((rule) => rule.id));
    expect([...listed].sort()).toEqual(table.rules.map((r) => r.id).sort());
    expect(new Set(listed).size).toBe(listed.length);
    // Each rule sits under its own supplement's heading.
    for (const s of sections) for (const rule of s.data) expect(s.title.toLowerCase()).toBe(rule.supplement);
    const header = screen.getByText(/^Rule table version .*, \d+ rules\.$/);
    expect(String(header.props.children)).toContain(`, ${listed.length} rules.`);
  });

  it('shows a quote cut from distant sentences with the gap marker between its pieces', async () => {
    await show();
    expect(first.sourceQuote).toContain(' … ');
    expect(screen.getByText(`“${first.sourceQuote}”`)).toBeTruthy();
  });

  it('hides the notice once rules_reviewed is true', async () => {
    mockReviewed = true;
    await show();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('says so in plain words when a link cannot be opened', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no browser'));
    await show();
    await fireEvent.press(firstOf(screen.getAllByRole('link')));
    expect(await screen.findByText(/That link couldn't be opened/)).toBeTruthy();
  });

  it('renders only part of the ~80 rules at first (a virtualised list), and the credits at the end', async () => {
    await show();
    expect(table.rules.length).toBeGreaterThan(50);
    expect(screen.getAllByText(/^Retrieved /).length).toBeLessThan(table.rules.length);

    const list = screen.getByTestId('sources-list');
    // Scroll to the end so the footer renders.
    await fireEvent.scroll(list, {
      nativeEvent: { contentOffset: { y: 100000 }, contentSize: { height: 100000, width: 390 }, layoutMeasurement: { height: 844, width: 390 } },
    });
    const credits = await screen.findByRole('header', { name: 'Credits' });
    expect(credits).toBeTruthy();
    for (const name of [
      'NIH Office of Dietary Supplements (ODS)',
      'National Center for Complementary and Integrative Health (NCCIH)',
      'NIH Dietary Supplement Label Database (DSLD)',
      'RxNorm Current Prescribable Content (National Library of Medicine)',
    ]) {
      expect(screen.getByText(name)).toBeTruthy();
    }
    expect(screen.getByText(/reproduced unchanged.*does not imply endorsement/)).toBeTruthy();
    expect(screen.getByText(/no licence required/)).toBeTruthy();
    expect(screen.getByText(/unrestricted public use.*freely downloaded and reproduced/)).toBeTruthy();
    expect(screen.getByText(/U\.S\. government works in the public domain/)).toBeTruthy();
  });
});
