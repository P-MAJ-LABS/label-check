import { BLOCK_ALL_REQUESTS, NetError, netFetch, registerForbiddenTerms } from './index';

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
    await refusal(netFetch('https://example.org/lisinopril'));
    off();
    await netFetch('https://example.org/lisinopril');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('reads the provider at send time, so a term added later is refused', async () => {
    const terms: string[] = [];
    unregister.push(registerForbiddenTerms(() => terms));
    await netFetch('https://example.org/q=sertraline');
    terms.push('sertraline');
    await refusal(netFetch('https://example.org/q=sertraline'));
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('ignores blank terms instead of refusing everything', async () => {
    forbid('', '   ');
    await netFetch('https://example.org/');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('never names the term in its error, so the error is safe to log', async () => {
    forbid('warfarin');
    const error = await refusal(netFetch('https://example.org/warfarin'));
    expect(error.message.toLowerCase()).not.toContain('warfarin');
  });

  it('does not search the scheme and host, so a short saved name cannot block a domain', async () => {
    forbid('com', 'nih', 'https', 'ods');
    await netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=0000000000017&size=5');
    await netFetch('https://example.com:8443/label');
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it('still refuses those short names in the path, query, header or body', async () => {
    forbid('com', 'nih');
    await refusal(netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=nih'));
    await refusal(netFetch('https://api.ods.od.nih.gov/com/label'));
    await refusal(netFetch('https://api.ods.od.nih.gov/', { method: 'POST', body: '{"name":"NIH"}' }));
    await refusal(netFetch('https://api.ods.od.nih.gov/', { headers: { 'x-note': 'com' } }));
    expect(sent).not.toHaveBeenCalled();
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
