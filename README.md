# HealthLog by Suto — React Native Android App

**Stack:** React Native + Expo + TypeScript  
**Android application ID:** `com.sutohealth.healthlog`

This is a personal wellness and appointment-booking companion. It is **not** an electronic medical record (EMR), electronic prescription service, clinical information system or telemedicine consultation platform.

## Brand system

- SutoHealth warm ivory background `#FCFAF7`
- Terracotta primary `#BD684C` and dark accent `#A95339`
- Espresso ink `#24201D` and muted text `#716862`
- Soft peach `#F8EEE8` and sage `#EDF1EC` surfaces
- HealthLog logo artwork retained as supplied

## Product scope

- Personal wellness logs entered by the user: mood, sleep, water intake and activity.
- A personal medication list and reminder/dose history entered by the user. These entries are not prescriptions and are not verified or issued by a doctor through HealthLog.
- Optional, adults-only (18+) intimacy and personal-wellness journal, disabled by default. It records only broad activity category/date and self-described feeling; no partner names, location, explicit content or free-text intimate notes. It is separate from SutoHealth and never appears in booking history.
- For users who verify their identity with SutoHealth, a booking-history view containing only appointment metadata: doctor name, appointment date/time, booking reference and booking status.
- A user can use the wellness and medication features without ever consulting a SutoHealth doctor.

## Intimacy journal privacy requirements

- The feature must remain disabled by default and hidden from navigation until a user explicitly opts in.
- Provide an adults-only gate (18+). A simple self-attestation in this preview is not sufficient for production age assurance.
- Never expose entries on the Home dashboard, to SutoHealth staff/doctors, or through website appointment APIs.
- Do not collect partner identity, location, explicit narrative, images, or unnecessary sensitive details.
- Production release is blocked until encrypted local storage, app-level biometric/device authentication, deletion/export controls and privacy review are implemented and tested. Prefer local-only storage; do not upload these entries to SutoHealth's database.
- In this prototype, entries are in-memory only and disappear when the app session ends. Do not enter real intimate information in the preview.

## Explicit exclusions — do not build

HealthLog must not create, store, display, transmit or manage doctor-authored consultation notes, diagnoses, treatment plans, electronic prescriptions, lab reports, medical images, clinical documents, or clinician-written advice. Do not add e-prescribing, medical-record upload, clinical document storage or clinician charting workflows. Do not add any endpoint or database table for those purposes.

The SutoHealth website has its own pre-consultation intake flow. That is separate from HealthLog. The mobile app must not read, mirror or expose the website's consultation-intake content; it may only read the appointment-booking metadata described above.

## Current implementation status

This project is a design/demo shell using sample records and in-memory screen state. It is not connected to MSG91, live SutoHealth bookings, a production backend, persistent cloud storage, native reminders or real authentication. The sign-in CTA does not fake OTP success. Do not enter real personal or health information in the demo.

## Production integration requirements

1. Server-side authentication through MSG91 without exposing provider secrets in the app.
2. Personal wellness endpoints scoped to the signed-in user's own entries.
3. Personal medication-list and reminder endpoints; user-entered items must remain clearly marked as personal entries, never prescriptions.
4. For the optional intimacy feature, implement encrypted local-only persistence and device authentication; do not create cloud tables or server endpoints for this data.
5. A verified account-linking workflow for SutoHealth bookings.
6. A read-only appointment-history endpoint returning only doctor display name, booking date/time, booking reference and booking status. Exclude consultation-intake data and all clinical content.
7. Consent, privacy disclosures, data export/deletion, audit logging and account management.
8. Local reminder scheduling and notification permission flows.

All access checks must run server-side. Do not expose service-role or database credentials in the mobile app. Do not grant the mobile client direct access to private database schemas.

## Android development

1. Extract the ZIP and open the project folder in Codespaces or a compatible development environment.
2. Run `npm install`.
3. Use Expo/EAS cloud builds for an installable APK or Play Store AAB.
4. Before publishing, verify the Expo SDK, Android target API and Play Console requirements against the current official documentation.

No APK or AAB is included in this source ZIP.
