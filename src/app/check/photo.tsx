/**
 * Check by label photo (spec/product.md done-list 4, flow 3). Android: ask for the camera
 * (src/camera), take a photo, read its text on the phone (src/ocr, which deletes the photo), then
 * read that text into the check the photo was taken for (readLabel → src/extract) and review it.
 * When reading it would need Google's cloud, the person first sees the text and decides: send it,
 * use text search instead, or edit it on the type screen. Web: label photos need the Android app,
 * so the screen offers typing or the barcode instead.
 */
import { CameraView } from 'expo-camera';
import { useIsFocused, useRouter } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { type CameraUse, useCameraAccess } from '../../camera';
import { getCheckFlow, readLabel, type ReadOutcome, setLabelDraft } from '../../check';
import { whileSystemDialog } from '../../meds';
import { canReadPhotos, PHOTOS_NEED_ANDROID, readPhotoText } from '../../ocr';
import { useTheme } from '../../theme';
import { Banner, Button, Screen } from '../../ui';

const TITLE = 'Scan label';
const PHOTOGRAPHING: CameraUse = {
  purpose: 'photograph the ingredients on a label',
  kept: 'The photo is read on this phone and then deleted.',
  otherWay: 'type the ingredients instead',
};
const PHOTO_FAILED = "The photo couldn't be taken. Try again, or type the ingredients instead.";
const CAMERA_NOT_STARTED = "The camera couldn't start. Close other camera apps and try again, or type the ingredients instead.";
const READING = 'Reading label…';
/** Security review M2: a label photo can carry a patient's name, so its text is shown before it is sent. */
const CLOUD_QUESTION =
  "Your phone can't read this label itself. To read it in Google's cloud, Label Check will send the text below. " +
  "Check it doesn't include your name or other personal details.";
/** Enough detail for text recognition (modules/label-ai decodes at most 2560 px); no EXIF is read or added. */
const PICTURE_OPTIONS = { quality: 0.8, exif: false } as const;

const errorClass = (error: unknown) => (error instanceof Error ? error.name : typeof error);

