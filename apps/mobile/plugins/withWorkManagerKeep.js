// R8 strips the no-argument constructor of WorkManager's generated Room database, so the release
// app crashes at startup ("NoSuchMethodException: WorkDatabase_Impl.<init>"). expo-background-task
// runs on WorkManager, so keep Room database constructors.
const { withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const MARKER = "# barpath: keep Room databases for WorkManager";
const RULES = `${MARKER}\n-keep class * extends androidx.room.RoomDatabase { <init>(); }\n`;

module.exports = function withWorkManagerKeep(config) {
  return withDangerousMod(config, [
    "android",
    (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      const rules = fs.readFileSync(file, "utf8");
      if (!rules.includes(MARKER)) fs.writeFileSync(file, `${rules.trimEnd()}\n\n${RULES}`);
      return cfg;
    },
  ]);
};
