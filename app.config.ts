import { existsSync } from 'node:fs';

import type { ExpoConfig } from 'expo/config';

// google-services.json is git-ignored (constitution 8). Locally it sits at the repo root; on EAS it
// arrives as the sensitive file environment variable GOOGLE_SERVICES_JSON (a path). The key is set
// only when the file exists, so web development and the tests run without it (twin mode, bundled
// Remote Config defaults). An Android build without it stops at prebuild, where React Native
// Firebase's plugin says the path is not defined.
const googleServicesPath = process.env.GOOGLE_SERVICES_JSON ?? './google-services.json';
const googleServicesFile = existsSync(googleServicesPath) ? googleServicesPath : undefined;

// The same pins as the owner's Pocket Builder (its chunk 1 probe): the on-device AI libraries are
// built with Kotlin 2.4 metadata, and React Native Firebase must use the BoM modules/label-ai uses.
const KOTLIN_VERSION = '2.3.20';
const FIREBASE_BOM = '35.2.0';

/** Android permissions no library may add (tests/build-config.test.ts). */
export const BLOCKED_PERMISSIONS = [
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.RECORD_AUDIO',
];

const config: ExpoConfig = {
  name: 'Label Check',
  slug: 'label-check',
  owner: 'petermanrique101',
  version: '0.1.0',
  scheme: 'labelcheck',
  orientation: 'portrait',
  // Light is the default (constitution 9); dark follows the system setting.
  userInterfaceStyle: 'automatic',
  android: {
    package: 'app.labelcheck',
    ...(googleServicesFile ? { googleServicesFile } : {}),
    // The medication list never leaves the phone (constitution 1): no Android cloud backup or
    // device-to-device copy of the app's data.
    allowBackup: false,
    // The camera needs CAMERA only. These are removed from the merged manifest even when a library
    // declares them (expo-camera's audio, React Native's debug overlay, storage from older libraries).
    blockedPermissions: BLOCKED_PERMISSIONS,
  },
  web: {
    // A single-page app: the Firebase JS SDK needs a browser, so nothing renders on a server.
    output: 'single',
    bundler: 'metro',
  },
  // No extra.eas.projectId yet: the owner runs `eas init` once, which links the EAS project and
  // writes the id here (README "Build the preview APK").
  plugins: [
    'expo-router',
    '@react-native-firebase/app',
    '@react-native-firebase/app-check',
    '@react-native-firebase/auth',
    [
      'expo-camera',
      {
        cameraPermission: 'Label Check uses the camera to read supplement labels and barcodes.',
        // No microphone: the camera only takes photos and scans barcodes.
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          // firebase-ai-ondevice needs API 26.
          minSdkVersion: 26,
          // Moves the Kotlin stdlib; the compiler is pinned by withKotlinGradlePlugin below.
          kotlinVersion: KOTLIN_VERSION,
        },
      },
    ],
    ['./plugins/withKotlinGradlePlugin', KOTLIN_VERSION],
    ['./plugins/withFirebaseBom', FIREBASE_BOM],
  ],
};

export default config;
