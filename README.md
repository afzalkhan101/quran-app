# Quran Global

Quran Global is a React Native app built with Expo SDK 58. It includes all 114 Surahs in its directory, Arabic reading with an optional translation, a Mushaf-style Arabic Focus screen, four reciters, bookmarks, and Qaida lessons.

## Clone and run

Install Node.js and npm. The clean-clone check uses Node.js 26.13.1 and npm 11.20.0. Install Expo Go with support for Expo SDK 58 on your phone.

```bash
git clone https://github.com/afzalkhan101/quran-app.git
cd quran-app
npm ci
npm start -- --lan --go
```

1. Connect the phone and computer to the same Wi-Fi network.
2. Scan the QR code shown by Expo. On iPhone, use Camera. On Android, use Expo Go.
3. Keep the terminal running while using the app. The terminal also shows the current LAN address.

`npm ci` installs the versions recorded in `package-lock.json`. No local `.env` file, API keys, or copied `node_modules` directory is required.

## What a fresh clone restores

GitHub stores the app source, Expo configuration, dependency lockfile, Surah directory, and Qaida lesson data. Expo cache and installed dependencies are recreated locally. Bookmarks, reading position, and settings live in storage on the phone. A Git clone restores the project files, while a fresh app installation starts with fresh preferences.

Before deleting a local checkout, run `git status --short --branch` and make sure there are no uncommitted changes or commits ahead of `origin/main`. Only work pushed to GitHub is available in a future clone.

## Internet and native features

The bundled Surah directory works without a catalog request. Quran text and translations come from AlQuran Cloud, and recitation audio comes from Quran.com and QuranicAudio. Reading streamed text and playing recordings require internet.

Expo Go is for testing. Use a native development or release build to test speech recognition and sustained Android background recitation. The Expo configuration enables native background audio for builds of this app.

## Troubleshooting

- If the phone cannot connect, check that both devices are on the same network and that the network allows device-to-device traffic. Restart Metro with `npm start -- --lan --go --clear` if its cache is stale.
- If Expo Go reports an SDK mismatch, use a client that supports the SDK in `package.json` or an app-specific development build.
- If GitHub asks for credentials, sign in with an account that can access the repository.
