/**
 * Android: the camera barcode scanner (expo-camera), with its permission flow. Denied → a plain
 * explanation, "Open settings" and "Type the number instead". The typed field stays available
 * under it either way (the route owns it).
 */
import { type BarcodeType, CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../theme';
import { Button } from '../ui';
import type { BarcodeScannerProps } from './scannerTypes';

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'upc_a', 'ean8', 'upc_e'];

export const CAMERA_DENIED =
  "Label Check can't use the camera, so it can't scan the barcode. You can allow the camera in your phone's settings, or type the number printed under the barcode.";

export function BarcodeScanner({ onScanned }: BarcodeScannerProps) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [typing, setTyping] = useState(false);
  // The camera reports the same code many times a second: hand on only the first.
  const handled = useRef(false);
  const body = { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };

  if (typing || permission === null) return null;

  if (!permission.granted) {
    if (permission.canAskAgain && permission.status !== 'denied') {
      return (
        <View style={{ gap: theme.space.s }}>
          <Text style={body}>Label Check needs the camera to scan the barcode. Nothing is recorded or kept.</Text>
          <Button label="Allow camera" onPress={() => void requestPermission()} />
        </View>
      );
    }
    return (
      <View style={{ gap: theme.space.s }}>
        <Text style={body}>{CAMERA_DENIED}</Text>
        <Button label="Open settings" variant="secondary" onPress={() => void Linking.openSettings()} />
        <Button label="Type the number instead" variant="secondary" onPress={() => setTyping(true)} />
      </View>
    );
  }

  return (
    <View style={[styles.frame, { borderRadius: theme.radius.card, borderColor: theme.colors.border }]}>
      <CameraView
        style={styles.fill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
        onBarcodeScanned={({ data }) => {
          if (handled.current) return;
          handled.current = true;
          onScanned(data);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 4 / 3, overflow: 'hidden', borderWidth: 1 },
  fill: { flex: 1 },
});
