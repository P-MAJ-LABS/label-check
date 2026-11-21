// Pins the Firebase Android BoM that React Native Firebase uses.
//
// Why: @react-native-firebase/app 27.1.1 pins firebase-bom 35.0.2, while the on-device AI module
// (modules/label-ai, chunk 5) needs 35.2.0 (firebase-ai 18.2.0, firebase-appcheck 20.1.0), the
// combination proven in the owner's Pocket Builder. Pinning RNFB to the same BoM keeps exactly one
// version of every Firebase library in the APK. RNFB reads this override from the root project's
// ext['react-native'].versions.firebase.bom.
const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// withFirebaseBom';

module.exports = function withFirebaseBom(config, bomVersion) {
  if (!/^\d+\.\d+\.\d+$/.test(String(bomVersion))) {
    throw new Error(`withFirebaseBom: expected a version like 35.2.0, got ${bomVersion}`);
  }
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.contents.includes(MARKER)) return cfg;
    cfg.modResults.contents += `
${MARKER}
project.ext {
  set('react-native', [
    versions: [
      firebase: [ bom: "${bomVersion}" ],
    ],
  ])
}
`;
    return cfg;
  });
};
