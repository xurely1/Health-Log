# HealthLog by Suto — React Native Android App

**Stack:** React Native + Expo SDK 59 + TypeScript  
**Android application ID:** `com.sutohealth.healthlog`  
**Target Android API:** Expo SDK 59 targets Android API 37 (verify again before Play submission).

This project replaces the earlier Kotlin/Jetpack Compose starter. It carries the visual system from the uploaded HealthLog Lovable reference into a React Native app:

- Warm ivory background `#F6F7F1`
- Forest green primary `#1D4B39`
- Terracotta accent `#BB6F54`
- Soft green surfaces `#DEF1E1`
- Rounded near-white cards and restrained borders
- HealthLog wordmark and app icon

## Current build scope

The app currently includes an interactive design/demo shell with:

- Welcome and sign-in entry screen
- Home dashboard and weekly chart
- Wellness check-in interactions
- Medication list, add-medication sheet and taken/skipped actions
- Patient consultation preview
- Profile and a clearly labelled patient-role preview switch
- Mobile bottom navigation

## Important: demo, not production patient software

This first React Native build is for design review and Android device testing. It uses sample records and in-memory screen state. It does **not** yet connect to MSG91, a production backend, SutoHealth patient records, cloud storage, native reminders or real authentication. The sign-in CTA intentionally does not fake OTP success.

Do not enter real patient information or use the demo consultation/prescription content as clinical records.

Before production use, implement and security-test:

1. A server-side authentication flow that calls MSG91 without exposing MSG91 secrets in the app.
2. A production API/backend and persistent data store.
3. Patient identity verification and clinical-record linking controlled by authorised staff.
4. Per-user authorisation and server-side access checks for consultations, prescriptions and documents.
5. Private document storage, consent, data export/deletion and audit logging.
6. Native medication reminder scheduling and notification permission flows.
7. Privacy policy, terms, Health Apps declaration and Play Console Data Safety responses.

## Requirements for local Android development

- macOS 12 or newer (depending on the current Android Studio release), Windows or Linux supported by Android Studio.
- Node.js `22.13.x` or newer.
- Android Studio with Android SDK Platform 37, Android SDK Build Tools, Platform Tools and JDK 17 (use Android Studio's recommended embedded JDK).
- An Android emulator or Android phone with USB debugging enabled.

Expo SDK 59 is documented with React Native 0.89, React 19.3 and Node.js 22.13 minimum. It targets Android API 37. Check the Expo SDK reference if upgrading versions.

## Open and run on Android

1. Extract this ZIP.
2. Open the `HealthLogReactNative` folder in Android Studio only after generating the native Android directory, or use Terminal first.
3. In Terminal, move into the project folder:

   ```bash
   cd HealthLogReactNative
   npm install
   npx expo prebuild --platform android
   ```

4. Start an Android emulator, connect a phone with USB debugging, or open the generated `android` folder in Android Studio.
5. Run the development app:

   ```bash
   npx expo run:android
   ```

   This creates/compiles the native Android app and installs it on the selected device.

## Build an installable APK locally

After `expo prebuild` has generated the `android` folder:

```bash
cd android
./gradlew assembleDebug
```

APK output:

`android/app/build/outputs/apk/debug/app-debug.apk`

Install using Android Debug Bridge:

```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

For a release APK, configure an upload keystore and release signing in the generated Android Gradle project first. Never commit or share your keystore or passwords.

## Build a Google Play AAB locally

1. Open the project in Android Studio.
2. Choose **Build → Generate Signed Bundle / APK**.
3. Select **Android App Bundle**.
4. Create or select a private upload keystore. Store backups securely; do not put the keystore in Git or share it in chat.
5. Select the release variant and generate the bundle.

The AAB is normally created under:

`android/app/build/outputs/bundle/release/app-release.aab`

Google Play's current guidance for new Android apps requires target API 36 or higher from 31 August 2026. This project uses Expo SDK 59, which targets API 37. Re-check the policy immediately before submission.

## Useful commands

```bash
npm install
npx expo doctor
npm run typecheck
npx expo prebuild --platform android
npx expo run:android
```

## Configuration

`app.json` contains the app name, icon, splash, package ID and version code. Update `version` and increment `android.versionCode` for each Play Store release.

`.env.example` is a placeholder only. Mobile apps are distributed to users, so never put MSG91 auth keys, service-role keys, database passwords or other server secrets in `EXPO_PUBLIC_*` variables. Put secrets on the backend and let the mobile app call authenticated API endpoints.
