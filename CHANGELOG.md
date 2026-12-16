# Changelog

## 0.1.0 — React Native conversion

- Replaced the earlier Kotlin/Jetpack Compose starter as the primary mobile codebase.
- Added Expo SDK 59 / React Native 0.89 / React 19.3 TypeScript project configuration.
- Ported the uploaded HealthLog visual identity into React Native styles.
- Added welcome, home, wellness, medication, consultations and profile screens.
- Added interactive mood, water, medication status, medication create and demo role-switch flows.
- Added Android package identifier `com.sutohealth.healthlog`.
- Added local Android prebuild, run and debug APK scripts.
- Kept sample data in-memory and clearly labelled it as preview content; no live patient information or fake OTP authentication is used.


## v0.2.0 — SutoHealth brand palette
- Replaced the green-primary prototype palette with the exact SutoHealth website tokens.
- Updated backgrounds, buttons, highlights, chart tracks, badges, modal overlays and secondary surfaces.
- Retained the approved HealthLog logo artwork; the logo's green mark remains part of the identity.


## 0.3.0 — Non-clinical product scope
- Reframed the patient-facing screen as SutoHealth appointment booking history only.
- Removed the sample prescription/document row from the app.
- Replaced patient-record wording with booking-history wording.
- Explicitly excluded EMR, clinical notes, diagnoses, e-prescriptions, lab reports and clinical document storage from product requirements.
- Specified that website pre-consultation intake content must not be exposed to HealthLog.


## v0.4 — Optional intimacy & personal wellness preview

- Added an optional Intimacy tab that is hidden and disabled by default.
- Added an 18+ self-attestation and a second privacy-warning step before enabling the preview.
- Added low-detail personal entries (broad activity category, date and self-reported feeling); no partner names, locations, explicit notes or images.
- Added clear-all and disable-and-clear actions.
- Entries remain in memory only for this preview session and are never sent to the SutoHealth backend.
- Production release remains blocked pending encrypted local storage, biometric/device authentication, verified age assurance and privacy review.
