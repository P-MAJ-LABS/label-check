import mustHaves from '../../data/lexicon-must-haves.json';
import type { LexiconEntry } from '../types';
import { createLexiconSearch } from './lexicon';
import { DEFAULT_SUGGESTION_LIMIT, lexiconLabel, searchLexicon } from './index';

const generic = (rxcui: string, name: string): LexiconEntry => ({ rxcui, name, kind: 'generic', ingredients: [name] });
const brand = (rxcui: string, name: string, ...ingredients: string[]): LexiconEntry => ({
  rxcui,
  name,
  kind: 'brand',
  ingredients,
});

describe('searchLexicon (bundled RxNorm lexicon)', () => {
  it('suggests warfarin first for "warf"', () => {
    const [first] = searchLexicon('warf');
    expect(first).toMatchObject({ name: 'warfarin', kind: 'generic', ingredients: ['warfarin'], label: 'warfarin' });
  });

  it('suggests a digoxin brand for "Lanox", labelled with its generic', () => {
    const hit = searchLexicon('Lanox').find((s) => s.kind === 'brand');
    expect(hit?.ingredients).toContain('digoxin');
    expect(hit?.label).toBe(`${hit?.name} (digoxin)`);
  });

  it('suggests a warfarin brand whose ingredients are warfarin', () => {
    const brands = searchLexicon('jantoven').filter((s) => s.kind === 'brand');
    expect(brands[0]?.ingredients).toEqual(['warfarin']);
  });

  // A customer types the full name; it must be offered with the right ingredients.
  it.each(mustHaves.entries.map((m) => [m.name, m] as const))('resolves must-have "%s"', (_name, m) => {
    const hit = searchLexicon(m.name, 50).find((s) => s.kind === m.kind && s.name.toLowerCase() === m.name.toLowerCase());
    expect(hit?.ingredients).toEqual([...m.ingredients].sort());
  });

  it('offers pack-only pill brands, e.g. "Tri-Lo-Sprintec" and "Lo Loestrin"', () => {
    expect(searchLexicon('tri lo sprintec')[0]?.label).toBe('Tri-Lo-Sprintec (ethinyl estradiol, norgestimate)');
    expect(searchLexicon('lo loestrin')[0]?.name).toBe('Lo Loestrin Fe');
  });

  it('suggests nothing for "zzqx", an empty query or punctuation alone', () => {
    expect(searchLexicon('zzqx')).toEqual([]);
    expect(searchLexicon('')).toEqual([]);
    expect(searchLexicon('  -./ ')).toEqual([]);
  });

  it('ignores case and punctuation', () => {
    expect(searchLexicon('WARF')[0]?.name).toBe('warfarin');
    expect(searchLexicon(' w.a-r f ')[0]?.name).toBe('warfarin');
  });

  it('returns at most the default limit, or the limit asked for', () => {
    expect(searchLexicon('a')).toHaveLength(DEFAULT_SUGGESTION_LIMIT);
    expect(searchLexicon('a', 3)).toHaveLength(3);
    expect(searchLexicon('a', 0)).toEqual([]);
  });

  it('answers 2-5 letter prefixes fast (100 queries well under 200 ms)', () => {
    searchLexicon('x'); // build the index outside the timing
    const prefixes = ['wa', 'dig', 'lisi', 'metfo', 'at', 'amlo', 'simva', 'om', 'lev', 'pred'];
    const start = Date.now();
    for (let i = 0; i < 10; i++) for (const p of prefixes) searchLexicon(p);
    expect(Date.now() - start).toBeLessThan(200);
  });
});

describe('ranking', () => {
  const search = createLexiconSearch([
    brand('1', 'Warfex', 'warfarin'),
    generic('2', 'warfarin sodium'),
    generic('3', 'warfarin'),
    generic('4', 'acetaminophen / hydrocodone'),
    brand('5', 'Hydro', 'hydrocortisone'),
    generic('6', 'hydro'),
    brand('7', 'St. John Tonic', 'hypericum'),
    generic('8', 'hydrocodone'),
  ]);
  const names = (q: string, limit?: number) => search(q, limit).map((s) => `${s.kind}:${s.name}`);

  it('puts shorter names first within a tier', () => {
    expect(names('warf')).toEqual(['brand:Warfex', 'generic:warfarin', 'generic:warfarin sodium']);
  });

  it('puts an exact match first, then prefixes, then later-word prefixes', () => {
    expect(names('hydrocodone')).toEqual(['generic:hydrocodone', 'generic:acetaminophen / hydrocodone']);
    expect(names('warfarin')).toEqual(['generic:warfarin', 'generic:warfarin sodium']);
    expect(names('sodium')).toEqual(['generic:warfarin sodium']);
  });

  it('puts generics before brands on a tie', () => {
    expect(names('hydro')).toEqual([
      'generic:hydro',
      'brand:Hydro',
      'generic:hydrocodone',
      'generic:acetaminophen / hydrocodone',
    ]);
  });

  it('matches across words and punctuation, from the start of a word only', () => {
    expect(names('stjohn')).toEqual(['brand:St. John Tonic']);
    expect(names('john ton')).toEqual(['brand:St. John Tonic']);
    expect(names('ohn')).toEqual([]);
    expect(names('st johns')).toEqual([]);
  });

  it('applies the limit after ranking', () => {
    expect(names('hydro', 2)).toEqual(['generic:hydro', 'brand:Hydro']);
  });
});

describe('lexiconLabel', () => {
  it('shows a generic by its name', () => {
    expect(lexiconLabel(generic('3', 'warfarin'))).toBe('warfarin');
  });

  it('shows a brand with its ingredients', () => {
    expect(lexiconLabel(brand('9', 'Vicodin', 'acetaminophen', 'hydrocodone'))).toBe(
      'Vicodin (acetaminophen, hydrocodone)',
    );
  });
});
