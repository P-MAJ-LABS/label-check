/**
 * The camera permission for every screen that uses the camera (label photo, barcode scanner):
 * where it stands, asking for it, opening Settings when only Settings can change it, and reading
 * it again when the person comes back to the app. Every promise is handled: a failure is logged
 * with its error class and becomes a sentence the screen shows (constitution 6).
 */
import { useCameraPermissions } from 'expo-camera';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { askFailed, cameraOff, cameraWhy, type CameraUse, SETTINGS_FAILED } from './wording';

/**
 * - `checking`: not read yet.
 * - `undetermined`: never asked. `denied-askable`: refused, and Android lets the app ask again.
 * - `denied-final`: refused for good; only the phone's settings can turn it on.
 * - `granted`: the camera may run.
 */
export type CameraAccessState = 'checking' | 'undetermined' | 'denied-askable' | 'denied-final' | 'granted';

/**
 * Runs the permission request, a system dialog that sends the app to the background. Routes pass
 * src/meds `whileSystemDialog`, so quick check's list survives the pause; this module never
 * imports the medication module.
 */
export type AroundSystemDialog = (dialog: () => Promise<unknown>) => Promise<unknown>;

export type CameraAccess = {
  state: CameraAccessState;
  /** Why the app asks (`undetermined`, `denied-askable`), or that it is off (`denied-final`); null otherwise. */
  message: string | null;
  /** The last ask or Settings failure as a sentence; cleared by the next try. */
  error: string | null;
  ask: () => void;
  openSettings: () => void;
};

type Permission = ReturnType<typeof useCameraPermissions>[0];

function stateOf(permission: Permission): CameraAccessState {
  if (permission === null) return 'checking';
  if (permission.granted) return 'granted';
  if (permission.status === 'undetermined') return 'undetermined';
  return permission.canAskAgain ? 'denied-askable' : 'denied-final';
}

const errorClass = (error: unknown) => (error instanceof Error ? error.name : typeof error);

export function useCameraAccess(use: CameraUse, aroundSystemDialog: AroundSystemDialog): CameraAccess {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [error, setError] = useState<string | null>(null);
  // False once the screen has gone: a late failure must not set state.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // expo-camera reads the permission on mount only: read it again when the person returns (from Settings).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      getPermission().catch((reason: unknown) =>
        console.warn('[camera] reading the camera permission failed:', errorClass(reason)),
      );
    });
    return () => subscription.remove();
  }, [getPermission]);

  const fail = useCallback((what: string, reason: unknown, sentence: string) => {
    console.warn(`[camera] ${what} failed:`, errorClass(reason));
    if (mounted.current) setError(sentence);
  }, []);

  const ask = useCallback(() => {
    setError(null);
    aroundSystemDialog(() => requestPermission()).catch((reason: unknown) =>
      fail('asking for the camera', reason, askFailed(use)),
    );
  }, [aroundSystemDialog, requestPermission, fail, use]);

  const openSettings = useCallback(() => {
    setError(null);
    Linking.openSettings().catch((reason: unknown) => fail('opening settings', reason, SETTINGS_FAILED));
  }, [fail]);

  const state = stateOf(permission);
  const message =
    state === 'undetermined' || state === 'denied-askable' ? cameraWhy(use) : state === 'denied-final' ? cameraOff(use) : null;
  return { state, message, error, ask, openSettings };
}
