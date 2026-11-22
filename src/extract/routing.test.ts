/**
 * Routing cases the twin cannot produce (an on-device failure, an unusable answer, a status that
 * throws), over a scripted adapter. ranOn always comes from the adapter's answer.
 */
import { AiError, type AiAdapter, type GenerateRequest, type GenerateResult, type ModelStatus } from '../ai';
import { extractIngredients } from './index';

jest.mock('../firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('not used')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

type Answer = GenerateResult | AiError;

function scripted(status: ModelStatus | AiError, answers: Partial<Record<GenerateRequest['target'], Answer>>) {
  const calls: GenerateRequest[] = [];
  const adapter: AiAdapter = {
    status: () => (status instanceof AiError ? Promise.reject(status) : Promise.resolve(status)),
    download: () => Promise.resolve(),
    generate: (request) => {
      calls.push(request);
      const answer = answers[request.target];
      if (answer === undefined) return Promise.reject(new Error(`unexpected ${request.target} call`));
      return answer instanceof AiError ? Promise.reject(answer) : Promise.resolve(answer);
    },
  };
  return { adapter, calls };
}

const LABEL = 'Ingredients: Fish oil, Ginkgo biloba leaf extract 60 mg, gelatin';
const json = (names: string[]) => JSON.stringify({ ingredients: names });

beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined));
afterEach(() => jest.restoreAllMocks());

describe('extractIngredients routing', () => {
  it('an on-device failure falls back to the cloud and says so', async () => {
    const { adapter, calls } = scripted('ready', {
      'on-device': new AiError('ERR_ON_DEVICE_REJECTED'),
      cloud: { text: json(['Fish oil', 'Ginkgo biloba leaf extract', 'gelatin']), ranOn: 'cloud' },
    });
    const result = await extractIngredients(LABEL, adapter);
    expect(calls.map((c) => c.target)).toEqual(['on-device', 'cloud']);
    expect(result).toEqual({
      ingredients: ['omega-3 fatty acids', 'ginkgo', 'gelatin'],
      recognised: ['omega-3 fatty acids', 'ginkgo'],
      unrecognised: ['gelatin'],
      ranOn: 'cloud',
      fallbackReason: "The on-device model couldn't read this label, so the label was read in Google's cloud.",
    });
    expect(console.warn).toHaveBeenCalledWith('Label reading: on-device failed (ERR_ON_DEVICE_REJECTED); falling back.', '');
  });

  it('an answer that is not the JSON asked for is a failure of that path', async () => {
    const { adapter } = scripted('ready', {
      'on-device': { text: 'Fish oil and ginkgo', ranOn: 'on-device' },
      cloud: { text: '```json\n{"ingredients": []}\n```', ranOn: 'cloud' },
    });
    const result = await extractIngredients(LABEL, adapter);
    expect(result.ranOn).toBe('text-search');
    expect(result.ingredients).toEqual(['omega-3 fatty acids', 'ginkgo', 'gelatin']);
    expect(result.fallbackReason).toBe(
      "The on-device model's answer couldn't be used, and the answer from Google's cloud couldn't be used, " +
        'so the ingredients were found by text search (no AI).',
    );
  });

  it('names the model never forces into the vocabulary stay as written', async () => {
    const { adapter } = scripted('ready', {
      'on-device': { text: json(['Ashwagandha root', 'St Johns Wort', 'ashwagandha ROOT']), ranOn: 'on-device' },
    });
    const result = await extractIngredients('Ashwagandha root 300 mg, St Johns Wort', adapter);
    expect(result).toMatchObject({
      ingredients: ['Ashwagandha root', "st. john's wort"],
      recognised: ["st. john's wort"],
      unrecognised: ['Ashwagandha root'],
      ranOn: 'on-device',
      fallbackReason: null,
    });
  });

  it('a status that cannot be read skips on-device with a reason', async () => {
    const { adapter, calls } = scripted(new AiError('ERR_STATUS_FAILED'), {
      cloud: { text: json(['Fish oil']), ranOn: 'cloud' },
    });
    const result = await extractIngredients(LABEL, adapter);
    expect(calls.map((c) => c.target)).toEqual(['cloud']);
    expect(result.fallbackReason).toBe(
      "The app couldn't tell whether the on-device model is ready, so the label was read in Google's cloud.",
    );
  });

  it('Firebase off: one plain reason, text search', async () => {
    const { adapter } = scripted('unavailable', { cloud: new AiError('ERR_FIREBASE_OFF') });
    const result = await extractIngredients(LABEL, adapter);
    expect(result.ranOn).toBe('text-search');
    expect(result.fallbackReason).toBe(
      "The on-device model isn't available on this phone, and this copy of the app isn't connected to Google's AI " +
        'service, so the ingredients were found by text search (no AI).',
    );
  });
});
