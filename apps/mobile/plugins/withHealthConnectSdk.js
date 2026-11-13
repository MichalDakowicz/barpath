// Health Connect needs minSdk 26 (Expo's default is 24). The root project reads `ext.minSdkVersion`
// only when nothing has set it yet, so declaring it ahead of the expo-root-project plugin wins.
const { withProjectBuildGradle } = require("expo/config-plugins");

const MIN_SDK = 26;
const MARKER = "// barpath: Health Connect minSdk";

module.exports = function withHealthConnectSdk(config) {
  return withProjectBuildGradle(config, (cfg) => {
    const gradle = cfg.modResults.contents;
    if (gradle.includes(MARKER)) return cfg;
    const anchor = 'apply plugin: "expo-root-project"';
    if (!gradle.includes(anchor)) throw new Error("withHealthConnectSdk: build.gradle layout changed");
    cfg.modResults.contents = gradle.replace(anchor, `${MARKER}\next { minSdkVersion = ${MIN_SDK} }\n\n${anchor}`);
    return cfg;
  });
};
