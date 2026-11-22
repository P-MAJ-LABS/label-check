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

  it('joins a word broken across lines with a hyphen', () => {
    expect(splitLabelText('Vita-\nmin K 120 mcg\nCal- \n cium 200 mg')).toEqual(['Vitamin K', 'Calcium']);
  });

  it('treats footnote marks and an amount followed by more text as separators on a one-line label', () => {
    expect(splitLabelText("St. John's Wort 300 mg† Ginkgo 60 mg†")).toEqual(["St. John's Wort", 'Ginkgo']);
    expect(splitLabelText('Vitamin C 500 mg Zinc 10 mg* Selenium‡ Copper')).toEqual(['Vitamin C', 'Zinc', 'Selenium', 'Copper']);
  });

  it('keeps an amount inside brackets as part of the name', () => {
    expect(splitLabelText('Vitamin D (as cholecalciferol 25 mcg) 1,000 IU, Iron')).toEqual(['Vitamin D (as cholecalciferol)', 'Iron']);
  });

  it('de-duplicates case-insensitively, keeping the first spelling', () => {
    expect(splitLabelText('Magnesium, MAGNESIUM, magnesium 20 mg')).toEqual(['Magnesium']);
  });

  it('returns nothing for text with no names', () => {
    expect(splitLabelText('')).toEqual([]);
    expect(splitLabelText('120 mcg, 50%, 2 tablets')).toEqual([]);
  });
});
