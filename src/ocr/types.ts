/**
 * What reading a label photo gives back. A failure carries the reason (so a screen can choose its
 * buttons) and a sentence the person can act on (constitution 6), never an error code.
 */
export type PhotoTextFailure =
  /** The photo was read and held no text. */
  | 'no-text'
  /** The photo could not be opened as an image. */
  | 'unreadable'
  /** Text recognition failed on the phone. */
  | 'failed'
  /** This platform cannot read photos (the web build). */
  | 'unavailable';

export type PhotoText = { ok: true; text: string } | { ok: false; reason: PhotoTextFailure; message: string };
