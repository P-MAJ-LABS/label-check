/**
 * The real DSLD adapter over the real netFetch, with `fetch` answering recorded shapes of the live
 * v9 API (2026-11-21) and the variants twins/dsld.md describes.
 */
import { BLOCK_ALL_REQUESTS, registerForbiddenTerms } from '../net';
import { realLookup } from './real';
import { DsldError } from './types';

const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>();

beforeEach(() => {
  fetchMock.mockReset();
  jest.spyOn(globalThis, 'fetch').mockImplementation(fetchMock);
});

afterEach(() => jest.restoreAllMocks());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A live search-filter hit: no upcSku (the live API leaves it out). */
const liveHit = (id: string, fullName: string, ingredients: string[]) => ({
  _index: 'dsldnxt_labels',
  _id: id,
  _source: {
    fullName,
    brandName: 'Woodstock Vitamins',
    allIngredients: ingredients.map((name) => ({ name, category: 'other', ingredientGroup: name, notes: '' })),
    offMarket: 0,
  },
});

const WOODSTOCK_K2 = liveHit('216988', 'Vitamin K2', ['Vitamin K2', 'Microcrystalline Cellulose', 'HPMC', 'Stearic Acid', 'Magnesium Stearate', 'Silica']);
const liveLabel = (id: number, upcSku: string) => ({ id, fullName: 'Vitamin K2', brandName: 'Woodstock Vitamins', upcSku });

/** Answers each URL in order. */
function answer(...responses: Response[]) {
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
}

const requested = () => fetchMock.mock.calls.map(([url]) => String(url));

