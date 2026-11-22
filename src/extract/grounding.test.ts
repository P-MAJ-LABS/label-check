import { getVocabulary } from '../rules';
import { isGrounded, labelKey, vocabularyHits } from './grounding';

describe('isGrounded', () => {
  const label = labelKey('Supplement Facts: Vitamin K (as Phyto-\nnadione) 120 mcg, ST. JOHN’S WORT 300 mg');

  it.each([
    ['Vitamin K'],
    ['vitamin k (as phytonadione)'],
    ['Vitamin K (phytonadione)'],
    ['phytonadione'],
    ["St. John's Wort"],
  ])('accepts a name printed on the label: %s', (name) => {
    expect(isGrounded(name, label)).toBe(true);
  });

  it.each([['Vitamin K2'], ['Calcium'], ['Vitamin K (as menaquinone)'], ['John'.slice(0, 2)], ['']])(
    'rejects a name the label does not print: "%s"',
    (name) => {
      expect(isGrounded(name, label)).toBe(false);
    },
  );

  it('does not read an amount as part of a name ("Vitamin K 120 mcg" is not "vitamin k120")', () => {
    expect(isGrounded('Vitamin K', labelKey('Vitamin K 120 mcg'))).toBe(true);
  });
});

describe('vocabularyHits', () => {
  const hits = (text: string) => vocabularyHits(labelKey(text), getVocabulary());

  it('finds every supplement and synonym in the full text, word-bounded, in label order', () => {
    expect(hits('Other: cellulose. Vita-\nmin K 100 mcg; Fish Oil 1 g; ginkgo')).toEqual(['vitamin k', 'omega-3 fatty acids', 'ginkgo']);
    expect(hits('Zincum, ironwood, folicacid')).toEqual([]);
  });

  it('finds names on a one-line label with footnote marks', () => {
    expect(hits("St. John's Wort 300 mg† Ginkgo 60 mg†")).toEqual(["st. john's wort", 'ginkgo']);
  });

  it('lets the longer term win where two overlap', () => {
    expect(hits('Calcium Ascorbate 500 mg')).toEqual(['vitamin c']);
    expect(hits('Calcium Ascorbate 500 mg, Calcium Citrate 200 mg')).toEqual(['vitamin c', 'calcium']);
  });
});
