// Signs release builds with the Barpath upload key when the machine has it. The keystore and its
// passwords live outside the repo, as BARPATH_UPLOAD_* Gradle properties (~/.gradle/gradle.properties).
// Without them, release builds fall back to the debug key so the project still builds anywhere.
const { withAppBuildGradle } = require("expo/config-plugins");

const RELEASE_CONFIG = `
        release {
            if (project.hasProperty('BARPATH_UPLOAD_STORE_FILE')) {
                storeFile file(BARPATH_UPLOAD_STORE_FILE)
                storePassword BARPATH_UPLOAD_STORE_PASSWORD
                keyAlias BARPATH_UPLOAD_KEY_ALIAS
                keyPassword BARPATH_UPLOAD_KEY_PASSWORD
            }
        }`;

module.exports = function withUploadSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents;
    if (gradle.includes("BARPATH_UPLOAD_STORE_FILE")) return cfg;

    gradle = gradle.replace(/signingConfigs \{\n/, (m) => m + RELEASE_CONFIG.slice(1) + "\n");
    // Only the release build type's signingConfig line; debug keeps the debug key.
    gradle = gradle.replace(
      /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
      "$1signingConfig project.hasProperty('BARPATH_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
    );
    if (!gradle.includes("signingConfigs.release :")) throw new Error("withUploadSigning: build.gradle layout changed");
    cfg.modResults.contents = gradle;
    return cfg;
  });
};
