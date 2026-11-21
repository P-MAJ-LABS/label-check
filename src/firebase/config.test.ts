import { CONFIG_DEFAULTS, CONFIG_KEYS, getConfig, loadConfig, parseConfig, readRemoteOnly } from './config';

describe('Remote Config defaults', () => {
  it('bundle the values spec/architecture.md names', () => {
    expect(CONFIG_KEYS).toEqual([
      'cloud_model',
      'cloud_fallback_enabled',
      'dsld_lookup_enabled',
      'disclaimer_text',
      'ondevice_max_chars',
      'rules_reviewed',
    ]);
    expect(CONFIG_DEFAULTS).toMatchObject({
      cloud_model: 'gemini-2.5-flash-lite',
      cloud_fallback_enabled: true,
      dsld_lookup_enabled: true,
      ondevice_max_chars: 6000,
      rules_reviewed: false,
    });
  });

  // spec/product.md done-list 1 and constitution 3: not medical advice, list incomplete, never
  // says safe, ask a pharmacist.
  it('bundle a disclaimer that says what the app does and does not do', () => {
    const text = CONFIG_DEFAULTS.disclaimer_text;
    expect(text).toMatch(/not medical advice/i);
    expect(text).toMatch(/not complete/i);
    expect(text).toMatch(/never tells you a product is safe/i);
    expect(text).toMatch(/ask your pharmacist/i);
    expect(text).not.toMatch(/!/);
  });
});

describe('parseConfig', () => {
  it('keeps every default when the server sends nothing', () => {
    expect(parseConfig({})).toEqual({ values: CONFIG_DEFAULTS, rejected: [] });
  });

  it('takes well-formed server values', () => {
    const { values, rejected } = parseConfig({
      cloud_model: ' gemini-next ',
      cloud_fallback_enabled: 'false',
      dsld_lookup_enabled: 'FALSE',
      disclaimer_text: 'Owner text.',
      ondevice_max_chars: '8000',
      rules_reviewed: 'true',
    });
    expect(rejected).toEqual([]);
    expect(values).toEqual({
      cloud_model: 'gemini-next',
      cloud_fallback_enabled: false,
      dsld_lookup_enabled: false,
      disclaimer_text: 'Owner text.',
      ondevice_max_chars: 8000,
      rules_reviewed: true,
    });
  });

  it('keeps the default and reports the key when a server value is malformed', () => {
    const { values, rejected } = parseConfig({
      cloud_model: '  ',
      cloud_fallback_enabled: 'yes',
      dsld_lookup_enabled: '1',
      disclaimer_text: '',
      ondevice_max_chars: '6k',
      rules_reviewed: 'maybe',
    });
    expect(values).toEqual(CONFIG_DEFAULTS);
    expect([...rejected].sort()).toEqual([...CONFIG_KEYS].sort());
  });

  it('rejects a zero, negative or fractional character limit', () => {
    for (const bad of ['0', '-5', '1.5']) {
      expect(parseConfig({ ondevice_max_chars: bad }).rejected).toEqual(['ondevice_max_chars']);
    }
  });
});

describe('readRemoteOnly', () => {
  it('asks for every declared key and keeps only server values', () => {
    const asked: string[] = [];
    const raw = readRemoteOnly((key) => {
      asked.push(key);
      return key === 'rules_reviewed' ? 'true' : undefined;
    });
    expect([...asked].sort()).toEqual([...CONFIG_KEYS].sort());
    expect(raw).toEqual({ rules_reviewed: 'true' });
  });
});

describe('loadConfig', () => {
  it('starts on defaults, then applies fetched values', async () => {
    expect(getConfig()).toEqual(CONFIG_DEFAULTS);
    const result = await loadConfig(async () => ({ raw: { rules_reviewed: 'true', ondevice_max_chars: 'x' } }));
    expect(result).toEqual({ remoteKeys: ['rules_reviewed'], rejected: ['ondevice_max_chars'] });
    expect(getConfig().rules_reviewed).toBe(true);
    expect(getConfig().ondevice_max_chars).toBe(6000);
  });

  it('reports a failed fetch instead of hiding it', async () => {
    const result = await loadConfig(async () => ({ raw: {}, fetchError: 'offline' }));
    expect(result.fetchError).toBe('offline');
    expect(getConfig()).toEqual(CONFIG_DEFAULTS);
  });
});
