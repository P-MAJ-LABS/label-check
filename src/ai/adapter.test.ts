import { BLOCK_ALL_REQUESTS, registerForbiddenTerms } from '../net';
import { createAdapter } from './adapter';
import { AiError } from './errors';
import type { AiBackend, GenerateRequest, GenerateResult } from './types';

function backendAnswering(answer: () => Promise<GenerateResult>) {
  const call = jest.fn((_request: GenerateRequest) => answer());
  const backend: AiBackend = {
    status: jest.fn(() => Promise.reject(Object.assign(new Error('boom'), { code: 'ERR_STATUS_FAILED' }))),
    download: jest.fn(() => Promise.reject(new Error('disk full'))),
    call,
  };
  return { backend, call };
}

const request: GenerateRequest = { target: 'cloud', system: 'List ingredients. phytonadione', prompt: 'Vitamin K 120 mcg' };

async function rejection(promise: Promise<unknown>): Promise<AiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AiError) return error;
    throw error;
  }
  throw new Error('expected a rejection');
}

let off: (() => void) | undefined;
afterEach(() => off?.());

describe('createAdapter', () => {
  it('passes an answer through with the reported source', async () => {
    const { backend } = backendAnswering(() => Promise.resolve({ text: '{"ingredients":["a"]}', ranOn: 'cloud' }));
    await expect(createAdapter(backend).generate(request)).resolves.toEqual({ text: '{"ingredients":["a"]}', ranOn: 'cloud' });
  });

  it('refuses a prompt holding a registered medication name before the backend sees it', async () => {
    off = registerForbiddenTerms(() => ['Warfarin']);
    const { backend, call } = backendAnswering(() => Promise.resolve({ text: 'x', ranOn: 'cloud' }));
    const error = await rejection(createAdapter(backend).generate({ ...request, prompt: 'Do not take with WARFARIN.' }));
    expect(error.code).toBe('ERR_PROMPT_REFUSED');
    expect(error.message).not.toMatch(/warfarin/i);
    expect(call).not.toHaveBeenCalled();
  });

  it('searches the system instruction too', async () => {
    off = registerForbiddenTerms(() => ['phytonadione']);
    const { backend, call } = backendAnswering(() => Promise.resolve({ text: 'x', ranOn: 'cloud' }));
    const error = await rejection(createAdapter(backend).generate(request));
    expect(error.code).toBe('ERR_PROMPT_REFUSED');
    expect(call).not.toHaveBeenCalled();
  });

  it('catches a name broken across lines or spaced oddly in the label text', async () => {
    off = registerForbiddenTerms(() => ['Folic Acid', 'warfarin']);
    const { backend, call } = backendAnswering(() => Promise.resolve({ text: 'x', ranOn: 'cloud' }));
    for (const prompt of ['folic\nacid 400 mcg', 'folic   acid', 'War-\nfarin', 'warfarín']) {
      expect((await rejection(createAdapter(backend).generate({ ...request, system: 'List.', prompt }))).code).toBe(
        'ERR_PROMPT_REFUSED',
      );
    }
    expect(call).not.toHaveBeenCalled();
  });

  it('says the saved list could not be read, not that the label named a medication, while storage is unreadable', async () => {
    off = registerForbiddenTerms(() => BLOCK_ALL_REQUESTS);
    const { backend, call } = backendAnswering(() => Promise.resolve({ text: 'x', ranOn: 'cloud' }));
    const error = await rejection(createAdapter(backend).generate(request));
    expect(error.code).toBe('ERR_MEDS_UNREADABLE');
    expect(error.message).toMatch(/saved medications can't be read/);
    expect(error.message).not.toMatch(/label text includes/);
    expect(call).not.toHaveBeenCalled();
  });

  it('does not refuse a prompt that holds a saved name only inside a longer word', async () => {
    off = registerForbiddenTerms(() => ['Ery', 'iron']);
    const { backend, call } = backendAnswering(() => Promise.resolve({ text: 'x', ranOn: 'cloud' }));
    await createAdapter(backend).generate({ ...request, system: 'List every ingredient.', prompt: 'Ironwood bark' });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('passes the caller signal to the backend', async () => {
    const { backend, call } = backendAnswering(() => Promise.resolve({ text: 'x', ranOn: 'cloud' }));
    const { signal } = new AbortController();
    await createAdapter(backend).generate({ ...request, signal });
    expect(call.mock.calls[0]?.[0].signal).toBe(signal);
  });

  it('does not use an answer from somewhere other than the target', async () => {
    const { backend } = backendAnswering(() => Promise.resolve({ text: 'x', ranOn: 'cloud' }));
    const error = await rejection(createAdapter(backend).generate({ ...request, target: 'on-device' }));
    expect(error.code).toBe('ERR_WRONG_TARGET');
  });

  it('treats a blank answer as a failure', async () => {
    const { backend } = backendAnswering(() => Promise.resolve({ text: '  ', ranOn: 'cloud' }));
    expect((await rejection(createAdapter(backend).generate(request))).code).toBe('ERR_EMPTY_ANSWER');
  });

  it('maps coded and uncoded backend errors to AiErrors with plain messages', async () => {
    const coded = backendAnswering(() => Promise.reject(Object.assign(new Error('nano busy'), { code: 'ERR_ON_DEVICE_REJECTED' })));
    const error = await rejection(createAdapter(coded.backend).generate(request));
    expect(error).toMatchObject({ code: 'ERR_ON_DEVICE_REJECTED', detail: 'ERR_ON_DEVICE_REJECTED: nano busy' });
    expect(error.message).toBe("The on-device model couldn't read this label.");

    const plain = backendAnswering(() => Promise.reject(new Error('socket hang up')));
    expect(await rejection(createAdapter(plain.backend).generate(request))).toMatchObject({
      code: 'ERR_GENERATE_FAILED',
      detail: 'socket hang up',
    });
    expect((await rejection(createAdapter(plain.backend).status())).code).toBe('ERR_STATUS_FAILED');
    expect((await rejection(createAdapter(plain.backend).download())).code).toBe('ERR_DOWNLOAD_FAILED');
  });
});
