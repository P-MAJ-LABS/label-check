import type { InteractionRule } from '../types';
import { buildVocabulary, getRuleTable, getVocabulary, normaliseLabelIngredient, vocabularyKey } from './index';

describe('vocabularyKey', () => {
  it.each([
    ['Vitamin B-12', 'vitamin b12'],
    ['VITAMIN B12', 'vitamin b12'],
    ['St. John’s Wort', 'st johns wort'],
    ['Omega-3', 'omega 3'],
    ['Coenzyme Q-10', 'coenzyme q10'],
  ])('%s → %s', (input, key) => expect(vocabularyKey(input)).toBe(key));
});

describe('normaliseLabelIngredient (bundled table)', () => {
  it.each([
    ['Vitamin K', 'vitamin k'],
    ['vitamin K2 (as MK-7)', 'vitamin k'],
    ['Phytonadione', 'vitamin k'],
    ['Magnesium (as magnesium oxide) 250 mg', 'magnesium'],
    ['magnesium glycinate', 'magnesium'],
    ['Vitamin D3 (as cholecalciferol) 25 mcg (1,000 IU)', 'vitamin d'],
    ['Cholecalciferol', 'vitamin d'],
    ['Vitamin C (as calcium ascorbate) 500 mg 556% DV', 'vitamin c'],
    ['Fish Oil 1,200 mg', 'omega-3 fatty acids'],
    ['EPA (eicosapentaenoic acid)', 'omega-3 fatty acids'],
    ["St John's Wort extract (Hypericum perforatum) (aerial parts)", "st. john's wort"],
    ['Hypericum perforatum', "st. john's wort"],
    ['Ginkgo biloba leaf extract 120 mg', 'ginkgo'],
    ['Green Tea Extract (Camellia sinensis) (leaf)', 'green tea'],
    ['CoQ10', 'coenzyme q10'],
    ['Folic Acid 400 mcg DFE', 'folate'],
    ['Pyridoxine HCl', 'vitamin b6'],
  ])('%s → %s', (label, canonical) => expect(normaliseLabelIngredient(label)).toBe(canonical));

  it.each(['Unobtainium', 'Turmeric', 'Beta-carotene', 'Vitamin', '', '250 mg'])('%s is not recognised', (label) => {
    expect(normaliseLabelIngredient(label)).toBeNull();
  });
});

describe('vocabulary', () => {
  it('lists every supplement of the table once, with its synonyms', () => {
    const { supplements } = getVocabulary();
    const fromTable = new Set(getRuleTable().rules.map((r) => r.supplement));
    expect(supplements.map((s) => s.name).sort()).toEqual([...fromTable].sort());
    expect(supplements.find((s) => s.name === 'vitamin k')?.synonyms).toEqual(
      expect.arrayContaining(['phytonadione', 'phylloquinone', 'menaquinone', 'mk-7', 'vitamin k1', 'vitamin k2']),
    );
  });

  it('refuses a spelling that would mean two supplements', () => {
    const base = getRuleTable().rules[0];
    if (!base) throw new Error('bundled table is empty');
    const clash: InteractionRule[] = [
      { ...base, id: 'a', supplement: 'calcium', supplementSynonyms: ['calcium ascorbate'] },
      { ...base, id: 'b', supplement: 'vitamin c', supplementSynonyms: ['calcium ascorbate'] },
    ];
    expect(() => buildVocabulary(clash)).toThrow(/calcium ascorbate/);
  });
});