describe('real DSLD lookup: request', () => {
  it('searches DSLD for the UPC phrase, holding the barcode digits and nothing else', async () => {
    answer(json({ hits: [], stats: { count: 0 } }));
    await realLookup('669439857311');
    const [url] = requested();
    expect(url).toBe('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=%226+69439+85731+1%22&size=5');
    const q = new URL(url ?? '').searchParams.get('q') ?? '';
    expect(q.replace(/[" ]/g, '')).toBe('669439857311');
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBeUndefined();
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toBeUndefined();
  });

  it('sends the same search for the UPC-A read as EAN-13 (leading 0)', async () => {
    answer(json({ hits: [] }));
    await realLookup('0669439857311');
    expect(requested()[0]).toContain('q=%226+69439+85731+1%22');
  });

  it('sends bare digits for a number longer than a UPC-A', async () => {
    answer(json({ hits: [] }));
    await realLookup('4006381333931');
    expect(requested()[0]).toContain('q=4006381333931&');
  });
});

describe('real DSLD lookup: live shape (hits without upcSku)', () => {
  it('confirms the hit through its label, then maps allIngredients[].name', async () => {
    answer(json({ hits: [WOODSTOCK_K2], stats: { count: 1 } }), json(liveLabel(216988, '6 69439 85731 1')));
    await expect(realLookup('669439857311')).resolves.toEqual({
      found: true,
      productName: 'Vitamin K2',
      brand: 'Woodstock Vitamins',
      ingredients: ['Vitamin K2', 'Microcrystalline Cellulose', 'HPMC', 'Stearic Acid', 'Magnesium Stearate', 'Silica'],
      dsldId: '216988',
    });
    expect(requested()[1]).toBe('https://api.ods.od.nih.gov/dsld/v9/label/216988');
  });

  it('keeps only the hit whose label has the scanned digits', async () => {
    const other = liveHit('277429', 'For Men Under 50 Multivitamin', ['Vitamin A']);
    answer(
      json({ hits: [other, WOODSTOCK_K2] }),
      json(liveLabel(277429, '4 92000 12345 6')),
      json(liveLabel(216988, '6 69439 85731 1')),
    );
    const result = await realLookup('669439857311');
    expect(result.found && result.dsldId).toBe('216988');
  });

  it('is not found when no label has the digits, or the label is unknown (DSLD answers an array)', async () => {
    answer(json({ hits: [WOODSTOCK_K2, liveHit('5', 'X', [])] }), json(liveLabel(216988, '0 12345 67890 5')), json([]));
    await expect(realLookup('669439857311')).resolves.toEqual({ found: false });
  });

  it('takes the ingredients from the label when the hit lists none', async () => {
    const bare = { _id: '216988', _source: { fullName: 'Vitamin K2', brandName: 'Woodstock Vitamins' } };
    answer(
      json({ hits: [bare] }),
      json({
        ...liveLabel(216988, '6 69439 85731 1'),
        ingredientRows: [{ name: 'Vitamin K2', nestedRows: [] }],
        otheringredients: { text: null, ingredients: [{ name: 'HPMC' }, { name: 'Silica' }] },
      }),
    );
    const result = await realLookup('669439857311');
    expect(result.found && result.ingredients).toEqual(['Vitamin K2', 'HPMC', 'Silica']);
  });
});

describe('real DSLD lookup: twins/dsld.md shape (hits carrying upcSku)', () => {
  it('filters hits by upcSku digits, leading zeros and spaces ignored, without fetching labels', async () => {
    const hit = (id: string, upcSku: string, fullName: string) => ({ _id: id, _source: { fullName, brandName: 'B', upcSku, allIngredients: [{ name: 'Vitamin K' }, { name: 'Vitamin K' }, { name: '' }] } });
    answer(json({ hits: { hits: [hit('1', '0 12345 67890 5', 'Other'), hit('2', '0 00000 00001 7', 'Wanted')] } }));
    await expect(realLookup('0000000000017')).resolves.toEqual({ found: true, productName: 'Wanted', brand: 'B', ingredients: ['Vitamin K'], dsldId: '2' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('accepts flat hits (no _source)', async () => {
    answer(json({ hits: [{ id: 9, fullName: 'Flat', brandName: '', upcSku: '669439857311', allIngredients: [{ name: 'Iron' }] }] }));
    const result = await realLookup('669439857311');
    expect(result).toEqual({ found: true, productName: 'Flat', brand: '', ingredients: ['Iron'], dsldId: '9' });
  });
});

describe('real DSLD lookup: failures', () => {
  const rejection = (promise: Promise<unknown>) =>
    promise.then(
      () => null,
      (error: unknown) => (error instanceof DsldError ? { code: error.code, refused: error.refused } : error),
    );

  it('malformed JSON → ERR_BAD_RESPONSE', async () => {
    answer(new Response('<html>Service Unavailable</html>', { status: 200 }));
    await expect(rejection(realLookup('669439857311'))).resolves.toEqual({ code: 'ERR_BAD_RESPONSE', refused: false });
  });

  it('JSON without a hits list → ERR_BAD_RESPONSE', async () => {
    answer(json({ error: 'nope' }));
    await expect(rejection(realLookup('669439857311'))).resolves.toEqual({ code: 'ERR_BAD_RESPONSE', refused: false });
  });

  it('malformed label JSON → ERR_BAD_RESPONSE', async () => {
    answer(json({ hits: [WOODSTOCK_K2] }), new Response('{"id": 2169', { status: 200 }));
    await expect(rejection(realLookup('669439857311'))).resolves.toEqual({ code: 'ERR_BAD_RESPONSE', refused: false });
  });

  it('offline (fetch rejects) → ERR_NETWORK', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(rejection(realLookup('669439857311'))).resolves.toEqual({ code: 'ERR_NETWORK', refused: false });
  });

  it('server error → ERR_NETWORK; client error → ERR_BAD_RESPONSE', async () => {
    answer(json({}, 503));
    await expect(rejection(realLookup('669439857311'))).resolves.toEqual({ code: 'ERR_NETWORK', refused: false });
    answer(json({}, 404));
    await expect(rejection(realLookup('669439857311'))).resolves.toEqual({ code: 'ERR_BAD_RESPONSE', refused: false });
  });

  it('a request netFetch refuses is never sent and comes back as ERR_NETWORK, refused', async () => {
    const unregister = registerForbiddenTerms(() => BLOCK_ALL_REQUESTS);
    try {
      await expect(rejection(realLookup('669439857311'))).resolves.toEqual({ code: 'ERR_NETWORK', refused: true });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      unregister();
    }
  });

  it('a number netFetch would refuse (it matches a saved name) is refused, not sent', async () => {
    const unregister = registerForbiddenTerms(() => ['85731']);
    try {
      await expect(rejection(realLookup('669439857311'))).resolves.toEqual({ code: 'ERR_NETWORK', refused: true });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      unregister();
    }
  });
});
