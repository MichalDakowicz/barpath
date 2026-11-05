// When the JS bundle started running, for the startup log. Imported first in index.ts.
// (performance.now() on Android counts from device boot, so it can't time the app.)
export const bundleStart = Date.now();
