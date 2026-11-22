/**
 * Check by label photo (spec/product.md done-list 4, flow 3). Android: ask for the camera, take a
 * photo, read its text on the phone (src/ocr, which deletes the photo), then read that text into
 * the check (readLabel → src/extract) and review it. Web: label photos need the Android app, so
 * the screen offers typing or the barcode instead.
 */
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { type ReactNode, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';

import { readLabel } from '../../check';
import { canReadPhotos, PHOTOS_NEED_ANDROID, readPhotoText } from '../../ocr';
import { useTheme } from '../../theme';
import { Banner, Button, Screen } from '../../ui';

const TITLE = 'Scan label';
const CAMERA_WHY =
  'Label Check uses the camera to photograph the ingredients on a label. The photo is read on this phone and then deleted.';
const CAMERA_OFF =
  "Camera access is off for Label Check. Turn it on in your phone's settings to photograph a label, or type the ingredients instead.";
const CAMERA_FAILED = "The photo couldn't be taken. Try again, or type the ingredients instead.";
const CAMERA_NOT_STARTED = "The camera couldn't start. Close other camera apps and try again, or type the ingredients instead.";
const SETTINGS_FAILED = "Settings couldn't be opened. Open them from your phone's home screen.";
const ASK_FAILED = "The camera permission couldn't be asked for. Try again, or type the ingredients instead.";
const READING = 'Reading label…';
/** Enough detail for text recognition (modules/label-ai decodes at most 2560 px); no EXIF is read or added. */
const PICTURE_OPTIONS = { quality: 0.8, exif: false } as const;

function useBodyStyle() {
  const theme = useTheme();
  return { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
}

export default function ScanLabelRoute() {
  return canReadPhotos ? <CameraCheck /> : <PhotoOnWeb />;
}

function PhotoOnWeb() {
  const router = useRouter();
  const body = useBodyStyle();
  return (
    <Screen title={TITLE}>
      <Text style={body}>{PHOTOS_NEED_ANDROID}</Text>
      <Button label="Type ingredients" onPress={() => router.replace('/check/type')} />
      <Button label="Scan barcode" variant="secondary" onPress={() => router.replace('/check/barcode')} />
    </Screen>
  );
}

type Phase = { kind: 'camera' } | { kind: 'busy'; reading: boolean } | { kind: 'failed'; message: string };

function CameraCheck() {
  const [permission, requestPermission] = useCameraPermissions();
  const [message, setMessage] = useState<string | null>(null);
  const body = useBodyStyle();
  const router = useRouter();
  const typeInstead = (
    <Button label="Type ingredients instead" variant="secondary" onPress={() => router.replace('/check/type')} />
  );

  if (permission === null) {
    return (
      <Screen title={TITLE}>
        <ActivityIndicator accessibilityLabel="Getting the camera ready" />
      </Screen>
    );
  }
  if (permission.granted) return <TakePhoto typeInstead={typeInstead} />;

  const undetermined = permission.status === 'undetermined';
  const ask = () => {
    setMessage(null);
    requestPermission().catch((error: unknown) => {
      console.warn('[photo] asking for the camera failed:', error instanceof Error ? error.name : typeof error);
      setMessage(ASK_FAILED);
    });
  };
  const openSettings = () => {
    setMessage(null);
    Linking.openSettings().catch((error: unknown) => {
      console.warn('[photo] opening settings failed:', error instanceof Error ? error.name : typeof error);
      setMessage(SETTINGS_FAILED);
    });
  };
  return (
    <Screen title={TITLE}>
      <Text style={body}>{undetermined ? CAMERA_WHY : CAMERA_OFF}</Text>
      {message !== null ? <Banner tone="notice" text={message} /> : null}
      {undetermined ? (
        <Button label="Allow camera" onPress={ask} />
      ) : (
        <Button label="Open settings" onPress={openSettings} />
      )}
      {typeInstead}
    </Screen>
  );
}

function TakePhoto({ typeInstead }: { typeInstead: ReactNode }) {
  const theme = useTheme();
  const body = useBodyStyle();
  const router = useRouter();
  const camera = useRef<CameraView>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'camera' });

  const take = async () => {
    const view = camera.current;
    if (view === null) return setPhase({ kind: 'failed', message: CAMERA_FAILED });
    setPhase({ kind: 'busy', reading: false });
    let uri: string;
    try {
      uri = (await view.takePictureAsync(PICTURE_OPTIONS)).uri;
    } catch (error) {
      console.warn('[photo] taking the photo failed:', error instanceof Error ? error.name : typeof error);
      return setPhase({ kind: 'failed', message: CAMERA_FAILED });
    }
    setPhase({ kind: 'busy', reading: true });
    const photo = await readPhotoText(uri);
    if (!photo.ok) return setPhase({ kind: 'failed', message: photo.message });
    const outcome = await readLabel(photo.text, 'photo');
    if (!outcome.ok) return setPhase({ kind: 'failed', message: outcome.message });
    router.push('/check/review');
  };

  if (phase.kind === 'failed') {
    return (
      <Screen title={TITLE}>
        <Banner tone="notice" text={phase.message} />
        <Button label="Retake" onPress={() => setPhase({ kind: 'camera' })} />
        {typeInstead}
      </Screen>
    );
  }
  if (phase.kind === 'busy' && phase.reading) {
    return (
      <Screen title={TITLE}>
        <ActivityIndicator color={theme.colors.accent} />
        <Text style={body} accessibilityLiveRegion="polite">
          {READING}
        </Text>
      </Screen>
    );
  }
  return (
    <Screen title={TITLE}>
      <Text style={[body, { color: theme.colors.textMuted }]}>
        Fill the frame with the ingredient list, in good light.
      </Text>
      <View style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: theme.radius.card, overflow: 'hidden' }}>
        <CameraView
          ref={camera}
          style={{ flex: 1 }}
          facing="back"
          mode="picture"
          onMountError={() => setPhase({ kind: 'failed', message: CAMERA_NOT_STARTED })}
        />
      </View>
      <Button label={phase.kind === 'busy' ? 'Taking photo…' : 'Take photo'} onPress={() => void take()} disabled={phase.kind === 'busy'} />
      {typeInstead}
    </Screen>
  );
}
