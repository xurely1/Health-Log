# HealthLog by Suto

**Android package:** `com.sutohealth.healthlog`  
**Stack:** React Native, Expo SDK 59 beta, TypeScript, Supabase Auth/Postgres  
**Primary use:** private personal wellness, self-entered medication tracking, workouts and SutoHealth booking metadata.

## Current app areas

- **Home:** live summary based on your own saved check-ins, medication entries and workout history.
- **Wellness:** daily mood, sleep, energy, stress, water and a short personal note.
- **Medication:** a personal reminder list and dose history entered by the user. These are not prescriptions and are not verified or issued by a clinician.
- **Workouts:** manual workout log plus user-started GPS sessions on Android. GPS sessions can record route points, calculate distance and active time, and estimate active calories using activity type, intensity and the body weight the user enters. Route points and session drafts are encrypted with the private vault before local storage or account upload. GPS permission is requested only after the user taps Start; the Android location foreground-service notification remains visible while tracking runs. The app does not request always-on/background location permission. Calorie output is an estimate, not a measured value.
- **Appointments:** read-only SutoHealth booking metadata: doctor display name, date/time, booking reference, status and amount. Consultation intake and clinical content are not returned.
- **Profile:** display name, export, consent withdrawal, personal-log deletion and sign-out.

## Login and data protection

Email OTP is wired directly to Supabase Auth. In Supabase Dashboard, edit Authentication → Email Templates → Magic Link and make the message include the six-digit OTP variable `{{ .Token }}` (rather than only `{{ .ConfirmationURL }}`). Supabase's default SMTP is suitable only for testing with pre-authorized team email addresses; configure a custom SMTP sender before allowing general users to sign in.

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

The optional 18+ Intimacy Journal is a separate planned Premium feature. The intended model is a one-time US$1 unlock or local-currency equivalent, not a subscription. It remains disabled until separate PIN protection, local-only encryption, device/biometric protection, export/deletion controls and privacy review have been implemented and tested. GPS activity tracking is a basic feature intended to be shared by both Free and Premium users. No intimate content should be entered in the current APK.

## Build

GitHub Actions builds a standalone APK and verifies that `assets/index.android.bundle` is inside the APK. The installed app does not need Metro or Expo Go. Builds are debug-signed test builds for direct device installation, not Play Store release builds.

- [Latest Android builds](https://github.com/xurely1/Health-Log/actions/workflows/android-apk.yml)
- [GitHub releases](https://github.com/xurely1/Health-Log/releases)

Before public production release, configure the Supabase email OTP template and custom SMTP sender, exercise real email OTP delivery, test the encrypted session/vault recovery flow on a second device, verify database access isolation, review privacy and deletion flows, and implement biometric app locking where required.
