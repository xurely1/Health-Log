# HealthLog by Suto

**Android package:** `com.sutohealth.healthlog`  
**Stack:** React Native, Expo SDK 59 beta, TypeScript, Supabase Auth/Postgres  
**Primary use:** private personal wellness, self-entered medication tracking, workouts and SutoHealth booking metadata.

## Current app areas

- **Home:** live summary based on your own saved check-ins, medication entries and workout history.
- **Wellness:** daily mood, sleep, energy, stress, water and a short personal note.
- **Medication:** a personal reminder list and dose history entered by the user. These are not prescriptions and are not verified or issued by a clinician.
- **Workouts:** workout type, date, duration, intensity, optional distance and notes. Weekly activity totals are derived from entries the user records; the app does not guess calories.
- **Appointments:** read-only SutoHealth booking metadata: doctor display name, date/time, booking reference, status and amount. Consultation intake and clinical content are not returned.
- **Profile:** display name, export, consent withdrawal, personal-log deletion and sign-out.

## Login and data protection

Email OTP is wired directly to Supabase Auth. The app does not use MSG91 or SMS for login. In Supabase Dashboard, edit Authentication → Email Templates → Magic Link and make the message include the six-digit OTP variable `{{ .Token }}` (rather than only `{{ .ConfirmationURL }}`). Supabase's default SMTP is suitable only for testing with pre-authorized team email addresses; configure a custom SMTP sender before allowing general users to sign in.

Supabase Auth sessions are persisted locally as encrypted AsyncStorage values, with a separate random storage key kept in Android SecureStore. Personal wellness, medication and workout payloads are encrypted on the device before upload. The private-vault passphrase is never sent to Supabase. The same passphrase is required to unlock the encrypted data on another device; if it is lost, those records cannot be decrypted.

Database access is scoped to the authenticated user. Personal rows use RLS policies, and app data functions derive ownership from `auth.uid()`. The app uses only the Supabase publishable key; no service-role key is shipped in the client.

## Workout attributes

Workout entries are stored in the existing encrypted `patient_portal.activity_logs` store. The encrypted payload contains:
- Workout type: Strength, Walking, Running, Cycling, Swimming, Yoga, Rock climbing, Sports or Other.
- Date.
- Duration in minutes.
- Intensity: Light, Moderate or Vigorous.
- Optional distance in kilometres.
- Optional personal notes.

The app displays a seven-day duration chart, total activity time, session count and workout history. Users can delete individual workout entries.

## Privacy and product boundaries

HealthLog is a personal organiser. It is **not** an electronic medical record, clinical information system, diagnostic or treatment platform, e-prescribing service or telemedicine consultation platform.

Do not add or store clinician-authored consultation notes, diagnoses, treatment plans, prescriptions, lab reports, medical images, clinical documents or clinician-written advice. The SutoHealth website's consultation-intake flow is separate and must not be mirrored into HealthLog.

The optional intimacy journal remains disabled and hidden. Do not enable cloud storage for it. It must stay out of the app until encrypted local-only persistence, app-level device authentication/biometric locking, deletion/export controls and privacy review have been implemented and tested. No intimate content should be entered in the current APK.

## Build

GitHub Actions builds a standalone APK and verifies that `assets/index.android.bundle` is inside the APK. The installed app does not need Metro or Expo Go. Builds are debug-signed test builds for direct device installation, not Play Store release builds.

- [Latest Android builds](https://github.com/xurely1/Health-Log/actions/workflows/android-apk.yml)
- [GitHub releases](https://github.com/xurely1/Health-Log/releases)

Before public production release, configure the Supabase email OTP template and custom SMTP sender, exercise real email OTP delivery, test the encrypted session/vault recovery flow on a second device, verify database access isolation, review privacy and deletion flows, and implement biometric app locking where required.
