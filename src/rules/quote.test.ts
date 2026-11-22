import { normaliseSourceText, QUOTE_GAP, quotePieces, quoteProblem } from './quote';

const SOURCE = normaliseSourceText(
  'Alpha can interact with beta. Gamma is a heading sentence.\nDelta drugs\nDelta lowers alpha [1]. Epsilon raises it.\nZeta closes.',
);

describe('quoteProblem', () => {
  it.each([
    ['one sentence', 'Alpha can interact with beta.'],
    ['adjacent sentences joined by a space', 'Alpha can interact with beta. Gamma is a heading sentence.'],
    ['adjacent lines joined by a space (a line break reads as a space)', 'Delta drugs Delta lowers alpha [1].'],
    ['distant pieces in source order with the gap marker', `Alpha can interact with beta.${QUOTE_GAP}Delta lowers alpha [1].`],
    ['three pieces', `Alpha can interact with beta.${QUOTE_GAP}Delta lowers alpha [1].${QUOTE_GAP}Zeta closes.`],
  ])('accepts %s', (_name, quote) => expect(quoteProblem(quote, SOURCE)).toBeNull());

  it.each([
    ['pieces out of source order', `Delta lowers alpha [1].${QUOTE_GAP}Alpha can interact with beta.`, /not in the order/],
    ['distant pieces joined by a space', 'Alpha can interact with beta. Delta lowers alpha [1].', /piece 1 is not whole sentences/],
    ['a gap marker between adjacent sentences', `Alpha can interact with beta.${QUOTE_GAP}Gamma is a heading sentence.`, /next to each other/],
    ['a gap marker between adjacent lines', `Delta drugs${QUOTE_GAP}Delta lowers alpha [1].`, /next to each other/],
    ['part of a sentence', 'Alpha can interact', /piece 1 is not whole sentences/],
    ['a changed word', `Alpha can interact with beta.${QUOTE_GAP}Delta raises alpha [1].`, /piece 2 is not whole sentences/],
    ['a dangling gap marker', `Alpha can interact with beta.${QUOTE_GAP}`, /piece 2 is not whole sentences/],
  ])('rejects %s', (_name, quote, message) => expect(quoteProblem(quote, SOURCE)).toMatch(message));

  it('splits a quote into its pieces at the gap marker', () => {
    expect(quotePieces(`A.${QUOTE_GAP}B.`)).toEqual(['A.', 'B.']);
    expect(quotePieces('A. B.')).toEqual(['A. B.']);
  });
});
