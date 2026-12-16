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

## Security

Use server-side authorization for every booking-history request. Never expose database service-role credentials in the app. The mobile app must not have direct access to private `booking` or `patient_portal` schemas. Keep personal wellness and medication logs isolated per user.

## Brand alignment

Cream `#FCFAF7`, ink `#24201D`, terracotta `#BD684C`, dark terracotta `#A95339`, peach `#F8EEE8`, sage `#EDF1EC` and muted `#716862`. The supplied HealthLog logo is retained.


## Optional intimacy journal (v0.4)

This is a private, adults-only optional preview. It is disabled by default, gated by a self-attested 18+ confirmation, and only appears in the tab bar after the user opts in. Entries are held in React state only; they are not persisted, encrypted, synced, or backed up. Do not enter real intimate data in this build. Before production, implement secure local encryption, biometric/device re-authentication, verified age assurance, deletion testing and privacy review. Do not add any Supabase table or SutoHealth API for this feature.
