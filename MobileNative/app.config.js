// Native settings. The android/ and ios/ folders are generated from this file by scripts/build.sh; never edit them by hand.
const server = process.env.EXPO_PUBLIC_SERVER || 'https://m.trecx.us';
const night = '#151a3b';
// From the Firebase console, for alerts (docs/ALERTS.md). Without it the app builds and plays, with no alerts.
const firebase = require('fs').existsSync(`${__dirname}/google-services.json`) ? { googleServicesFile: './google-services.json' } : {};
module.exports = {
  name: 'M Rummy Trial',
  slug: 'm-rummy-trial',
  version: '0.1.0',
  orientation: 'default',
  icon: './assets/icon.png',
  backgroundColor: night,
  // A separate ID, so the trial installs beside the current app and the two can be compared on one phone.
  android: {
    package: 'com.mastergrok.mrummy.trial', ...firebase,
    adaptiveIcon: { backgroundColor: '#173e33', foregroundImage: './assets/icon-foreground.png' },
    allowBackup: false,
    // Voice chat. The phone asks the player the first time they join a call.
    permissions: ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS'],
    blockedPermissions: ['android.permission.RECEIVE_BOOT_COMPLETED', 'android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.CAMERA', 'android.permission.READ_MEDIA_IMAGES', 'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK'],
  },
  ios: { bundleIdentifier: 'com.mastergrok.mrummy.trial', supportsTablet: true, infoPlist: { NSMicrophoneUsageDescription: 'M Rummy uses the microphone so you can talk to the players at your table.' }, config: { usesNonExemptEncryption: false } },
  plugins: [
    'expo-font', 'expo-screen-orientation',
    ['expo-notifications', { icon: './assets/alert-icon.png', color: '#0e6b50' }],
    ['expo-audio', { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false }],
    ['expo-splash-screen', { backgroundColor: night, image: './assets/splash-club.png', imageWidth: 120 }],
    // Legacy packaging compresses the native code: an 18 MB download instead of 38 MB.
    // Plain http is only ever allowed when building against a practice server on this computer.
    ['expo-build-properties', { android: { useLegacyPackaging: true, usesCleartextTraffic: server.startsWith('http://') } }],
  ],
};
