/** The DSLD twin (twins/dsld.md "Twin fixtures"): offline answers for tests and `EXPO_PUBLIC_DSLD_MODE=twin`. */
import { comparableDigits } from './barcode';
import { type DsldProduct, DsldError, type LookupResult } from './types';

/** Keyed by the barcode's comparable digits (leading zeros dropped). */
const FIXTURES: Record<string, DsldProduct> = {
  '17': {
    found: true,
    productName: 'Twin Vitamin K2 Plus',
    brand: 'Fixture Labs',
    ingredients: ['Vitamin K', 'Calcium', 'Magnesium Stearate'],
    dsldId: 'twin-17',
  },
  '24': {
    found: true,
    productName: "Twin St. John's Wort 300 mg",
    brand: '',
    ingredients: ["St. John's Wort extract", 'Gelatin'],
    dsldId: 'twin-24',
  },
  '31': {
    found: true,
    productName: 'Twin Plain Fish Oil',
    brand: '',
    ingredients: ['Fish Oil', 'Gelatin', 'Glycerin'],
    dsldId: 'twin-31',
  },
};

/** `0000000000999` stands for a database that can't be reached. */
const UNREACHABLE = '999';

export async function twinLookup(upc: string): Promise<LookupResult> {
  const digits = comparableDigits(upc);
  if (digits === UNREACHABLE) throw new DsldError('ERR_NETWORK', 'DSLD twin: the database is unreachable (fixture 999).');
  const product = FIXTURES[digits];
  return product === undefined ? { found: false } : { ...product, ingredients: [...product.ingredients] };
}
