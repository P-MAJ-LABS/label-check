/** The DSLD twin's fixtures (twins/dsld.md), the mode switch, and barcode number handling. */
import { barcodeDigits, comparableDigits, dsldSearchText } from './barcode';
import { dsldMode, lookupBarcode } from './lookup';
import { twinLookup } from './twin';
import { DsldError } from './types';

describe('DSLD twin fixtures', () => {
  it('0000000000017 → Twin Vitamin K2 Plus by Fixture Labs', async () => {
    await expect(twinLookup('0000000000017')).resolves.toEqual({
      found: true,
      productName: 'Twin Vitamin K2 Plus',
      brand: 'Fixture Labs',
      ingredients: ['Vitamin K', 'Calcium', 'Magnesium Stearate'],
      dsldId: 'twin-17',
    });
  });

  it("0000000000024 → Twin St. John's Wort 300 mg", async () => {
    const result = await twinLookup('0000000000024');
    expect(result.found && [result.productName, result.ingredients]).toEqual([
      "Twin St. John's Wort 300 mg",
      ["St. John's Wort extract", 'Gelatin'],
    ]);
  });

  it('0000000000031 → Twin Plain Fish Oil', async () => {
    const result = await twinLookup('0000000000031');
    expect(result.found && [result.productName, result.ingredients]).toEqual(['Twin Plain Fish Oil', ['Fish Oil', 'Gelatin', 'Glycerin']]);
  });

  it('anything else → not found', async () => {
    await expect(twinLookup('0000000000048')).resolves.toEqual({ found: false });
    await expect(twinLookup('669439857311')).resolves.toEqual({ found: false });
  });

  it('0000000000999 → rejects ERR_NETWORK', async () => {
    const error = await twinLookup('0000000000999').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DsldError);
    expect(error instanceof DsldError && error.code).toBe('ERR_NETWORK');
  });
});

describe('EXPO_PUBLIC_DSLD_MODE', () => {
  const saved = process.env.EXPO_PUBLIC_DSLD_MODE;
  afterEach(() => {
    process.env.EXPO_PUBLIC_DSLD_MODE = saved;
  });

  it('empty or "real" is the public API; "twin" the fixtures', () => {
    process.env.EXPO_PUBLIC_DSLD_MODE = '';
    expect(dsldMode()).toBe('real');
    process.env.EXPO_PUBLIC_DSLD_MODE = 'real';
    expect(dsldMode()).toBe('real');
    process.env.EXPO_PUBLIC_DSLD_MODE = 'twin';
    expect(dsldMode()).toBe('twin');
  });

  it('twin mode answers from the fixtures', async () => {
    process.env.EXPO_PUBLIC_DSLD_MODE = 'twin';
    const result = await lookupBarcode('0000000000017');
    expect(result.found && result.productName).toBe('Twin Vitamin K2 Plus');
  });
});

describe('barcode numbers', () => {
  it('accepts 8 to 14 digits, spaces ignored', () => {
    expect(barcodeDigits('6 69439 85731 1')).toBe('669439857311');
    expect(barcodeDigits('12345678')).toBe('12345678');
    expect(barcodeDigits('12345678901234')).toBe('12345678901234');
  });

  it('refuses too short, too long, or anything but digits', () => {
    expect(barcodeDigits('1234567')).toBeNull();
    expect(barcodeDigits('123456789012345')).toBeNull();
    expect(barcodeDigits('66943985731x')).toBeNull();
    expect(barcodeDigits('')).toBeNull();
  });

  it('compares digits only, leading zeros dropped', () => {
    expect(comparableDigits('0 69439 85731 1')).toBe('69439857311');
    expect(comparableDigits('0669439857311')).toBe(comparableDigits('6 69439 85731 1'));
  });

  it('writes numbers up to 12 digits as the quoted UPC-A phrase DSLD searches', () => {
    expect(dsldSearchText('669439857311')).toBe('"6 69439 85731 1"');
    expect(dsldSearchText('0000000000017')).toBe('"0 00000 00001 7"');
    expect(dsldSearchText('4006381333931')).toBe('4006381333931');
  });
});
