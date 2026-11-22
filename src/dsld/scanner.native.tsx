/**
 * Android: the camera barcode scanner (expo-camera), with its permission flow. The typed field
 * stays available under it either way (the route owns it).
 *
 * - The camera runs only while the screen is focused: a screen further up the stack never has a
 *   live scanner under it that could start a lookup while the person is elsewhere.
 * - The permission flow is src/camera's `useCameraAccess`: not yet asked, or denied but askable
 *   again → "Allow camera" (asks again) and "Type the number instead". Denied for good → a plain
 *   explanation, "Open settings" and "Type the number instead". Coming back to the app (from
 *   Settings) re-reads the permission; a failed ask or Settings is a sentence.
 */
import { type BarcodeType, CameraView } from 'expo-camera';
import { useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { type CameraUse, useCameraAccess } from '../camera';
import { useTheme } from '../theme';
import { Banner, Button } from '../ui';
import type { Symbology } from './barcode';
import type { BarcodeScannerProps } from './scannerTypes';

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'upc_a', 'ean8', 'upc_e'];

const SCANNING: CameraUse = {
  purpose: 'scan the barcode',
  kept: 'Nothing is recorded or kept.',
  otherWay: 'type the number printed under the barcode',
};

const symbologyOf = (type: string): Symbology => (type === 'upc_e' ? 'upc_e' : type === 'ean8' ? 'ean8' : 'other');

export function BarcodeScanner({ onScanned, aroundSystemDialog }: BarcodeScannerProps) {
  const theme = useTheme();
  const camera = useCameraAccess(SCANNING, aroundSystemDialog);
  const [typing, setTyping] = useState(false);
  const focused = useIsFocused();
  // Read by the scan handler: a scan event arriving while the screen is not focused is dropped.
  const focusedNow = useRef(false);
  // The camera reports the same code many times a second: hand on only the first per focus.
  const handled = useRef(false);
  useFocusEffect(
    useCallback(() => {
      focusedNow.current = true;
      handled.current = false;
      return () => {
        focusedNow.current = false;
      };
    }, []),
  );

  const body = { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
  const typeInstead = <Button label="Type the number instead" variant="secondary" onPress={() => setTyping(true)} />;

  if (typing || camera.state === 'checking') return null;

  if (camera.state !== 'granted') {
    const askable = camera.state !== 'denied-final';
    return (
      <View style={{ gap: theme.space.s }}>
        <Text style={body}>{camera.message}</Text>
        {camera.error !== null ? <Banner tone="notice" text={camera.error} /> : null}
        {askable ? (
          <Button label="Allow camera" onPress={camera.ask} />
        ) : (
          <Button label="Open settings" variant="secondary" onPress={camera.openSettings} />
        )}
        {typeInstead}
      </View>
    );
  }

  if (!focused) return null;

  return (
    <View style={[styles.frame, { borderRadius: theme.radius.card, borderColor: theme.colors.border }]}>
      <CameraView
        style={styles.fill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
        onBarcodeScanned={({ data, type }) => {
          if (handled.current || !focusedNow.current) return;
          handled.current = true;
          onScanned(data, symbologyOf(type));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 4 / 3, overflow: 'hidden', borderWidth: 1 },
  fill: { flex: 1 },
});
