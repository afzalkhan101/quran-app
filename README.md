# Quran Global — React Native / Expo

A native mobile implementation of the uploaded **Quran Global** HTML prototype. The visual direction is retained: deep Islamic green, warm ivory surfaces, gold accents, rounded cards, Arabic typography, and a compact bottom navigation.

## Features
- Home dashboard and continue-reading shortcut
- Surah directory (all 114 Surahs from AlQuran Cloud; fallback list if offline)
- Arabic Quran text with selected translation (English, Bangla, Urdu, Hindi editions where available)
- Ayah bookmarks persisted on device
- Mishary Alafasy Surah audio streaming
- Quran for Your Life topic cards
- Light/dark mode, interface language and Arabic font size
- Support/donation preview (payment is intentionally not connected)

## APIs
- Quran text and translations: [AlQuran Cloud API](https://alquran.cloud/api)
- Quran recitation audio: [AlQuran Cloud CDN](https://alquran.cloud/cdn)

No API key is required for these public endpoints. Quran translation and recitation rights remain with their respective translators and reciters. Review provider terms before commercial distribution.

## Run on MacBook M1 (wirelessly)
1. Install Node.js LTS and VS Code.
2. Extract the ZIP.
3. In Terminal, enter the extracted project folder:
   ```bash
   cd ~/Downloads/QuranGlobal_ReactNative
   ```
   Adjust the path if you extracted it elsewhere.
4. Install dependencies:
   ```bash
   npm install
   npx expo install --fix
   npx expo-doctor
   ```
5. Start Expo:
   ```bash
   npx expo start --tunnel
   ```
6. Install **Expo Go** on your Android phone or iPhone.
7. Scan the QR code. Keep the Mac terminal running while testing.

For same Wi-Fi, use `npx expo start --lan` instead of tunnel.

## Important implementation notes
- This project targets the Expo SDK version listed in `package.json`. If your installed Expo tooling reports a newer SDK, create a fresh project with `npx create-expo-app@latest` and copy `App.js`, `app.json`, and `package.json` into it, then run `npx expo install` for the packages.
- The donation screen is a preview only. It does not collect payments. To accept real donations, integrate a verified payment gateway through a secure backend.
- The Life topic verse descriptions are paraphrases, not full Quran translations. Open the linked Quran verse and trusted tafsir for full context.
- Offline Quran text is not bundled; the Surah list has a small fallback, while reading and audio require internet.

## Troubleshooting
```bash
npx expo start --clear
npx expo-doctor
npx expo install --fix
```
If Expo Go reports an SDK mismatch, use the SDK version supported by your installed Expo Go or create a fresh Expo project and migrate the source files.
