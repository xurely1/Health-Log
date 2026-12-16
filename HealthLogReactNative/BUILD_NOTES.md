# Build and integration notes

## Architecture decision

React Native + Expo is the mobile client. The backend must remain independent of the Android app so the same patient and wellness services can later support an iOS client and SutoHealth web experiences.

## Production API surfaces to implement

- `POST /auth/otp/request`
- `POST /auth/otp/verify`
- `GET /me`
- `GET /wellness/entries`
- `POST /wellness/entries`
- `GET /medications`
- `POST /medications`
- `POST /medications/:id/dose-events`
- `GET /patient/verification`
- `GET /consultations` (server must enforce verified-patient ownership)
- `GET /consultations/:id/documents` (short-lived authorised download URL)
- `GET /privacy/export`
- `DELETE /me`

These are proposed contracts, not existing live endpoints. Do not point the app at a production system until each endpoint and its authorisation rules have been implemented and tested.

## Data security

Do not store clinical records in unencrypted AsyncStorage. The current demo deliberately uses in-memory sample state only. For production, keep clinical source-of-truth data on a secure backend; use short-lived access tokens in secure device storage and never rely on UI tab visibility as an access-control boundary.