function useBodyStyle() {
  const theme = useTheme();
  return { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
}

/** False once the component has unmounted: a late promise must not set state or navigate. */
function useMounted() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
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

type Phase =
  | { kind: 'camera' }
  | { kind: 'busy'; reading: boolean }
  | { kind: 'failed'; message: string }
  | { kind: 'consent'; text: string; checkId: number };

function CameraCheck() {
  // The permission dialog sends the app to the background; quick check's list must survive it.
  const camera = useCameraAccess(PHOTOGRAPHING, whileSystemDialog);
  const body = useBodyStyle();
  const router = useRouter();
  const typeInstead = (
    <Button label="Type ingredients instead" variant="secondary" onPress={() => router.replace('/check/type')} />
  );

  if (camera.state === 'checking') {
    return (
      <Screen title={TITLE}>
        <ActivityIndicator accessibilityLabel="Getting the camera ready" />
      </Screen>
    );
  }
  if (camera.state === 'granted') return <TakePhoto typeInstead={typeInstead} />;

  // Android lets the app ask again after one refusal; only a refusal it may not ask past needs Settings.
  const canAsk = camera.state !== 'denied-final';
  return (
    <Screen title={TITLE}>
      <Text style={body}>{camera.message}</Text>
      {camera.error !== null ? <Banner tone="notice" text={camera.error} /> : null}
      {canAsk ? (
        <Button label="Allow camera" onPress={camera.ask} />
      ) : (
        <Button label="Open settings" onPress={camera.openSettings} />
      )}
      {typeInstead}
    </Screen>
  );
}

/** The photo's text and the three ways on; nothing has been sent yet. */
function CloudConsent(props: { text: string; onSend: () => void; onTextSearch: () => void; onEdit: () => void }) {
  const theme = useTheme();
  const body = useBodyStyle();
  return (
    <Screen title={TITLE}>
      <Text style={body}>{CLOUD_QUESTION}</Text>
      <Text
        selectable
        accessibilityLabel="Text that would be sent"
        style={[
          body,
          {
            padding: theme.space.m,
            borderWidth: 1,
            borderRadius: theme.radius.control,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
          },
        ]}
      >
        {props.text}
      </Text>
      <Button label="Send to Google's cloud" onPress={props.onSend} />
      <Button label="Use text search instead (no AI)" variant="secondary" onPress={props.onTextSearch} />
      <Button label="Edit text first" variant="secondary" onPress={props.onEdit} />
    </Screen>
  );
}

function TakePhoto({ typeInstead }: { typeInstead: ReactNode }) {
  const theme = useTheme();
  const body = useBodyStyle();
  const router = useRouter();
  const camera = useRef<CameraView>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'camera' });
  const mounted = useMounted();
  // The camera runs only while this screen is in front, never under later stack screens.
  const focused = useIsFocused();
  const focusedNow = useRef(focused);
  useEffect(() => {
    focusedNow.current = focused;
  }, [focused]);

  /** Where a reading of the photo's text leads. */
  const settle = (outcome: ReadOutcome, checkId: number) => {
    if (!mounted.current) return;
    if (outcome.ok === false) return setPhase({ kind: 'failed', message: outcome.message });
    if (outcome.ok === 'needs-consent') return setPhase({ kind: 'consent', text: outcome.text, checkId });
    setPhase({ kind: 'camera' });
    // 'superseded': another check started meanwhile and this reading was dropped. Review is never
    // pushed over a screen the person has moved on to.
    if (outcome.ok === true && focusedNow.current) router.push('/check/review');
  };

  const take = async () => {
    const view = camera.current;
    if (view === null) return setPhase({ kind: 'failed', message: PHOTO_FAILED });
    // The photo belongs to the check that is current when it is taken, and to no later one.
    const checkId = getCheckFlow().id;
    setPhase({ kind: 'busy', reading: false });
    let uri: string;
    try {
      uri = (await view.takePictureAsync(PICTURE_OPTIONS)).uri;
    } catch (error) {
      console.warn('[photo] taking the photo failed:', errorClass(error));
      if (mounted.current) setPhase({ kind: 'failed', message: PHOTO_FAILED });
      return;
    }
    if (mounted.current) setPhase({ kind: 'busy', reading: true });
    // Read through src/ocr even when the person has left meanwhile: it deletes the photo.
    const photo = await readPhotoText(uri);
    if (!mounted.current) return;
    // Another check started meanwhile: its text is not read into it.
    if (getCheckFlow().id !== checkId) return setPhase({ kind: 'camera' });
    if (!photo.ok) return setPhase({ kind: 'failed', message: photo.message });
    // A photo's text asks before it goes to the cloud (readLabel's default for 'photo').
    settle(await readLabel(photo.text, 'photo', checkId), checkId);
  };

  /** The person's answer: read exactly the text they saw, sending it (`allowed`) or not (`declined`). */
  const answer = async (text: string, checkId: number, cloud: 'allowed' | 'declined') => {
    setPhase({ kind: 'busy', reading: true });
    settle(await readLabel(text, 'photo', checkId, cloud), checkId);
  };

  if (phase.kind === 'consent') {
    const { text, checkId } = phase;
    return (
      <CloudConsent
        text={text}
        onSend={() => void answer(text, checkId, 'allowed')}
        onTextSearch={() => void answer(text, checkId, 'declined')}
        onEdit={() => {
          setLabelDraft(text, checkId);
          router.replace('/check/type');
        }}
      />
    );
  }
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
        {focused ? (
          <CameraView
            ref={camera}
            style={{ flex: 1 }}
            facing="back"
            mode="picture"
            onMountError={() => setPhase({ kind: 'failed', message: CAMERA_NOT_STARTED })}
          />
        ) : null}
      </View>
      <Button
        label={phase.kind === 'busy' ? 'Taking photo…' : 'Take photo'}
        onPress={() => void take()}
        disabled={phase.kind === 'busy' || !focused}
      />
      {typeInstead}
    </Screen>
  );
}
