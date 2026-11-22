import { stripAmounts } from '../ingredients';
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
    // "Vit." abbreviations, as labels print them.
    ['Vit. K', 'vitamin k'],
    ['vit k', 'vitamin k'],
    ['Vit. K2 (as MK-7) 100 mcg', 'vitamin k'],
    ['Vit. D3 25 mcg', 'vitamin d'],
    ['Vit D', 'vitamin d'],
    ['Vit. E (as d-alpha-tocopherol)', 'vitamin e'],
    ['Vit. A 900 mcg', 'vitamin a'],
    ['Vit. B-6', 'vitamin b6'],
    ['Vit B12', 'vitamin b12'],
    ['Vit. C 500 mg', 'vitamin c'],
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
    ['Ginkgo biloba leaf', 'ginkgo'],
    ['Garlic bulb powder', 'garlic'],
    ['Kava kava root', 'kava'],
    ['Chamomile flower', 'chamomile'],
    ['Rhodiola rosea root', 'rhodiola'],
    ['Goldenseal root', 'goldenseal'],
    ['Camellia sinensis leaf extract', 'green tea'],
    ['Yohimbine HCl', 'yohimbe'],
    ['DGL', 'licorice'],
    ['Dicalcium phosphate', 'calcium'],
    ['Hypericum perforatum aerial parts', "st. john's wort"],
    ['Fish oil concentrate', 'omega-3 fatty acids'],
    ['Licorice root', 'licorice'],
    ['Ubiquinol', 'coenzyme q10'],
    ['Zinc picolinate', 'zinc'],
    ['Ferrous bisglycinate', 'iron'],
    ['Potassium chloride', 'potassium'],
    ['Methylcobalamin', 'vitamin b12'],
    ['Niacinamide', 'niacin'],
  ])('%s → %s', (label, canonical) => expect(normaliseLabelIngredient(label)).toBe(canonical));

  it.each(['Unobtainium', 'Turmeric', 'Beta-carotene', 'Vitamin', '', '250 mg', 'Magnesium stearate', 'Calcium stearate', 'Olive leaf extract', 'Coconut oil'])('%s is not recognised', (label) => {
    expect(normaliseLabelIngredient(label)).toBeNull();
  });

  // One amount rule on every path (src/ingredients' stripAmounts): the splitter and the
  // normaliser strip "10 billion CFU" alike.
  it.each(['Zinc 10 billion CFU', 'Zinc 2.5 Billion CFU (as zinc gluconate)', 'Garlic 1 million CFU'])(
    '%s: the amount is stripped as the splitter strips it',
    (label) => {
      expect(normaliseLabelIngredient(label)).not.toBeNull();
      expect(normaliseLabelIngredient(label)).toBe(normaliseLabelIngredient(stripAmounts(label)));
    },
  );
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
