import type { CapacitorConfig } from '@capacitor/cli';

// The installed iOS and Android app (#236). The web build in dist/ is bundled
// inside the app, not loaded from convolab.us, so it runs offline-first and
// passes Apple's "not just a website" check (guideline 4.2). The bundle talks
// to the API at VITE_API_URL; build it with `pnpm app:build`, never plain
// `pnpm build`, or it will try to call the app's own local origin.
//
// appId is permanent once the first build is uploaded to either store.
// edu.harvard.ethics.convolab mirrors Harvard's host naming, as suggested by
// HUIT (David LaPorte, 10 Nov 2026).
const config: CapacitorConfig = {
  appId: 'edu.harvard.ethics.convolab',
  appName: 'ConvoLab',
  webDir: 'dist',
  // Native plugins that `cap sync` (part of `pnpm app:build`) wires into
  // ios/ and android/ (see docs/app-check-setup.md). Any other native plugin
  // must be listed here too, or `cap sync` leaves it out: '@capacitor/share'
  // from PR #280 (#249) as soon as both are on main, and whatever #237 adds.
  includePlugins: ['@capacitor-firebase/app-check'],
  experimental: {
    ios: {
      spm: {
        // The plugin's own advice for Swift Package Manager builds, to avoid a
        // package identity clash with firebase-ios-sdk.
        packageOptions: {
          '@capacitor-firebase/app-check': { symlink: true },
        },
      },
    },
  },
};

export default config;
