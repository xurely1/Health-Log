# Build and integration notes

## Product boundary

HealthLog is a personal wellness logger and, for identity-verified SutoHealth users, a booking-history viewer. It is not an EMR, e-prescription product, clinical records system or telemedicine platform.

### Allowed data
- User-entered wellness values (mood, sleep, water and activity).
- User-entered medication reminder list and taken/skipped events, clearly identified as personal logs.
- SutoHealth appointment metadata only: doctor display name, date/time, booking reference and booking status.

### Prohibited data and workflows
- Doctor-authored consultation notes, diagnoses, treatment plans or clinical advice.
- Electronic prescriptions, prescription files, medication orders or prescription validation.
- Lab reports, medical images, clinical documents or medical-record uploads.
- Endpoints, storage buckets or database tables intended for the above.

The SutoHealth website's pre-consultation intake flow is separate. HealthLog must not access, mirror or expose `public.consultation_intakes` or any submitted medical-intake content.

## Proposed production API surfaces

- `POST /auth/otp/request`
- `POST /auth/otp/verify`
- `GET /me`
- `GET /wellness/entries`
- `POST /wellness/entries`
- `GET /personal-medications`
- `POST /personal-medications`
- `POST /personal-medications/:id/dose-events`
- `GET /booking-history/verification`
- `GET /booking-history` — read-only metadata only; server verifies identity and returns no clinical content.
- `GET /privacy/export`
- `DELETE /me`

These are proposed contracts, not live endpoints. Use existing SutoHealth appointment data only where the appointment is securely linked to the authenticated user.

## Connected wearable integrations

The account-backed Expo app in `mobile/App.tsx` includes foreground, user-initiated read-only workout import from Apple Health/HealthKit (iOS), Android Health Connect, and Fitbit/Pixel through the Google Health API. Provider/source IDs are retained in the encrypted workout payload to prevent repeated imports. The app does not request sleep, heart-rate, GPS-route or clinical scopes in this release.

Native dependencies and entitlements are declared in `app.json`. Android requires RN 0.89+, Health Connect SDK support and minSdk 26. iOS requires a HealthKit entitlement and a signed build for `com.sutohealth.healthlog`. Changes to native packages, permissions or config plugins require a clean native rebuild; an OTA JavaScript update cannot enable the native integrations.

Google Health tokens are held only by the SutoWellnessAI server, encrypted at rest. Add the Google OAuth client ID/secret and exact HTTPS callback URI to Vercel server-only environment variables. The mobile app uses only the user's Supabase access token to call those routes; no Google secret or refresh token is stored on device.

The current CI workflow produces a debug-signed test APK only. It is not a Play Store release. Do not publish this APK to production until Health Connect's Play Console data-access declaration is approved, a signed release APK/AAB is built and verified, and real-device tests pass. Apple Health requires a separate signed iOS build and Apple Developer HealthKit capability approval.

## Security

Use server-side authorization for every booking-history request. Never expose database service-role credentials in the app. The mobile app must not have direct access to private `booking` or `patient_portal` schemas. Keep personal wellness and medication logs isolated per user.

## Brand alignment

Cream `#FCFAF7`, ink `#24201D`, terracotta `#BD684C`, dark terracotta `#A95339`, peach `#F8EEE8`, sage `#EDF1EC` and muted `#716862`. The supplied HealthLog logo is retained.


## Optional intimacy journal (v0.4)

This is a private, adults-only optional preview. It is disabled by default, gated by a self-attested 18+ confirmation, and only appears in the tab bar after the user opts in. Entries are held in React state only; they are not persisted, encrypted, synced, or backed up. Do not enter real intimate data in this build. Before production, implement secure local encryption, biometric/device re-authentication, verified age assurance, deletion testing and privacy review. Do not add any Supabase table or SutoHealth API for this feature.
