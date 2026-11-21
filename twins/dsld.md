# Twin: NIH DSLD barcode lookup

The real DSLD API is public and read-only, so development and judging use it for real when online.
The twin is a fixture for tests and offline runs (`EXPO_PUBLIC_DSLD_MODE=twin`).

## Contract

`lookupBarcode(upc: string): { found: true, productName, brand, ingredients: string[], dsldId } | { found: false }`
Rejects with `ERR_NETWORK` or `ERR_BAD_RESPONSE`.

Real call: `GET https://api.ods.od.nih.gov/dsld/v9/search-filter?q=<digits>&size=5`, keeping only hits whose
`upcSku` digits equal the scanned digits (leading zeros ignored). Ingredients come from `allIngredients[].name`.
The request carries only the barcode digits.

## Twin fixtures

- `0000000000017` → "Twin Vitamin K2 Plus" by "Fixture Labs": Vitamin K, Calcium, Magnesium Stearate.
- `0000000000024` → "Twin St. John's Wort 300 mg": St. John's Wort extract, Gelatin.
- `0000000000031` → "Twin Plain Fish Oil": Fish Oil, Gelatin, Glycerin.
- anything else → `{ found: false }`; `0000000000999` → rejects `ERR_NETWORK`.
