import type { StoredMedication } from '../types';
import { checkIngredients, getRuleTable, matchInteractions, type RuleTable } from './index';

const med = (id: string, displayName: string, ingredients: string[]): StoredMedication => ({
  id,
  displayName,
  rxcui: ingredients.length ? `rx-${id}` : null,
  ingredients,
  addedAt: '2026-11-21T00:00:00.000Z',
});

const coumadin = med('m1', 'Coumadin (warfarin)', ['warfarin']);
const lanoxin = med('m2', 'Lanoxin (digoxin)', ['digoxin']);
const zocor = med('m3', 'Zocor (simvastatin)', ['simvastatin']);
const metformin = med('m4', 'metformin', ['metformin']);
const mystery = med('m5', 'zzqx', []);

describe('anchor rules', () => {
  it('flags vitamin K with warfarin, citing the ODS Vitamin K fact sheet', () => {
    const { flags } = checkIngredients(['Vitamin K'], [coumadin]);
    expect(flags).toHaveLength(1);
    const [flag] = flags;
    expect(flag?.rule.id).toBe('vitamin-k-warfarin');
    expect(flag?.rule.publisher).toBe('ODS');
    expect(flag?.rule.sourceUrl).toBe('https://ods.od.nih.gov/factsheets/VitaminK-HealthProfessional/');
    expect(flag?.rule.sourceQuote).toContain('warfarin');
    expect(flag).toMatchObject({ labelIngredient: 'Vitamin K', supplement: 'vitamin k', drugIngredient: 'warfarin', medicationId: 'm1' });
  });

  it("flags St. John's wort with digoxin, citing NCCIH", () => {
    const { flags } = checkIngredients(["St. John's Wort extract (Hypericum perforatum) 300 mg"], [lanoxin]);
    expect(flags.map((f) => [f.rule.id, f.rule.publisher, f.drugIngredient])).toEqual([
      ['st-johns-wort-heart-medications', 'NCCIH', 'digoxin'],
    ]);
  });
});

describe('matching', () => {
  it('matches a brand-name medication through its stored ingredients, not its name', () => {
    const brandOnly = med('b1', 'Jantoven', ['warfarin']);
    expect(checkIngredients(['phytonadione'], [brandOnly]).flags.map((f) => f.rule.id)).toEqual(['vitamin-k-warfarin']);
  });

  it("flags St. John's wort with a combination birth control pill stored by brand (Yaz)", () => {
    const yaz = med('y1', 'Yaz (drospirenone / ethinyl estradiol)', ['drospirenone', 'ethinyl estradiol']);
    const { flags } = checkIngredients(["St. John's wort 300 mg"], [yaz]);
    expect(flags.map((f) => [f.rule.id, f.rule.rxClassId, f.drugIngredient, f.medicationId])).toEqual([
      ['st-johns-wort-birth-control-pills', 'VA:HS200', 'drospirenone', 'y1'],
    ]);
    expect(flags[0]?.rule.sourceQuote).toContain('Birth control pills');
  });

  it('matches a salt form stored by the lexicon: Lithobid (lithium carbonate) with calcium', () => {
    const lithobid = med('l1', 'Lithobid (lithium carbonate)', ['lithium carbonate']);
    const { flags } = checkIngredients(['Calcium (as dicalcium phosphate) 200 mg'], [lithobid]);
    expect(flags.map((f) => [f.rule.id, f.drugIngredient])).toEqual([['calcium-lithium', 'lithium carbonate']]);
  });

  it('matches a rule ester to a stored base name: garlic with dabigatran', () => {
    const pradaxa = med('p1', 'Pradaxa (dabigatran)', ['dabigatran']);
    const { flags } = checkIngredients(['Garlic bulb powder'], [pradaxa]);
    expect(flags.map((f) => [f.rule.id, f.drugIngredient])).toEqual([['garlic-anticoagulants-aspirin', 'dabigatran']]);
  });

  it('gives no flag for a pair no rule lists', () => {
    const result = checkIngredients(['Vitamin K2 (as menaquinone-7) 100 mcg'], [metformin]);
    expect(result.flags).toEqual([]);
    expect(result.recognised).toEqual(['Vitamin K2 (as menaquinone-7) 100 mcg']);
    expect(result.notChecked).toEqual([]);
  });

  it('reports a medication without ingredients as not checked, never as checked clean', () => {
    const result = checkIngredients(['Vitamin K'], [mystery]);
    expect(result.flags).toEqual([]);
    expect(result.notChecked).toEqual([{ medicationId: 'm5', medicationName: 'zzqx' }]);
  });

  it('still checks the recognised medications next to an unrecognised one', () => {
    const result = checkIngredients(['Vitamin K'], [mystery, coumadin]);
    expect(result.flags.map((f) => f.medicationId)).toEqual(['m1']);
    expect(result.notChecked.map((m) => m.medicationId)).toEqual(['m5']);
  });

  it('lists label ingredients it does not know as unrecognised, once each', () => {
    const result = checkIngredients(['Unobtainium 5 mg', 'Vitamin K', 'vitamin k', ' '], [coumadin]);
    expect(result.unrecognised).toEqual(['Unobtainium 5 mg']);
    expect(result.recognised).toEqual(['Vitamin K']);
  });

  it('flags a rule once per medication when two label spellings name the same supplement', () => {
    const { flags } = checkIngredients(['Vitamin K1', 'Vitamin K2'], [coumadin]);
    expect(flags.map((f) => [f.rule.id, f.labelIngredient])).toEqual([['vitamin-k-warfarin', 'Vitamin K1']]);
  });

  it('orders flags by medication display name, then supplement', () => {
    const { flags } = checkIngredients(['Vitamin K', 'Vitamin E', "St. John's wort"], [zocor, lanoxin, coumadin]);
    expect(flags.map((f) => `${f.medicationName} | ${f.supplement} | ${f.rule.id}`)).toEqual([
      "Coumadin (warfarin) | st. john's wort | st-johns-wort-warfarin",
      'Coumadin (warfarin) | vitamin e | vitamin-e-anticoagulants',
      'Coumadin (warfarin) | vitamin k | vitamin-k-warfarin',
      "Lanoxin (digoxin) | st. john's wort | st-johns-wort-heart-medications",
      "Zocor (simvastatin) | st. john's wort | st-johns-wort-statins",
      'Zocor (simvastatin) | vitamin e | vitamin-e-simvastatin-niacin',
    ]);
  });

  it('uses only the table it is given', () => {
    const real = getRuleTable();
    const empty: RuleTable = { ...real, rules: real.rules.filter((r) => r.supplement !== 'vitamin k') };
    const result = matchInteractions(['Vitamin K'], [coumadin], empty);
    expect(result.flags).toEqual([]);
    expect(result.unrecognised).toEqual(['Vitamin K']);
  });
});
