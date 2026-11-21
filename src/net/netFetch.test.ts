import { NetError, netFetch, registerForbiddenTerms } from './index';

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

  it('still checks the raw text when the URL has a malformed escape', async () => {
    forbid('warfarin');
    await refusal(netFetch('https://example.org/%E0%A4%A?q=warfarin'));
    expect(sent).not.toHaveBeenCalled();
  });
});
