/** The DSLD twin's fixtures (twins/dsld.md), the mode switch, and barcode number handling. */
import { barcodeDigits, comparableDigits, dsldSearchText, expandUpcE, lookupDigits } from './barcode';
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

  it('refuses too short or too long', () => {
    expect(barcodeDigits('1234567')).toBeNull();
    expect(barcodeDigits('123456789012345')).toBeNull();
    expect(barcodeDigits('no number here')).toBeNull();
    expect(barcodeDigits('')).toBeNull();
  });

  it('accepts dashes and a leading UPC / EAN label', () => {
    expect(barcodeDigits('6-69439-85731-1')).toBe('669439857311');
    expect(barcodeDigits('UPC 669439857311')).toBe('669439857311');
    expect(barcodeDigits('upc-a: 6 69439 85731 1')).toBe('669439857311');
    expect(barcodeDigits('EAN-13 4006381333931')).toBe('4006381333931');
    expect(barcodeDigits('EAN13: 4006381333931')).toBe('4006381333931');
    expect(barcodeDigits('EAN-8 12345670')).toBe('12345670');
    expect(barcodeDigits('UPC-E 01234565')).toBe('01234565');
    // A variant suffix must touch the word, so a UPC starting with 8 keeps its 8.
    expect(barcodeDigits('UPC 812345678901')).toBe('812345678901');
    expect(barcodeDigits('GTIN-14 #10012345678902')).toBe('10012345678902');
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

  it('sends an 8-digit number (an EAN-8, which has no UPC-A form) as bare digits', () => {
    expect(dsldSearchText('12345670')).toBe('12345670');
    expect(dsldSearchText('00123457')).toBe('00123457');
  });
});

describe('UPC-E → UPC-A (GS1 zero suppression)', () => {
  it.each([
    ['last data digit 0-2', '04252614', '042100005264'],
    ['last data digit 3', '01234531', '012300000451'],
    ['last data digit 4', '01234543', '012340000053'],
    ['last data digit 5-9', '01234565', '012345000065'],
    ['number system 1', '11234562', '112345000062'],
  ])('%s: %s → %s', (_case, upcE, upcA) => {
    // The expansion's own check digit must equal the UPC-E's, which these do by construction.
    expect(expandUpcE(upcE)).toBe(upcA);
  });

  it('refuses number system 2-9, a wrong length, or a check digit that does not fit', () => {
    expect(expandUpcE('21234565')).toBeNull();
    expect(expandUpcE('0123456')).toBeNull();
    expect(expandUpcE('01234566')).toBeNull();
  });

  it('expands what the camera calls UPC-E, or a typed number that is a valid UPC-E', () => {
    expect(lookupDigits('01234565', 'upc_e')).toBe('012345000065');
    expect(lookupDigits('01234565')).toBe('012345000065');
  });

  it('keeps an EAN-8 as it is (camera says EAN-8, or it is no valid UPC-E)', () => {
    expect(lookupDigits('01234565', 'ean8')).toBe('01234565');
    expect(lookupDigits('96385074')).toBe('96385074');
    expect(lookupDigits('669439857311')).toBe('669439857311');
  });
});
