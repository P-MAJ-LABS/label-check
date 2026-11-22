import lexicon from '../../data/rxnorm-lexicon.json';
import { containsForbiddenTerm, registerForbiddenTerms, termsIn } from '../net';
import { getRuleTable, getVocabulary } from '../rules';
import { parseIngredientAnswer, SYSTEM_INSTRUCTION } from './prompt';

describe('parseIngredientAnswer', () => {
  it('reads the JSON asked for', () => {
    expect(parseIngredientAnswer('{"ingredients": ["Vitamin K", " Calcium "]}')).toEqual(['Vitamin K', 'Calcium']);
  });

  it('tolerates code fences and prose around the JSON', () => {
    const answer = 'Here you go:\n```json\n{"ingredients": ["Zinc", "Copper"]}\n```\nLet me know if you need more.';
    expect(parseIngredientAnswer(answer)).toEqual(['Zinc', 'Copper']);
    expect(parseIngredientAnswer('Sure! {"ingredients": ["Iron"]} Hope that helps.')).toEqual(['Iron']);
  });

  it('accepts a top-level string array and a single wrapper key around one', () => {
    expect(parseIngredientAnswer('["Kava", "Ginkgo"]')).toEqual(['Kava', 'Ginkgo']);
    expect(parseIngredientAnswer('{"items": ["Kava"]}')).toEqual(['Kava']);
    expect(parseIngredientAnswer('```\n{"names": ["Zinc", "Iron"]}\n```')).toEqual(['Zinc', 'Iron']);
  });

  it.each([
    ['not JSON', 'Vitamin K, Calcium'],
    ['broken JSON', '{"ingredients": ["Vitamin K",'],
    ['two keys, neither "ingredients"', '{"items": ["Vitamin K"], "note": ["x"]}'],
    ['a wrapper key around a string', '{"items": "Vitamin K"}'],
    ['non-string names', '{"ingredients": ["Vitamin K", 5]}'],
    ['an array of objects', '[{"name": "Vitamin K"}]'],
  ])('is null for an unusable answer: %s', (_case, answer) => {
    expect(parseIngredientAnswer(answer)).toBeNull();
  });

  it.each([
    ['no names at all', '{"ingredients": []}'],
    ['only blank names', '{"ingredients": ["  "]}'],
    ['an empty list', '[]'],
  ])('is an empty list when the answer is the shape asked for with no names: %s', (_case, answer) => {
    expect(parseIngredientAnswer(answer)).toEqual([]);
  });
});

describe('SYSTEM_INSTRUCTION', () => {
  let off: (() => void) | undefined;
  afterEach(() => off?.());

  it('asks for JSON names only, as written', () => {
    expect(SYSTEM_INSTRUCTION).toContain('{"ingredients": ["name", "name"]}');
    expect(SYSTEM_INSTRUCTION).toContain('without amounts');
    expect(SYSTEM_INSTRUCTION).toContain('Do not comment on safety, doses or interactions.');
  });

  // A person may store any of these as a medication ("folic acid", "phytonadione", "niacin"); the
  // privacy guard refuses a prompt that contains one, so the fixed part must contain none.
  it('contains no supplement name or synonym and no drug name from the rule table, as the guard compares', () => {
    const fixture = ['Folic Acid', 'phytonadione', 'vitamin B-12', 'St. John’s wort', 'fish oil', 'EPA', 'DHA'];
    const supplements = getVocabulary().supplements.flatMap(({ name, synonyms }) => [name, ...synonyms]);
    const drugs = getRuleTable().rules.flatMap((rule) => rule.drugIngredients);
    const terms = [...fixture, ...supplements, ...drugs];
    expect(terms.length).toBeGreaterThan(300);
    for (const term of terms) {
      off?.();
      off = registerForbiddenTerms(() => [term]);
      expect([term, containsForbiddenTerm('', { body: SYSTEM_INSTRUCTION })]).toEqual([term, false]);
    }
  });

  // Any lexicon name can be saved (MedSearch suggests them all), and the guard matches whole words:
  // the fixed instruction must not hold one, or AI would be off for every label ("Ery" in "every").
  it('contains no medication name, brand or ingredient from the bundled lexicon as a whole word', () => {
    const terms = [...new Set(lexicon.entries.flatMap((entry) => [entry.name, ...entry.ingredients]))];
    expect(terms.length).toBeGreaterThan(10_000);
    expect(termsIn(SYSTEM_INSTRUCTION, terms)).toEqual([]);
  });

  it('control: the lexicon scan finds a lexicon name placed in the instruction, and not one inside a word', () => {
    expect(termsIn(`${SYSTEM_INSTRUCTION}
Avoid Ery.`, ['Ery', 'iron'])).toEqual(['Ery']);
    expect(termsIn(SYSTEM_INSTRUCTION, ['Ery'])).toEqual([]);
    expect(SYSTEM_INSTRUCTION).toMatch(/every/);
  });

  it('control: the guard does see a stored term placed in the instruction', () => {
    off = registerForbiddenTerms(() => ['folic acid']);
    expect(containsForbiddenTerm('', { body: `${SYSTEM_INSTRUCTION}\nFolic\nAcid` })).toBe(true);
  });
});
