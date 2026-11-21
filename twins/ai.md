# Twin: Firebase AI Logic

Stands in for `src/ai` until the owner's Firebase project exists, and in tests and judging.
Selected by `EXPO_PUBLIC_AI_MODE=twin`. A production build refuses twin mode at startup.

## Contract (same as the real adapter)

- `status(): 'ready' | 'downloadable' | 'downloading' | 'unavailable'`
- `download(onProgress)`: resolves when done; emits progress.
- `generate({ target: 'on-device' | 'cloud', system, prompt }): { text, ranOn: 'on-device' | 'cloud' }`
  Rejects with a coded error: `ERR_ON_DEVICE_UNAVAILABLE | ERR_ON_DEVICE_REJECTED | ERR_GENERATE_FAILED | ERR_EMPTY_ANSWER`.

## Behaviour

- On-device status comes from `EXPO_PUBLIC_AI_TWIN_ON_DEVICE` (`ready` default, or `unavailable`,
  `downloadable`). Cloud availability from `EXPO_PUBLIC_AI_TWIN_CLOUD` (`ok` default, or `fail`).
  On web the same values can be overridden at runtime with the query string `?twinOnDevice=…&twinCloud=…`
  (development builds only) so a judge can switch them without rebuilding.
- `generate` answers the extraction prompt deterministically: it takes the label text section of the
  prompt, splits it on commas, semicolons and new lines, strips amounts and units ("500 mg", "1,000 IU",
  "%DV"), drops headers such as "Supplement Facts", "Other ingredients:" (keeps what follows), and
  returns `{"ingredients": [...]}` as JSON text. It reports `ranOn` equal to the target it ran on.
- It records every prompt it receives in an in-memory log (`twinLog()`), which tests use to prove no
  medication name reaches a cloud prompt.
- Latency: 300 ms on device, 800 ms cloud, so loading states are visible.
