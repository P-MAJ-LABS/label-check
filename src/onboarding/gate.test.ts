import { ACKNOWLEDGED_KEY, createAcknowledgementStore, type DisclaimerSource, disclaimerVersion } from './gate';
import type { AcknowledgementStorage } from './storageTypes';
import { openAcknowledgementStorage as openWebStorage } from './storage.web';

// The default disclaimer source reads src/firebase's Remote Config; its platform file needs a
// native Firebase app, and these tests pass their own source.
jest.mock('../firebase/firebase', () => ({}));

/** Key-value storage in a Map, so a "relaunch" can reopen the same data. */
function memory(data = new Map<string, string>()): AcknowledgementStorage & { data: Map<string, string> } {
  return { data, read: (key) => data.get(key) ?? null, write: (key, value) => void data.set(key, value) };
}

const NOW = () => new Date('2026-11-21T10:00:00.000Z');
const TEXT_A = 'It is not medical advice.';
const TEXT_B = 'It is not medical advice. Ask your pharmacist.';

/** A disclaimer whose text and settled state the test sets, notifying like Remote Config does. */
function disclaimer(text: string, settled = true): DisclaimerSource & { set(text: string, settled?: boolean): void } {
  const listeners = new Set<() => void>();
  let state = { text, settled };
  return {
    text: () => state.text,
    settled: () => state.settled,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set: (next, nextSettled = true) => {
      state = { text: next, settled: nextSettled };
      listeners.forEach((listener) => listener());
    },
  };
}
const options = (text = TEXT_A) => ({ disclaimer: disclaimer(text), now: NOW });

describe('acknowledgement store', () => {
  afterEach(() => jest.restoreAllMocks());

  it('starts unacknowledged, records the shown version and time, notifies, and a reopened store reads it back', () => {
    const storage = memory();
    const store = createAcknowledgementStore(storage, options());
    const listener = jest.fn();
    store.subscribe(listener);
    expect(store.isAcknowledged()).toBe(false);

    expect(store.acknowledge(TEXT_A)).toBe(true);
    expect(store.isAcknowledged()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(storage.data.get(ACKNOWLEDGED_KEY)).toBe(`${disclaimerVersion(TEXT_A)} 2026-11-21T10:00:00.000Z`);

    expect(createAcknowledgementStore(memory(storage.data), options()).isAcknowledged()).toBe(true);
  });

  it('stops notifying after unsubscribe', () => {
    const source = disclaimer(TEXT_A);
    const store = createAcknowledgementStore(memory(), { disclaimer: source, now: NOW });
    const listener = jest.fn();
    store.subscribe(listener)();
    store.acknowledge(TEXT_A);
    source.set(TEXT_B);
    expect(listener).not.toHaveBeenCalled();
  });

  it('shows the disclaimer when the storage cannot be read, and says why in the log', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const store = createAcknowledgementStore(
      {
        read: () => {
          throw new Error('disk I/O error');
        },
        write: () => {},
      },
      options(),
    );
    expect(store.isAcknowledged()).toBe(false);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('could not read'), expect.any(Error));
  });

  it('opens the app for this session when the write fails, and logs it', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const store = createAcknowledgementStore(
      {
        read: () => null,
        write: () => {
          throw new Error('disk full');
        },
      },
      options(),
    );
    expect(store.acknowledge(TEXT_A)).toBe(false);
    expect(store.isAcknowledged()).toBe(true);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('could not save'), expect.any(Error));
  });
});

describe('acknowledgement tied to the disclaimer version', () => {
  it('gives a short version that changes when the text does', () => {
    expect(disclaimerVersion(TEXT_A)).toMatch(/^[0-9a-f]{8}$/);
    expect(disclaimerVersion(TEXT_A)).toBe(disclaimerVersion(`${TEXT_A}`));
    expect(disclaimerVersion(TEXT_B)).not.toBe(disclaimerVersion(TEXT_A));
    expect(disclaimerVersion(`${TEXT_A} `)).not.toBe(disclaimerVersion(TEXT_A));
  });

  it('asks again, once, when the disclaimer in effect changes, and notifies the gate', () => {
    const storage = memory();
    const source = disclaimer(TEXT_A);
    const store = createAcknowledgementStore(storage, { disclaimer: source, now: NOW });
    const listener = jest.fn();
    store.subscribe(listener);
    store.acknowledge(TEXT_A);

    source.set(TEXT_B);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.isAcknowledged()).toBe(false);
    // A relaunch with the new text in effect asks again too.
    expect(createAcknowledgementStore(memory(storage.data), options(TEXT_B)).isAcknowledged()).toBe(false);

    store.acknowledge(TEXT_B);
    expect(store.isAcknowledged()).toBe(true);
    expect(createAcknowledgementStore(memory(storage.data), options(TEXT_B)).isAcknowledged()).toBe(true);
  });

  it('records the text that was shown, not a newer one that arrived meanwhile', () => {
    const source = disclaimer(TEXT_B);
    const store = createAcknowledgementStore(memory(), { disclaimer: source, now: NOW });
    store.acknowledge(TEXT_A);
    expect(store.isAcknowledged()).toBe(false);
  });

  it('keeps an earlier acknowledgement while the text in effect may still change, and decides once it is settled', () => {
    const storage = memory(new Map([[ACKNOWLEDGED_KEY, `${disclaimerVersion(TEXT_A)} 2026-11-20T10:00:00.000Z`]]));
    const source = disclaimer(TEXT_B, false);
    const store = createAcknowledgementStore(storage, { disclaimer: source, now: NOW });
    expect(store.isAcknowledged()).toBe(true);
    source.set(TEXT_A);
    expect(store.isAcknowledged()).toBe(true);
    source.set(TEXT_B);
    expect(store.isAcknowledged()).toBe(false);
  });

  it('never counts an unsettled text as acknowledged when nothing is stored', () => {
    const store = createAcknowledgementStore(memory(), { disclaimer: disclaimer(TEXT_A, false), now: NOW });
    expect(store.isAcknowledged()).toBe(false);
  });

  it('treats a stored time without a version as an older disclaimer', () => {
    const storage = memory(new Map([[ACKNOWLEDGED_KEY, '2026-11-21T10:00:00.000Z']]));
    expect(createAcknowledgementStore(storage, options()).isAcknowledged()).toBe(false);
  });
});

describe('web acknowledgement storage', () => {
  it('reads and writes the given localStorage', () => {
    const data = new Map<string, string>();
    const local: Storage = {
      length: 0,
      clear: () => {},
      key: () => null,
      removeItem: () => {},
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
    };
    const storage = openWebStorage(local);
    expect(storage.read(ACKNOWLEDGED_KEY)).toBeNull();
    storage.write(ACKNOWLEDGED_KEY, 'x');
    expect(data.get(ACKNOWLEDGED_KEY)).toBe('x');
    expect(storage.read(ACKNOWLEDGED_KEY)).toBe('x');
  });
});
