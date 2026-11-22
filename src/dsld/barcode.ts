/**
 * Barcode numbers as the person types or the camera reads them, and as the NIH Dietary Supplement
 * Label Database (DSLD) stores them. Pure.
 */

/** A retail barcode number has 8 (EAN-8, UPC-E) to 14 (GTIN-14) digits. */
const BARCODE = /^\d{8,14}$/;

/** The digits of what was typed or scanned, spaces ignored; null unless it is 8 to 14 digits. */
export function barcodeDigits(text: string): string | null {
  const digits = text.replace(/\s+/g, '');
  return BARCODE.test(digits) ? digits : null;
}

/**
 * The form two barcode numbers are compared in: digits only, leading zeros dropped. A UPC-A
 * (12 digits) read as EAN-13 gains a leading 0; DSLD writes UPCs with spaces ("6 69439 85731 1").
 */
export function comparableDigits(text: string): string {
  return text.replace(/\D/g, '').replace(/^0+/, '');
}

/**
 * The search text DSLD finds a barcode by. Its search matches a UPC only as the phrase it stores
 * ("6 69439 85731 1": number system, manufacturer, product, check digit), not as bare digits, so a
 * number that fits in a UPC-A is written that way, in quotes. Longer numbers (a true EAN-13 or
 * GTIN-14) are sent as bare digits. Either way the text holds the barcode's digits and nothing else.
 */
export function dsldSearchText(digits: string): string {
  const comparable = comparableDigits(digits);
  if (comparable.length > 12) return comparable;
  const upcA = comparable.padStart(12, '0');
  return `"${upcA.slice(0, 1)} ${upcA.slice(1, 6)} ${upcA.slice(6, 11)} ${upcA.slice(11)}"`;
}
