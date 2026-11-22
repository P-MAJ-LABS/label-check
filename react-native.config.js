/**
 * React Native CLI autolinking overrides, read by Expo's autolinking at prebuild.
 *
 * @react-native-firebase/analytics is installed only because @react-native-firebase/remote-config
 * names it as a peer dependency; neither remote-config's JS nor its Android code uses it. Linked, it
 * would put the Google Analytics SDK into the APK, and the app sends no analytics events
 * (constitution 1). So it is not linked on Android. firebase.json also turns its collection off,
 * in case it is ever linked again. Pinned by tests/build-config.test.ts.
 */
module.exports = {
  dependencies: {
    '@react-native-firebase/analytics': {
      platforms: { android: null, ios: null },
    },
  },
};
