/**
 * Barcode numbers as the person types or the camera reads them, and as the NIH Dietary Supplement
 * Label Database (DSLD) stores them. Pure.
 */

/** A retail barcode number has 8 (EAN-8, UPC-E) to 14 (GTIN-14) digits. */
const BARCODE = /^\d{8,14}$/;

/**
 * A printed symbology label in front of the number: "UPC", "UPC-A", "UPC-E", "EAN", "EAN-8",
 * "EAN13", "GTIN-14", optionally followed by ":" or "#". The variant suffix must touch the word
 * (with or without a hyphen) so "UPC 8…" keeps its leading 8.
 */
const SYMBOLOGY_LABEL = /^\s*(?:upc|ean|gtin)(?:-?(?:a|e|8|12|13|14)(?![0-9]))?\s*[:#]?/i;

/**
 * The digits of what was typed or scanned: a leading "UPC"/"EAN" label removed, then every
 * non-digit (spaces, dashes) dropped. Null unless that leaves 8 to 14 digits.
 */
export function barcodeDigits(text: string): string | null {
  const digits = text.replace(SYMBOLOGY_LABEL, '').replace(/\D/g, '');
  return BARCODE.test(digits) ? digits : null;
}

/**
 * The form two barcode numbers are compared in: digits only, leading zeros dropped. A UPC-A
 * (12 digits) read as EAN-13 gains a leading 0; DSLD writes UPCs with spaces ("6 69439 85731 1").
 */
export function comparableDigits(text: string): string {
  return text.replace(/\D/g, '').replace(/^0+/, '');
}

/** The GS1 check digit for the digits before it (weights 3, 1, 3, … from the right). */
function checkDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    const fromRight = body.length - 1 - i;
    sum += Number(body[i]) * (fromRight % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * UPC-E (8 digits: number system 0 or 1, six data digits, check digit) expanded to its UPC-A by
 * the GS1 zero-suppression rules, keyed by the last data digit:
 * 0-2 → N X1 X2 X6 0000 X3 X4 X5; 3 → N X1 X2 X3 00000 X4 X5; 4 → N X1 X2 X3 X4 00000 X5;
 * 5-9 → N X1 X2 X3 X4 X5 0000 X6; the check digit carries over. Null when the number is not a
 * valid UPC-E (wrong length, number system, or a check digit that does not fit the expansion).
 */
export function expandUpcE(digits: string): string | null {
  if (!/^[01]\d{7}$/.test(digits)) return null;
  const at = (i: number) => digits.charAt(i);
  const [n, x1, x2, x3, x4, x5, x6, check] = [at(0), at(1), at(2), at(3), at(4), at(5), at(6), at(7)];
  let body: string;
  if (x6 <= '2') body = `${n}${x1}${x2}${x6}0000${x3}${x4}${x5}`;
  else if (x6 === '3') body = `${n}${x1}${x2}${x3}00000${x4}${x5}`;
  else if (x6 === '4') body = `${n}${x1}${x2}${x3}${x4}00000${x5}`;
  else body = `${n}${x1}${x2}${x3}${x4}${x5}0000${x6}`;
  return String(checkDigit(body)) === check ? `${body}${check}` : null;
}

/** What the camera said it read, when it said; typed numbers have no symbology. */
export type Symbology = 'upc_e' | 'ean8' | 'other';

/**
 * The number to look up. An 8-digit number is a UPC-E (expanded to UPC-A, as DSLD stores it)
 * when the camera says so, or, typed, when it is a valid UPC-E; otherwise it is an EAN-8, which
 * has no UPC-A form and is looked up as it is (DSLD stores US UPCs, so it is usually not found).
 */
export function lookupDigits(digits: string, symbology: Symbology = 'other'): string {
  if (digits.length !== 8 || symbology === 'ean8') return digits;
  return expandUpcE(digits) ?? digits;
}

/**
 * The search text DSLD finds a barcode by. Its search matches a UPC only as the phrase it stores
 * ("6 69439 85731 1": number system, manufacturer, product, check digit), not as bare digits, so a
 * number of 9 to 12 digits, or longer with leading zeros, is written as that UPC-A phrase, in
 * quotes. An 8-digit number reaching here is an EAN-8 (UPC-E was expanded by `lookupDigits`): it
 * has no UPC-A form, so it is sent as bare digits and a not-found answer is accepted. Longer
 * numbers (a true EAN-13 or GTIN-14) are sent bare too. The text holds the barcode's digits only.
 */
export function dsldSearchText(digits: string): string {
  const raw = digits.replace(/\D/g, '');
  const comparable = comparableDigits(raw);
  if (raw.length === 8 || comparable.length > 12) return raw.length === 8 ? raw : comparable;
  const upcA = comparable.padStart(12, '0');
  return `"${upcA.slice(0, 1)} ${upcA.slice(1, 6)} ${upcA.slice(6, 11)} ${upcA.slice(11)}"`;
}
