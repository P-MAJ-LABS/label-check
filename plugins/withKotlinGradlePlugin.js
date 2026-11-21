// Pins the Kotlin Gradle plugin version in android/build.gradle (the owner's Pocket Builder finding).
//
// Why: firebase-ai-ondevice 16.0.0-beta08 depends on ML Kit genai-prompt 1.0.0-beta5 and
// genai-schema 1.0.0-alpha2, which are built with Kotlin 2.4 (kotlin-stdlib 2.4.0). The Kotlin
// compiler that React Native 0.85 / Expo SDK 56 brings (2.1.20) can only read metadata up to 2.2,
// so every Kotlin module fails with "compiled with an incompatible version of Kotlin".
// expo-build-properties' kotlinVersion only moves the stdlib, not the compiler, so the classpath
// line is pinned here. 2.3.20 is the newest version that Expo's `pika` compiler plugin is
// published for (io.github.lukmccall.pika:pika-compiler:0.3.2-2.3.20).
const { withProjectBuildGradle } = require('expo/config-plugins');

module.exports = function withKotlinGradlePlugin(config, version) {
  return withProjectBuildGradle(config, (cfg) => {
    const before = "classpath('org.jetbrains.kotlin:kotlin-gradle-plugin')";
    const after = `classpath('org.jetbrains.kotlin:kotlin-gradle-plugin:${version}')`;
    if (cfg.modResults.contents.includes(after)) return cfg;
    if (!cfg.modResults.contents.includes(before)) {
      throw new Error(`withKotlinGradlePlugin: expected line not found in android/build.gradle: ${before}`);
    }
    cfg.modResults.contents = cfg.modResults.contents.replace(before, after);
    return cfg;
  });
};
