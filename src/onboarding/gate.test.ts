import { ACKNOWLEDGED_KEY, createAcknowledgementStore } from './gate';
import type { AcknowledgementStorage } from './storageTypes';
import { openAcknowledgementStorage as openWebStorage } from './storage.web';

/** Key-value storage in a Map, so a "relaunch" can reopen the same data. */
function memory(data = new Map<string, string>()): AcknowledgementStorage & { data: Map<string, string> } {
  return { data, read: (key) => data.get(key) ?? null, write: (key, value) => void data.set(key, value) };
}

const NOW = () => new Date('2026-11-21T10:00:00.000Z');

describe('acknowledgement store', () => {
  afterEach(() => jest.restoreAllMocks());

  it('starts unacknowledged, records the time once acknowledged, notifies, and a reopened store reads it back', () => {
    const storage = memory();
    const store = createAcknowledgementStore(storage, NOW);
    const listener = jest.fn();
    store.subscribe(listener);
    expect(store.isAcknowledged()).toBe(false);

    expect(store.acknowledge()).toBe(true);
    expect(store.isAcknowledged()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(storage.data.get(ACKNOWLEDGED_KEY)).toBe('2026-11-21T10:00:00.000Z');

    expect(createAcknowledgementStore(memory(storage.data)).isAcknowledged()).toBe(true);
  });

  it('stops notifying after unsubscribe', () => {
    const store = createAcknowledgementStore(memory(), NOW);
    const listener = jest.fn();
    store.subscribe(listener)();
    store.acknowledge();
    expect(listener).not.toHaveBeenCalled();
  });

  it('shows the disclaimer when the storage cannot be read, and says why in the log', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const store = createAcknowledgementStore({
      read: () => {
        throw new Error('disk I/O error');
      },
      write: () => {},
    });
    expect(store.isAcknowledged()).toBe(false);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('could not read'), expect.any(Error));
  });

  it('opens the app for this session when the write fails, and logs it', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const store = createAcknowledgementStore({
      read: () => null,
      write: () => {
        throw new Error('disk full');
      },
    });
    expect(store.acknowledge()).toBe(false);
    expect(store.isAcknowledged()).toBe(true);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('could not save'), expect.any(Error));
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
