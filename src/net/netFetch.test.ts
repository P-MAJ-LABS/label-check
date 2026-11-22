import { BLOCK_ALL_REQUESTS, NetError, netFetch, refusalFor, registerForbiddenTerms, termsIn } from './index';

let sent: jest.SpiedFunction<typeof fetch>;
let unregister: (() => void)[] = [];

beforeEach(() => {
  sent = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
});

afterEach(() => {
  sent.mockRestore();
  for (const off of unregister) off();
  unregister = [];
});

const forbid = (...terms: string[]) => unregister.push(registerForbiddenTerms(() => terms));

async function refusal(promise: Promise<unknown>): Promise<NetError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof NetError) return error;
    throw error;
  }
  throw new Error('expected netFetch to refuse');
}

describe('netFetch', () => {
  it('sends a request that carries no forbidden term', async () => {
    forbid('warfarin');
    await netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=0000000000017&size=5');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('refuses, without sending, a URL containing a term in any letter case', async () => {
    forbid('Warfarin');
    const error = await refusal(netFetch('https://example.org/search?q=WARFARIN'));
    expect(error.code).toBe('ERR_FORBIDDEN_TERM');
    expect(sent).not.toHaveBeenCalled();
  });

  it('refuses a URL-encoded term', async () => {
    forbid("St. John's wort tea");
    await refusal(netFetch('https://example.org/?q=st.%20john%27s+wort+tea'));
    expect(sent).not.toHaveBeenCalled();
  });

  it('refuses a body containing a term', async () => {
    forbid('digoxin');
    await refusal(netFetch('https://example.org/', { method: 'POST', body: JSON.stringify({ text: 'Lanoxin (Digoxin)' }) }));
    expect(sent).not.toHaveBeenCalled();
  });

  it('refuses a header value containing a term', async () => {
    forbid('metformin');
    await refusal(netFetch('https://example.org/', { headers: { 'x-note': 'metformin' } }));
    expect(sent).not.toHaveBeenCalled();
  });

  it.each([
    ['a hyphenated line break', 'warfarin', 'Do not take with War-\nfarin.'],
    ['a hyphenated line break inside a JSON body', 'warfarin', JSON.stringify({ text: 'War-\n  farin' })],
    ['an accent', 'warfarin', 'warfarín'],
    ['an accented term', 'warfarín', 'WARFARIN'],
    ['a line break between words', 'folic acid', 'folic\nacid 400 mcg'],
    ['extra spaces between words', 'folic acid', 'folic   acid'],
    ['the words run together', 'folic acid', 'folicacid'],
    ['a term typed with odd spacing', ' Folic\tAcid ', 'folic acid'],
  ])('refuses a term hidden by %s', async (_case, term, body) => {
    forbid(term);
    await refusal(netFetch('https://example.org/', { method: 'POST', body }));
    expect(sent).not.toHaveBeenCalled();
  });

  it('does not fold look-alike letters from other scripts (adversarial typing, not OCR)', async () => {
    forbid('warfarin');
    await netFetch('https://example.org/', { method: 'POST', body: 'wаrfarin' }); // Cyrillic a
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('checks every registered provider, and stops after one is removed', async () => {
    forbid('warfarin');
    const off = registerForbiddenTerms(() => ['lisinopril']);
    await refusal(netFetch('https://example.org/?q=lisinopril'));
    off();
    await netFetch('https://example.org/?q=lisinopril');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('reads the provider at send time, so a term added later is refused', async () => {
    const terms: string[] = [];
    unregister.push(registerForbiddenTerms(() => terms));
    await netFetch('https://example.org/?q=sertraline');
    terms.push('sertraline');
    await refusal(netFetch('https://example.org/?q=sertraline'));
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('ignores blank terms instead of refusing everything', async () => {
    forbid('', '   ');
    await netFetch('https://example.org/');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('never names the term in its error, so the error is safe to log', async () => {
    forbid('warfarin');
    const error = await refusal(netFetch('https://example.org/?q=warfarin'));
    expect(error.message.toLowerCase()).not.toContain('warfarin');
  });

  it('does not search the scheme and host, so a short saved name cannot block a domain', async () => {
    forbid('com', 'nih', 'https', 'ods');
    await netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=0000000000017&size=5');
    await netFetch('https://example.com:8443/label');
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it('still refuses those short names in the query, header or body', async () => {
    forbid('com', 'nih');
    await refusal(netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=nih'));
    await refusal(netFetch('https://api.ods.od.nih.gov/label?id=com'));
    await refusal(netFetch('https://api.ods.od.nih.gov/', { method: 'POST', body: '{"name":"NIH"}' }));
    await refusal(netFetch('https://api.ods.od.nih.gov/', { headers: { 'x-note': 'com' } }));
    expect(sent).not.toHaveBeenCalled();
  });

  it('matches whole words only, so a short name inside a longer word blocks nothing', async () => {
    forbid('Ery', 'urea', 'RID', 'Alli', 'water', 'iron');
    const body = 'List every ingredient: Calcium (as chloride), fluoride, Allium sativum, purified watercress, irony, ureases';
    await netFetch('https://example.org/', { method: 'POST', body });
    await netFetch(`https://example.org/?q=${encodeURIComponent(body)}`);
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a word of its own', 'ery', 'Take with Ery 250.'],
    ['in brackets', 'urea', 'Moisturiser (urea)'],
    ['before a comma', 'rid', 'RID, lice shampoo'],
    ['quoted in JSON', 'alli', JSON.stringify({ text: 'alli' })],
    ['at the start and end', 'iron', 'iron'],
    ['joined by a hyphen to another word', 'iron', 'iron-rich'],
    ['broken by a hyphenated line break', 'warfarin', 'with war-\n farin daily'],
    ['broken across lines without a hyphen (OCR)', 'sertraline', 'sertra\nline'],
    ['URL-encoded across lines', 'sertraline', 'q=Sertra%0Aline'],
  ])('still refuses a name as %s', async (_case, term, body) => {
    forbid(term);
    await refusal(netFetch('https://example.org/', { method: 'POST', body }));
    expect(sent).not.toHaveBeenCalled();
  });

  it('lets only a name of several words gain or lose spaces', async () => {
    forbid('folic acid', 'arid');
    await refusal(netFetch('https://example.org/', { method: 'POST', body: 'take folicacid daily' }));
    await netFetch('https://example.org/', { method: 'POST', body: 'a rid of' });
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('does not search the URL path, so a saved "dsld", "label" or "search" cannot block the DSLD endpoints', async () => {
    forbid('dsld', 'label', 'search', 'filter', 'search-filter', 'size', 'v9', 'api');
    await netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=%226+69439+85731+1%22');
    await netFetch('https://api.ods.od.nih.gov/dsld/v9/label/216988');
    expect(sent).toHaveBeenCalledTimes(2);
    await refusal(netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=label'));
    await refusal(netFetch('https://api.ods.od.nih.gov/dsld/v9/label/216988#size'));
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it('says why a request may not be sent', () => {
    let terms: readonly string[] | typeof BLOCK_ALL_REQUESTS = ['warfarin'];
    unregister.push(registerForbiddenTerms(() => terms));
    expect(refusalFor('https://example.org/?q=1')).toBeNull();
    expect(refusalFor('https://example.org/', { body: 'Warfarin' })).toBe('ERR_FORBIDDEN_TERM');
    terms = BLOCK_ALL_REQUESTS;
    expect(refusalFor('https://example.org/?q=1')).toBe('ERR_TERMS_UNKNOWN');
  });

  it('termsIn finds the listed names in a text as netFetch would', () => {
    expect(termsIn('List every ingredient; avoid War-\nfarin.', ['ery', 'warfarin', 'every', ' '])).toEqual(['warfarin', 'every']);
  });

  it('refuses every request while a provider cannot know its terms, and resumes after', async () => {
    let unreadable = true;
    unregister.push(registerForbiddenTerms(() => (unreadable ? BLOCK_ALL_REQUESTS : [])));
    const error = await refusal(netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=0000000000017'));
    expect(error.code).toBe('ERR_TERMS_UNKNOWN');
    expect(sent).not.toHaveBeenCalled();
    unreadable = false;
    await netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=0000000000017');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('still checks the raw text when the URL has a malformed escape', async () => {
    forbid('warfarin');
    await refusal(netFetch('https://example.org/%E0%A4%A?q=warfarin'));
    expect(sent).not.toHaveBeenCalled();
  });
});
