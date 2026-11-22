import { splitLabelText } from './index';

describe('splitLabelText', () => {
  it('reads the reference label: headers dropped, amounts stripped, other ingredients kept', () => {
    expect(
      splitLabelText(
        'Supplement Facts: Vitamin K (as phytonadione) 120 mcg, Calcium 200 mg, Magnesium 50 mg. ' +
          'Other ingredients: cellulose, magnesium stearate.',
      ),
    ).toEqual(['Vitamin K (as phytonadione)', 'Calcium', 'Magnesium', 'cellulose', 'magnesium stearate']);
  });

  it('splits on semicolons, new lines and "and", and never inside brackets', () => {
    expect(splitLabelText('Fish oil; Vitamin E (as d-alpha tocopherol, mixed tocopherols)\nZinc and Copper & Iron')).toEqual([
      'Fish oil',
      'Vitamin E (as d-alpha tocopherol, mixed tocopherols)',
      'Zinc',
      'Copper',
      'Iron',
    ]);
  });

  it('strips thousands, decimals, %DV, footnote marks and empty brackets', () => {
    expect(splitLabelText('Vitamin D3 (25 mcg) 1,000 IU 125%*, Vitamin B12 2.4 mcg 100% DV, Folate 400 mcg DFE †')).toEqual([
      'Vitamin D3',
      'Vitamin B12',
      'Folate',
    ]);
  });

  it('drops serving lines and the daily-value header, keeps what follows "Ingredients:"', () => {
    const label = [
      'Supplement Facts',
      'Serving Size: 2 Capsules',
      'Servings Per Container 60',
      'Amount Per Serving % Daily Value',
      "St. John's wort extract 300 mg",
      '*Daily Value not established.',
      'Ingredients: gelatin, rice flour.',
    ].join('\n');
    expect(splitLabelText(label)).toEqual(["St. John's wort extract", 'gelatin', 'rice flour']);
  });

  it('de-duplicates case-insensitively, keeping the first spelling', () => {
    expect(splitLabelText('Magnesium, MAGNESIUM, magnesium 20 mg')).toEqual(['Magnesium']);
  });

  it('returns nothing for text with no names', () => {
    expect(splitLabelText('')).toEqual([]);
    expect(splitLabelText('120 mcg, 50%, 2 tablets')).toEqual([]);
  });
});
