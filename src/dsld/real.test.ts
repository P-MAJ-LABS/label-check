/**
 * The real DSLD adapter over the real netFetch, with `fetch` answering recorded shapes of the live
 * v9 API (2026-11-21) and the variants twins/dsld.md describes.
 */
import { BLOCK_ALL_REQUESTS, registerForbiddenTerms } from '../net';
import { LOOKUP_DEADLINE_MS, realLookup } from './real';
import { DsldError } from './types';

const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>();

beforeEach(() => {
  fetchMock.mockReset();
  jest.spyOn(globalThis, 'fetch').mockImplementation(fetchMock);
  // Skipped labels are logged by design (code only); keep the test output readable.
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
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

describe('real DSLD lookup: unusual records', () => {
  const odd = (source: Record<string, unknown>) => ({ hits: [{ _id: '216988', _source: { upcSku: '6 69439 85731 1', ...source } }] });

  it('keeps the names it can read and counts the entries it could not', async () => {
    answer(
      json(
        odd({
          fullName: 'Vitamin K2',
          allIngredients: [{ name: 'Vitamin K2' }, { name: 42 }, { name: { en: 'Calcium' } }, 'Silica', null, { category: 'other' }, { name: 'HPMC' }],
        }),
      ),
    );
    await expect(realLookup('669439857311')).resolves.toEqual({
      found: true,
      productName: 'Vitamin K2',
      brand: '',
      ingredients: ['Vitamin K2', 'Silica', 'HPMC'],
      dsldId: '216988',
      unreadableIngredients: 4,
    });
  });

  it('an ingredient list that is not a list counts as unreadable', async () => {
    answer(json(odd({ fullName: 'X', allIngredients: { name: 'Calcium' } })));
    const result = await realLookup('669439857311');
    expect(result.found && result.unreadableIngredients).toBe(1);
  });

  it('a product name that is not text is left empty, never invented', async () => {
    answer(json(odd({ fullName: { en: 'Vitamin K2' }, brandName: 7, allIngredients: [{ name: 'Iron' }] })));
    await expect(realLookup('669439857311')).resolves.toEqual({ found: true, productName: '', brand: '', ingredients: ['Iron'], dsldId: '216988' });
  });
});

describe('real DSLD lookup: UPC-E and EAN-8', () => {
  it('searches an expanded UPC-E as its UPC-A phrase', async () => {
    answer(json({ hits: [] }));
    await realLookup('012345000065');
    expect(requested()[0]).toContain('q=%220+12345+00006+5%22&');
  });

  it('sends an EAN-8 as bare digits (no UPC-A form) and accepts not found', async () => {
    answer(json({ hits: [] }));
    await expect(realLookup('96385074')).resolves.toEqual({ found: false });
    expect(requested()[0]).toContain('q=96385074&');
  });
});

describe('real DSLD lookup: label failures, deadline, cancel', () => {
  const other = liveHit('277429', 'Other', ['Vitamin A']);
  const codeOf = (promise: Promise<unknown>) =>
    promise.then(
      () => 'resolved',
      (error: unknown) => (error instanceof DsldError ? error.code : 'not a DsldError'),
    );

  it('a label that answers 404 or 5xx skips its hit; the next hit can still match', async () => {
    answer(json({ hits: [other, liveHit('9', 'Gone', []), WOODSTOCK_K2] }), json({}, 404), json({}, 503), json(liveLabel(216988, '6 69439 85731 1')));
    const result = await realLookup('669439857311');
    expect(result.found && result.dsldId).toBe('216988');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('no hit matched and a label fetch dropped: unreachable, never "not found"', async () => {
    // The first label answers with a different UPC; the second fetch fails on the network.
    fetchMock
      .mockResolvedValueOnce(json({ hits: [other, WOODSTOCK_K2] }))
      .mockResolvedValueOnce(json(liveLabel(277429, '0 12345 67890 5')))
      .mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(codeOf(realLookup('669439857311'))).resolves.toBe('ERR_NETWORK');
  });

  it('a label that failed before one that answered with a different UPC: still not "not found"', async () => {
    answer(json({ hits: [other, WOODSTOCK_K2] }), json({}, 503), json(liveLabel(216988, '0 12345 67890 5')));
    await expect(codeOf(realLookup('669439857311'))).resolves.toBe('ERR_NETWORK');
  });

  it('every label failed: a network failure is reported over an unreadable answer', async () => {
    answer(json({ hits: [other, WOODSTOCK_K2] }), json({}, 503), new Response('not json', { status: 200 }));
    await expect(codeOf(realLookup('669439857311'))).resolves.toBe('ERR_NETWORK');
  });

  it('only unreadable label answers: the unreadable failure', async () => {
    answer(json({ hits: [other] }), new Response('not json', { status: 200 }));
    await expect(codeOf(realLookup('669439857311'))).resolves.toBe('ERR_BAD_RESPONSE');
  });

  /** fetch that never answers on its own and rejects when its request is aborted, as fetch does. */
  function hangUntilAborted(): void {
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
  }

  it('the whole lookup stops at its 30 s deadline with ERR_NETWORK', async () => {
    jest.useFakeTimers();
    try {
      hangUntilAborted();
      const outcome = codeOf(realLookup('669439857311'));
      await jest.advanceTimersByTimeAsync(LOOKUP_DEADLINE_MS - 1);
      expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await expect(outcome).resolves.toBe('ERR_NETWORK');
    } finally {
      jest.useRealTimers();
    }
  });

  it('the deadline is shared: time spent on the search counts against the labels', async () => {
    jest.useFakeTimers();
    try {
      fetchMock.mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, LOOKUP_DEADLINE_MS - 10));
        return json({ hits: [WOODSTOCK_K2] });
      });
      hangUntilAborted();
      const outcome = codeOf(realLookup('669439857311'));
      await jest.advanceTimersByTimeAsync(LOOKUP_DEADLINE_MS);
      await expect(outcome).resolves.toBe('ERR_NETWORK');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it("the caller's signal (cancel, screen gone) aborts the request in flight", async () => {
    hangUntilAborted();
    const controller = new AbortController();
    const outcome = codeOf(realLookup('669439857311', controller.signal));
    controller.abort();
    await expect(outcome).resolves.toBe('ERR_NETWORK');
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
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
