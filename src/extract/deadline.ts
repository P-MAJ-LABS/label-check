/**
 * How long one AI step of a label reading may take, and the person's Cancel. A model that never
 * answers (a stalled download, a dropped connection the SDK does not notice) must not leave the
 * person looking at "Reading label…" for ever (constitution 6): past its deadline the step is
 * abandoned and the reading falls through to the next path, saying it took too long.
 */

/**
 * On device: a supplement label is short and the on-device model answers in a few seconds on a
 * supported phone (the twin takes 0.3 s); 20 s is several times that, and covers the status check
 * too. Cloud: a round trip plus a small JSON answer; 30 s matches the DSLD lookup's deadline
 * (src/dsld) and leaves room for a slow mobile connection.
 */
export const ON_DEVICE_DEADLINE_MS = 20_000;
export const CLOUD_DEADLINE_MS = 30_000;

/** Why a step stopped before it answered: its deadline passed, or the person cancelled the reading. */
export class StepStopped extends Error {
  override name = 'StepStopped';
  constructor(readonly why: 'timed-out' | 'cancelled') {
    super(why === 'timed-out' ? 'AI step took too long' : 'label reading cancelled');
  }
}

/**
 * Runs `task` with a signal that aborts when `ms` pass or `cancel` aborts, whichever is first, and
 * rejects with StepStopped at that moment, without waiting for the task: an SDK that honours the
 * signal stops its request (web), one that cannot (Android's native module) is simply not waited
 * for, and its late answer goes nowhere.
 */
export async function withDeadline<T>(ms: number, cancel: AbortSignal | undefined, task: (signal: AbortSignal) => Promise<T>): Promise<T> {
  if (cancel?.aborted) throw new StepStopped('cancelled');
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onCancel: (() => void) | undefined;
  const stopped = new Promise<never>((_resolve, reject) => {
    const stop = (why: StepStopped['why']) => {
      controller.abort();
      reject(new StepStopped(why));
    };
    timer = setTimeout(() => stop('timed-out'), ms);
    onCancel = () => stop('cancelled');
    cancel?.addEventListener('abort', onCancel);
  });
  try {
    return await Promise.race([task(controller.signal), stopped]);
  } finally {
    clearTimeout(timer);
    if (onCancel !== undefined) cancel?.removeEventListener('abort', onCancel);
  }
}
