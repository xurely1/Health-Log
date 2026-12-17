import React, { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './src/lib/supabase';
import {
  clearVaultKey,
  decryptPayload,
  deriveVaultKey,
  encryptPayload,
  EncryptedPayload,
  getStoredVaultKey,
  storeVaultKey,
} from './src/lib/vault';

const C = {
  ink: '#24201D',
  mutedText: '#716862',
  terracotta: '#BD684C',
  darkTerracotta: '#A95339',
  background: '#FCFAF7',
  card: '#FFFFFF',
  peach: '#F8EEE8',
  line: '#E9DFD8',
  sage: '#EDF1EC',
  dark: '#2B211C',
  white: '#FFFFFF',
  danger: '#A94438',
  dangerBg: '#F7EAE7',
};
const logo = require('./assets/healthlog-wordmark.png');
const POLICY_VERSION = 'healthlog-2026-12-17-v1';
const workoutTypes = ['Strength', 'Walking', 'Running', 'Cycling', 'Swimming', 'Yoga', 'Rock climbing', 'Sports', 'Other'];
const moods = ['Happy', 'Normal', 'Low', 'Stressed', 'Anxious'];
const sleepOptions = [
  { label: 'Under 6h', minutes: 300 },
  { label: '6–7h', minutes: 390 },
  { label: '7–8h', minutes: 450 },
  { label: '8h+', minutes: 510 },
];

type TabKey = 'Home' | 'Wellness' | 'Medication' | 'Workouts' | 'Appointments' | 'Profile';
type Mood = 'Happy' | 'Normal' | 'Low' | 'Stressed' | 'Anxious';
type WellnessPayload = {
  mood: Mood;
  sleepMinutes: number;
  energy: number;
  stress: number;
  waterGlasses: number;
  note: string;
};
type WellnessEntry = WellnessPayload & { id: string; date: string; createdAt: string };
type MedicationPayload = { name: string; dose: string; schedule: string };
type MedicationEntry = MedicationPayload & { id: string; status: string; createdAt: string; todayOutcome?: 'taken' | 'skipped' };
type WorkoutGpsPoint = { latitude: number; longitude: number; timestamp: number; accuracy?: number };
type WorkoutPayload = {
  type: string;
  durationMinutes: number;
  activeTimeSeconds?: number;
  intensity: 'Light' | 'Moderate' | 'Vigorous';
  distanceKm?: number;
  estimatedCaloriesKcal?: number;
  trackingSource?: 'manual' | 'gps';
  gpsRoute?: WorkoutGpsPoint[];
  notes: string;
};
type GpsWorkoutDraft = {
  type: string;
  intensity: 'Light' | 'Moderate' | 'Vigorous';
  bodyWeightKg: number;
  startedAt: string;
  lastResumedAt: string | null;
  activeTimeSeconds: number;
  status: 'recording' | 'paused';
  points: WorkoutGpsPoint[];
};
type StoredGpsSession = { userId: string; payload: EncryptedPayload };
const GPS_TASK_NAME = 'HEALTHLOG_USER_STARTED_WORKOUT_GPS';
const GPS_SESSION_STORAGE_KEY = 'healthlog_active_gps_workout_v1';

function gpsSegmentKm(a: WorkoutGpsPoint, b: WorkoutGpsPoint): number {
  const radians = (n: number) => n * Math.PI / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const lat1 = radians(a.latitude);
  const lat2 = radians(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function gpsDistanceKm(points: WorkoutGpsPoint[]): number {
  let total = 0;
  let previous: WorkoutGpsPoint | null = null;
  for (const point of points) {
    if (point.accuracy !== undefined && point.accuracy > 35) continue;
    if (previous) {
      const seconds = Math.max(1, (point.timestamp - previous.timestamp) / 1000);
      const segment = gpsSegmentKm(previous, point);
      if (segment >= 0.003 && segment * 1000 / seconds <= 45) total += segment;
    }
    previous = point;
  }
  return Math.round(total * 100) / 100;
}

function estimateActiveCalories(type: string, intensity: 'Light' | 'Moderate' | 'Vigorous', seconds: number, weightKg: number): number {
  const mets: Record<string, number> = {
    Walking: 4, Running: 7.5, Strength: 5, Cycling: 7, Swimming: 6,
    Yoga: 2.5, 'Rock climbing': 8, Sports: 6.5, Other: 4.5,
  };
  const factor = intensity === 'Light' ? 0.85 : intensity === 'Vigorous' ? 1.15 : 1;
  const met = (mets[type] ?? 4.5) * factor;
  return Math.max(0, Math.round(((met - 1) * 3.5 * weightKg / 200) * (seconds / 60)));
}

async function loadGpsDraft(userId: string, key: string): Promise<GpsWorkoutDraft | null> {
  const raw = await AsyncStorage.getItem(GPS_SESSION_STORAGE_KEY);
  if (!raw) return null;
  const stored = JSON.parse(raw) as StoredGpsSession;
  if (stored.userId !== userId) return null;
  return decryptPayload<GpsWorkoutDraft>(userId, key, 'gps-workout-session', stored.payload);
}

async function saveGpsDraft(userId: string, key: string, draft: GpsWorkoutDraft): Promise<void> {
  const payload = await encryptPayload(userId, key, 'gps-workout-session', draft);
  await AsyncStorage.setItem(GPS_SESSION_STORAGE_KEY, JSON.stringify({ userId, payload } satisfies StoredGpsSession));
}

// The top-level task only persists encrypted route points. Raw GPS coordinates
// are never written to local storage or sent to the server unencrypted.
TaskManager.defineTask(GPS_TASK_NAME, async ({ data, error }) => {
  if (error || !data) return;
  try {
    const locations = (data as { locations?: Location.LocationObject[] }).locations ?? [];
    if (!locations.length) return;
    const raw = await AsyncStorage.getItem(GPS_SESSION_STORAGE_KEY);
    if (!raw) return;
    const stored = JSON.parse(raw) as StoredGpsSession;
    const key = await getStoredVaultKey(stored.userId);
    if (!key) return;
    const draft = decryptPayload<GpsWorkoutDraft>(stored.userId, key, 'gps-workout-session', stored.payload);
    if (draft.status !== 'recording') return;
    const points = locations.map((loc) => ({
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
      timestamp: loc.timestamp,
      accuracy: loc.coords.accuracy ?? undefined,
    }));
    const last = draft.points[draft.points.length - 1];
    const accepted = points.filter((point) => !last || (
      (point.timestamp - last.timestamp) / 1000 >= 4 &&
      (gpsSegmentKm(last, point) >= 0.004 || (point.timestamp - last.timestamp) / 1000 >= 20)
    ));
    if (accepted.length) await saveGpsDraft(stored.userId, key, { ...draft, points: [...draft.points, ...accepted] });
  } catch {
    // Encryption/storage errors fail closed.
  }
});

function formatActiveTime(seconds: number): string {
  const n = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(n / 3600);
  const minutes = Math.floor((n % 3600) / 60);
  const remaining = n % 60;
  return hours ? hours + 'h ' + String(minutes).padStart(2, '0') + 'm' : String(minutes).padStart(2, '0') + ':' + String(remaining).padStart(2, '0');
}
type WorkoutEntry = WorkoutPayload & { id: string; date: string; createdAt: string };
type DoseEntry = { id: string; medication_id: string; scheduled_for: string; outcome: 'taken' | 'skipped'; logged_at: string };
type AppointmentEntry = {
  booking_reference: string;
  doctor_display_name: string;
  starts_at: string;
  ends_at: string;
  booking_status: string;
  amount_paise: number;
};

function todayKey(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
function dateLabel(value: string): string {
  const date = new Date(value + 'T00:00:00');
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function dateTimeLabel(value: string): string {
  return new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
function prettyHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? h + 'h' + (m ? ' ' + m + 'm' : '') : m + 'm';
}
function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

function Button({
  title,
  onPress,
  secondary = false,
  danger = false,
  disabled = false,
  busy = false,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.buttonSecondary,
        danger && styles.buttonDanger,
        (disabled || busy) && styles.buttonDisabled,
        pressed && !disabled && !busy && { opacity: 0.84 },
      ]}
    >
      {busy ? <ActivityIndicator color={secondary ? C.terracotta : C.white} /> : <Text style={[styles.buttonText, secondary && styles.buttonTextSecondary, danger && styles.buttonTextDanger]}>{title}</Text>}
    </Pressable>
  );
}
function Card({ children, style }: { children: React.ReactNode; style?: any }) {
  return <View style={[styles.card, style]}>{children}</View>;
}
function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize = 'sentences',
  secureTextEntry,
  multiline,
  maxLength,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'email-address' | 'number-pad' | 'decimal-pad' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences';
  secureTextEntry?: boolean;
  multiline?: boolean;
  maxLength?: number;
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.mutedText}
        keyboardType={keyboardType ?? 'default'}
        secureTextEntry={secureTextEntry}
        multiline={multiline}
        maxLength={maxLength}
        autoCapitalize={autoCapitalize}
        style={[styles.input, multiline && styles.inputMultiline]}
      />
    </View>
  );
}
function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}
function Heading({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.headingRow}>
      <Text style={styles.heading}>{title}</Text>
      {action && onAction ? <Text onPress={onAction} style={styles.textAction}>{action}</Text> : null}
    </View>
  );
}
function Wordmark() {
  return <Image source={logo} resizeMode="contain" style={styles.logo} />;
}
function AppHeader({ title, subtitle, name }: { title: string; subtitle: string; name?: string }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle}>{title}</Text>
        <Text style={styles.headerSubtitle}>{subtitle}</Text>
      </View>
      <View style={styles.avatar}><Text style={styles.avatarText}>{(name?.trim()?.[0] || 'H').toUpperCase()}</Text></View>
    </View>
  );
}
function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyIcon}>◌</Text>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </View>
  );
}

function AuthScreen() {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [stage, setStage] = useState<'email' | 'otp'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const sendOtp = async () => {
    const normalized = normalizeEmail(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setError('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { error: sendError } = await supabase.auth.signInWithOtp({
        email: normalized,
        options: { shouldCreateUser: true },
      });
      if (sendError) throw sendError;
      setEmail(normalized);
      setStage('otp');
      setNotice('A one-time sign-in code has been requested for ' + normalized + '. Check your inbox and spam folder.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Enter the 6-digit verification code from your email.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: normalizeEmail(email),
        token: otp.trim(),
        type: 'email',
      });
      if (verifyError) throw verifyError;
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.authPage} keyboardShouldPersistTaps="handled">
          <Card style={styles.authCard}>
            <Wordmark />
            <View style={styles.kicker}><Text style={styles.kickerText}>YOUR PRIVATE WELLNESS SPACE</Text></View>
            <Text style={styles.heroTitle}>Your health, at your pace.</Text>
            <Text style={styles.body}>Sign in with your email address. Your personal wellness, medication tracker and workout entries are private to your account.</Text>
            {stage === 'email' ? (
              <>
                <Field label="Email address" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
                <Button title="Send email verification code" onPress={sendOtp} busy={busy} />
              </>
            ) : (
              <>
                <View style={styles.notice}><Text style={styles.noticeText}>{notice}</Text></View>
                <Field label="6-digit email code" value={otp} onChangeText={setOtp} placeholder="123456" keyboardType="number-pad" />
                <Button title="Verify and sign in" onPress={verifyOtp} busy={busy} />
                <Button title="Change email address" onPress={() => { setStage('email'); setOtp(''); setError(''); }} secondary />
                <Text style={styles.textActionCenter} onPress={sendOtp}>Resend code</Text>
              </>
            )}
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            <Text style={styles.smallNote}>Sign-in codes are delivered through Supabase Auth email. Never share your code with anyone.</Text>
          </Card>
          <Text style={styles.disclaimer}>HealthLog is a personal organiser. It is not a diagnostic, emergency, prescribing or clinical-record service.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ConsentScreen({ onAccept, onSignOut, busy, error }: { onAccept: () => void; onSignOut: () => void; busy: boolean; error: string }) {
  const [checked, setChecked] = useState(false);
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.authPage}>
        <Card style={styles.authCard}>
          <Wordmark />
          <Text style={styles.heroTitle}>Your data stays yours.</Text>
          <Text style={styles.body}>Before using HealthLog, review how the app handles your information.</Text>
          <View style={styles.policyBlock}>
            {[
              'Your wellness check-ins, personal medication tracker and workout logs are encrypted on your device before being sent to your account.',
              'GPS is used only for a workout you explicitly start. Android shows an ongoing workout notification while route tracking runs. Route points are encrypted with your private vault; location updates stop when you pause or finish.',
              'Estimated active calories use the activity, intensity, session time and weight you enter. The figures are estimates, not measured values.',
              'Your private vault passphrase is never uploaded. Use the same passphrase to unlock your records on another device. If you lose it, the encrypted records cannot be recovered.',
              'SutoHealth appointment history is separate and contains booking metadata only: doctor, date/time, reference and booking status.',
              'No consultation notes, diagnoses, prescriptions, lab reports or medical documents are stored in HealthLog.',
              'The optional intimacy journal remains switched off; it is not uploaded or shared with SutoHealth.',
            ].map((item, index) => (
              <View key={index} style={styles.policyRow}>
                <Text style={styles.policyTick}>✓</Text>
                <Text style={styles.policyText}>{item}</Text>
              </View>
            ))}
          </View>
          <Pressable onPress={() => setChecked(!checked)} style={styles.consentRow}>
            <View style={[styles.checkbox, checked && styles.checkboxOn]}>{checked ? <Text style={styles.checkboxTick}>✓</Text> : null}</View>
            <Text style={styles.consentText}>I have read and consent to HealthLog storing my encrypted personal wellness, medication tracker and activity data in my account.</Text>
          </Pressable>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <Button title="Agree and continue" onPress={onAccept} disabled={!checked} busy={busy} />
          <Button title="Sign out" onPress={onSignOut} secondary />
          <Text style={styles.smallNote}>Consent is recorded with a policy version and timestamp. You can withdraw consent and clear these personal records from Profile.</Text>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function VaultScreen({
  hasData,
  error,
  onUnlock,
  onSignOut,
  busy,
}: {
  hasData: boolean;
  error: string;
  onUnlock: (passphrase: string, confirmation: string) => void;
  onSignOut: () => void;
  busy: boolean;
}) {
  const [passphrase, setPassphrase] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.authPage} keyboardShouldPersistTaps="handled">
          <Card style={styles.authCard}>
            <Wordmark />
            <Text style={styles.heroTitle}>{hasData ? 'Unlock your private vault.' : 'Create your private vault.'}</Text>
            <Text style={styles.body}>
              {hasData
                ? 'Enter the passphrase you created on your previous device. It unlocks your encrypted HealthLog records.'
                : 'Create a strong passphrase of at least 12 characters. You will need the same passphrase to unlock your records on another device.'}
            </Text>
            <Field label="Private vault passphrase" value={passphrase} onChangeText={setPassphrase} placeholder="At least 12 characters" secureTextEntry={!showPassphrase} />
            {!hasData ? <Field label="Confirm passphrase" value={confirmation} onChangeText={setConfirmation} placeholder="Enter it again" secureTextEntry={!showPassphrase} /> : null}
            <Pressable onPress={() => setShowPassphrase(!showPassphrase)} style={styles.showPassword}><Text style={styles.textAction}>{showPassphrase ? 'Hide passphrase' : 'Show passphrase'}</Text></Pressable>
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            <Button title={hasData ? 'Unlock my records' : 'Create private vault'} onPress={() => onUnlock(passphrase, confirmation)} busy={busy} />
            <View style={styles.notice}><Text style={styles.noticeText}>Recovery warning: SutoHealth does not receive or store this passphrase. If you forget it, your encrypted wellness, medication and workout records cannot be decrypted.</Text></View>
            <Button title="Sign out" onPress={onSignOut} secondary />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function TabBar({ active, onChange }: { active: TabKey; onChange: (tab: TabKey) => void }) {
  const tabs: { key: TabKey; icon: string; label: string }[] = [
    { key: 'Home', icon: '⌂', label: 'Home' },
    { key: 'Wellness', icon: '♡', label: 'Wellness' },
    { key: 'Medication', icon: '＋', label: 'Meds' },
    { key: 'Workouts', icon: '↗', label: 'Workouts' },
    { key: 'Appointments', icon: '▤', label: 'Visits' },
    { key: 'Profile', icon: '○', label: 'Profile' },
  ];
  return (
    <View style={styles.tabBar}>
      {tabs.map((tab) => {
        const selected = active === tab.key;
        return (
          <Pressable key={tab.key} onPress={() => onChange(tab.key)} style={styles.tabItem}>
            <View style={[styles.tabIconWrap, selected && styles.tabIconWrapActive]}>
              <Text style={[styles.tabIcon, selected && styles.tabIconActive]}>{tab.icon}</Text>
            </View>
            <Text style={[styles.tabLabel, selected && styles.tabLabelActive]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function HomeScreen({
  name,
  wellness,
  medications,
  workouts,
  setTab,
}: {
  name: string;
  wellness: WellnessEntry[];
  medications: MedicationEntry[];
  workouts: WorkoutEntry[];
  setTab: (tab: TabKey) => void;
}) {
  const today = todayKey();
  const todayWellness = wellness.find((entry) => entry.date === today);
  const weekWorkouts = workouts.filter((entry) => {
    const age = Math.floor((new Date(today + 'T00:00:00').getTime() - new Date(entry.date + 'T00:00:00').getTime()) / 86400000);
    return age >= 0 && age < 7;
  });
  const totalMinutes = weekWorkouts.reduce((total, entry) => total + entry.durationMinutes, 0);
  const activeMeds = medications.filter((item) => item.status === 'active');
  return (
    <ScrollView contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
      <AppHeader title="HealthLog" subtitle="Your health, at your pace." name={name} />
      <View style={styles.greetingBlock}>
        <Text style={styles.eyebrow}>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()}</Text>
        <Text style={styles.greeting}>Hello, {name || 'there'}.</Text>
        <Text style={styles.body}>Small steps. Your own pace. Your private space.</Text>
      </View>
      <Heading title="Today at a glance" />
      <View style={styles.metricGrid}>
        <View style={styles.metricCard}><Text style={styles.metricIcon}>♡</Text><Text style={styles.metricLabel}>Mood</Text><Text style={styles.metricValue}>{todayWellness?.mood ?? 'Not logged'}</Text><Text style={styles.metricNote}>Today's check-in</Text></View>
        <View style={[styles.metricCard, styles.peachSurface]}><Text style={styles.metricIcon}>＋</Text><Text style={styles.metricLabel}>Medication</Text><Text style={styles.metricValue}>{activeMeds.length}</Text><Text style={styles.metricNote}>Personal entries</Text></View>
        <View style={[styles.metricCard, styles.peachSurface]}><Text style={styles.metricIcon}>↗</Text><Text style={styles.metricLabel}>Workouts</Text><Text style={styles.metricValue}>{weekWorkouts.length}</Text><Text style={styles.metricNote}>This week</Text></View>
        <View style={styles.metricCard}><Text style={styles.metricIcon}>◷</Text><Text style={styles.metricLabel}>Active time</Text><Text style={styles.metricValue}>{prettyHours(totalMinutes)}</Text><Text style={styles.metricNote}>Workout duration · 7 days</Text></View>
      </View>
      <Card style={{ marginTop: 16 }}>
        <Heading title="Your week in movement" action="Log workout" onAction={() => setTab('Workouts')} />
        <WorkoutWeekChart workouts={workouts} />
        <Text style={styles.cardFootnote}>A personal activity summary based only on the workouts you record.</Text>
      </Card>
      <Heading title="Quick actions" />
      <View style={styles.quickActionRow}>
        <Pressable onPress={() => setTab('Wellness')} style={styles.quickAction}><Text style={styles.quickActionIcon}>♡</Text><Text style={styles.quickActionTitle}>Daily check-in</Text><Text style={styles.quickActionSub}>Mood, sleep and water</Text></Pressable>
        <Pressable onPress={() => setTab('Workouts')} style={styles.quickAction}><Text style={styles.quickActionIcon}>↗</Text><Text style={styles.quickActionTitle}>Log a workout</Text><Text style={styles.quickActionSub}>Type, time and effort</Text></Pressable>
      </View>
      <Text style={styles.disclaimer}>Personal organiser only. No diagnosis, prescribing or clinical record features.</Text>
    </ScrollView>
  );
}

function WorkoutWeekChart({ workouts }: { workouts: WorkoutEntry[] }) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - index));
    return { key: todayKey(d), label: d.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 1) };
  });
  const values = days.map((day) => workouts.filter((workout) => workout.date === day.key).reduce((sum, workout) => sum + workout.durationMinutes, 0));
  const max = Math.max(30, ...values);
  return (
    <View style={styles.chartRow}>
      {days.map((day, index) => (
        <View key={day.key} style={styles.chartCol}>
          <Text style={styles.chartValue}>{values[index] || ''}</Text>
          <View style={styles.chartTrack}><View style={[styles.chartBar, { height: Math.max(3, (values[index] / max) * 88) }]} /></View>
          <Text style={styles.chartDay}>{day.label}</Text>
        </View>
      ))}
    </View>
  );
}

function WellnessScreen({
  entries,
  onSave,
  saving,
}: {
  entries: WellnessEntry[];
  onSave: (value: WellnessPayload) => void;
  saving: boolean;
}) {
  const todayEntry = entries.find((entry) => entry.date === todayKey());
  const [mood, setMood] = useState<Mood>(todayEntry?.mood ?? 'Normal');
  const [sleep, setSleep] = useState(todayEntry?.sleepMinutes ?? 450);
  const [energy, setEnergy] = useState(todayEntry?.energy ?? 3);
  const [stress, setStress] = useState(todayEntry?.stress ?? 2);
  const [water, setWater] = useState(todayEntry?.waterGlasses ?? 0);
  const [note, setNote] = useState(todayEntry?.note ?? '');
  return (
    <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
      <AppHeader title="Wellness" subtitle="Your daily personal check-in." />
      <View style={styles.greetingBlock}>
        <Text style={styles.eyebrow}>DAILY CHECK-IN</Text>
        <Text style={styles.greeting}>How are you feeling?</Text>
        <Text style={styles.body}>No score or judgement. Just a record for you.</Text>
      </View>
      <Card>
        <Text style={styles.cardTitle}>Mood</Text>
        <View style={styles.chipWrap}>
          {moods.map((item) => <Chip key={item} label={item} active={mood === item} onPress={() => setMood(item as Mood)} />)}
        </View>
        <View style={styles.softDivider} />
        <Text style={styles.cardTitle}>Sleep duration</Text>
        <View style={styles.chipWrap}>
          {sleepOptions.map((item) => <Chip key={item.label} label={item.label} active={sleep === item.minutes} onPress={() => setSleep(item.minutes)} />)}
        </View>
        <View style={styles.softDivider} />
        <Text style={styles.cardTitle}>Energy level</Text>
        <RatingRow value={energy} onChange={setEnergy} />
        <View style={styles.softDivider} />
        <Text style={styles.cardTitle}>Stress level</Text>
        <RatingRow value={stress} onChange={setStress} />
        <View style={styles.softDivider} />
        <View style={styles.headingRow}>
          <Text style={styles.cardTitle}>Water intake</Text>
          <Text style={styles.waterCount}>{water} glasses</Text>
        </View>
        <View style={styles.waterControls}>
          <Pressable style={styles.roundControl} onPress={() => setWater(Math.max(0, water - 1))}><Text style={styles.roundText}>−</Text></Pressable>
          <Text style={styles.waterIcon}>◉</Text>
          <Pressable style={styles.roundControl} onPress={() => setWater(Math.min(20, water + 1))}><Text style={styles.roundText}>＋</Text></Pressable>
        </View>
        <Field label="Note to yourself (optional)" value={note} onChangeText={setNote} placeholder="Anything you want to remember?" multiline maxLength={500} />
        <Button title="Save today's check-in" onPress={() => onSave({ mood, sleepMinutes: sleep, energy, stress, waterGlasses: water, note })} busy={saving} />
      </Card>
      <Heading title="Recent check-ins" />
      {entries.length === 0 ? <EmptyState title="No check-ins yet" body="Your personal check-ins will appear here after you save them." /> : entries.slice(0, 7).map((entry) => (
        <Card key={entry.id}>
          <View style={styles.headingRow}><Text style={styles.cardTitle}>{dateLabel(entry.date)}</Text><Text style={styles.trendBadge}>{entry.mood}</Text></View>
          <Text style={styles.cardSubtitle}>Sleep {prettyHours(entry.sleepMinutes)} · Energy {entry.energy}/5 · Stress {entry.stress}/5 · Water {entry.waterGlasses} glasses</Text>
          {entry.note ? <Text style={styles.noteText}>{entry.note}</Text> : null}
        </Card>
      ))}
      <Text style={styles.smallNote}>These are self-entered personal wellness notes, not clinical observations.</Text>
    </ScrollView>
  );
}

function RatingRow({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <View style={styles.ratingRow}>
      {[1, 2, 3, 4, 5].map((item) => <Pressable key={item} onPress={() => onChange(item)} style={[styles.ratingDot, value === item && styles.ratingSelected]}><Text style={[styles.ratingText, value === item && { color: C.white }]}>{item}</Text></Pressable>)}
    </View>
  );
}

function MedicationScreen({
  medications,
  onAdd,
  onDose,
  onDelete,
  busy,
}: {
  medications: MedicationEntry[];
  onAdd: (value: MedicationPayload) => void;
  onDose: (id: string, outcome: 'taken' | 'skipped') => void;
  onDelete: (id: string) => void;
  busy: boolean;
}) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [schedule, setSchedule] = useState('Once daily');
  const add = () => {
    if (!name.trim() || !dose.trim()) {
      Alert.alert('Add a personal entry', 'Enter a name and dose description.');
      return;
    }
    onAdd({ name: name.trim(), dose: dose.trim(), schedule });
    setName(''); setDose(''); setSchedule('Once daily'); setShowForm(false);
  };
  return (
    <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
      <AppHeader title="Medication" subtitle="Your personal reminder list." />
      <View style={styles.notice}><Text style={styles.noticeText}>Self-entered tracker only. HealthLog does not issue, verify, store or manage prescriptions.</Text></View>
      <Heading title="My medication list" action={showForm ? 'Close' : '＋ Add'} onAction={() => setShowForm(!showForm)} />
      {showForm ? (
        <Card>
          <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Vitamin D3" maxLength={80} />
          <Field label="Dose description" value={dose} onChangeText={setDose} placeholder="e.g. 1 capsule" maxLength={80} />
          <Text style={styles.fieldLabel}>Reminder frequency</Text>
          <View style={styles.chipWrap}>{['Once daily', 'Twice daily', 'As needed', 'Weekly'].map((v) => <Chip key={v} label={v} active={schedule === v} onPress={() => setSchedule(v)} />)}</View>
          <Button title="Save personal medication entry" onPress={add} busy={busy} />
        </Card>
      ) : null}
      {medications.filter((m) => m.status === 'active').length === 0 ? (
        <EmptyState title="No medication entries" body="Add only the personal reminders you choose to track. You can use HealthLog without this section." />
      ) : medications.filter((m) => m.status === 'active').map((medication) => (
        <Card key={medication.id}>
          <View style={styles.headingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{medication.name}</Text>
              <Text style={styles.cardSubtitle}>{medication.dose} · {medication.schedule}</Text>
            </View>
            <Text style={styles.statusPill}>{medication.todayOutcome ? (medication.todayOutcome === 'taken' ? 'Taken today' : 'Skipped today') : 'No log today'}</Text>
          </View>
          <View style={styles.buttonRow}>
            <Pressable onPress={() => onDose(medication.id, 'taken')} style={[styles.actionButton, styles.actionTaken]}><Text style={styles.actionTakenText}>✓ Taken</Text></Pressable>
            <Pressable onPress={() => onDose(medication.id, 'skipped')} style={[styles.actionButton, styles.actionSkipped]}><Text style={styles.actionSkippedText}>× Skipped</Text></Pressable>
            <Pressable onPress={() => Alert.alert('Remove entry?', 'This deletes this personal medication entry and its reminder history.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => onDelete(medication.id) }])} style={styles.actionButton}><Text style={styles.actionText}>Delete</Text></Pressable>
          </View>
        </Card>
      ))}
      <Text style={styles.smallNote}>Medication entries are user-owned reminders. They are not prescriptions and are never shared with a clinician through HealthLog.</Text>
    </ScrollView>
  );
}

function GpsWorkoutPanel({
  userId,
  vaultKey,
  onSave,
}: {
  userId: string;
  vaultKey: string;
  onSave: (value: WorkoutPayload, date: string) => Promise<boolean>;
}) {
  const [activity, setActivity] = useState('Walking');
  const [intensity, setIntensity] = useState<'Light' | 'Moderate' | 'Vigorous'>('Moderate');
  const [weight, setWeight] = useState('');
  const [draft, setDraft] = useState<GpsWorkoutDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const saved = await loadGpsDraft(userId, vaultKey);
        if (active) setDraft(saved);
      } catch {
        if (active) setError('Could not unlock the encrypted GPS workout session on this device.');
      }
    };
    load();
    const timer = setInterval(() => {
      setNow(Date.now());
      load();
    }, 3000);
    return () => { active = false; clearInterval(timer); };
  }, [userId, vaultKey]);

  const activeSeconds = draft
    ? draft.activeTimeSeconds + (draft.status === 'recording' && draft.lastResumedAt
      ? Math.max(0, (now - new Date(draft.lastResumedAt).getTime()) / 1000)
      : 0)
    : 0;
  const distance = draft ? gpsDistanceKm(draft.points) : 0;
  const calories = draft ? estimateActiveCalories(draft.type, draft.intensity, activeSeconds, draft.bodyWeightKg) : 0;

  const start = async () => {
    if (Platform.OS !== 'android') {
      Alert.alert('GPS workout', 'GPS workout recording is currently enabled in the Android app. Manual workout logging is still available on this device.');
      return;
    }
    const kg = Number(weight);
    if (!Number.isFinite(kg) || kg < 25 || kg > 250) {
      Alert.alert('Body weight needed', 'Enter your weight between 25 and 250 kg to estimate active calories. It is kept only in this encrypted, in-progress session.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (!(await Location.hasServicesEnabledAsync())) throw new Error('Turn on your phone location services to start GPS tracking.');
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('Precise location permission is required for route tracking. You can still log a workout manually.');
      const newDraft: GpsWorkoutDraft = {
        type: activity,
        intensity,
        bodyWeightKg: kg,
        startedAt: new Date().toISOString(),
        lastResumedAt: new Date().toISOString(),
        activeTimeSeconds: 0,
        status: 'recording',
        points: [],
      };
      await saveGpsDraft(userId, vaultKey, newDraft);
      await Location.startLocationUpdatesAsync(GPS_TASK_NAME, {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 5000,
        distanceInterval: 5,
        pausesUpdatesAutomatically: false,
        foregroundService: {
          notificationTitle: 'Health Log · GPS workout active',
          notificationBody: 'Your route is being recorded. Return to Health Log to pause or finish.',
          killServiceOnDestroy: false,
        },
      });
      setDraft(newDraft);
    } catch (e) {
      setError(errorMessage(e));
      await AsyncStorage.removeItem(GPS_SESSION_STORAGE_KEY).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const pause = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const elapsed = draft.activeTimeSeconds + (draft.status === 'recording' && draft.lastResumedAt
        ? Math.max(0, (Date.now() - new Date(draft.lastResumedAt).getTime()) / 1000)
        : 0);
      const paused: GpsWorkoutDraft = { ...draft, status: 'paused', lastResumedAt: null, activeTimeSeconds: elapsed };
      if (await Location.hasStartedLocationUpdatesAsync(GPS_TASK_NAME)) await Location.stopLocationUpdatesAsync(GPS_TASK_NAME);
      await saveGpsDraft(userId, vaultKey, paused);
      setDraft(paused);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const resume = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      if (!(await Location.hasServicesEnabledAsync())) throw new Error('Turn on location services to resume.');
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('Location permission is required to resume.');
      const resumed: GpsWorkoutDraft = { ...draft, status: 'recording', lastResumedAt: new Date().toISOString() };
      await saveGpsDraft(userId, vaultKey, resumed);
      await Location.startLocationUpdatesAsync(GPS_TASK_NAME, {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 5000,
        distanceInterval: 5,
        pausesUpdatesAutomatically: false,
        foregroundService: {
          notificationTitle: 'Health Log · GPS workout active',
          notificationBody: 'Your route is being recorded. Return to Health Log to pause or finish.',
          killServiceOnDestroy: false,
        },
      });
      setDraft(resumed);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const stopAndSave = async () => {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      const elapsed = draft.activeTimeSeconds + (draft.status === 'recording' && draft.lastResumedAt
        ? Math.max(0, (Date.now() - new Date(draft.lastResumedAt).getTime()) / 1000)
        : 0);
      const finalDraft = { ...draft, status: 'paused' as const, lastResumedAt: null, activeTimeSeconds: elapsed };
      if (await Location.hasStartedLocationUpdatesAsync(GPS_TASK_NAME)) await Location.stopLocationUpdatesAsync(GPS_TASK_NAME);
      await saveGpsDraft(userId, vaultKey, finalDraft);
      const km = gpsDistanceKm(finalDraft.points);
      const caloriesKcal = estimateActiveCalories(finalDraft.type, finalDraft.intensity, elapsed, finalDraft.bodyWeightKg);
      const payload: WorkoutPayload = {
        type: finalDraft.type,
        durationMinutes: Math.max(1, Math.round(elapsed / 60)),
        activeTimeSeconds: Math.round(elapsed),
        intensity: finalDraft.intensity,
        distanceKm: km > 0 ? km : undefined,
        estimatedCaloriesKcal: caloriesKcal,
        trackingSource: 'gps',
        gpsRoute: finalDraft.points,
        notes: 'GPS route recorded on this device.',
      };
      const saved = await onSave(payload, todayKey());
      if (saved) {
        await AsyncStorage.removeItem(GPS_SESSION_STORAGE_KEY);
        setDraft(null);
      } else {
        setDraft(finalDraft);
        setError('Your GPS workout is safely preserved on this device. Try saving again when online.');
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Heading title="GPS activity tracker" />
      {!draft ? (
        <>
          <Text style={styles.cardSubtitle}>For Free and Premium users. Start a workout to record route, distance, active time and estimated calories. Location is requested only when you start.</Text>
          <Text style={styles.fieldLabel}>Activity</Text>
          <View style={styles.chipWrap}>{workoutTypes.map((v) => <Chip key={v} label={v} active={activity === v} onPress={() => setActivity(v)} />)}</View>
          <Text style={styles.fieldLabel}>Intensity</Text>
          <View style={styles.chipWrap}>{(['Light', 'Moderate', 'Vigorous'] as const).map((v) => <Chip key={v} label={v} active={intensity === v} onPress={() => setIntensity(v)} />)}</View>
          <Field label="Weight (kg) · to estimate active calories" value={weight} onChangeText={setWeight} placeholder="e.g. 70" keyboardType="decimal-pad" />
          <Button title="Start GPS workout" onPress={start} busy={busy} />
        </>
      ) : (
        <>
          <View style={styles.headingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{draft.type} · {draft.status === 'recording' ? 'Recording route' : 'Paused'}</Text>
              <Text style={styles.cardSubtitle}>{draft.points.length} GPS points · {draft.intensity} intensity</Text>
            </View>
            <Text style={styles.trendBadge}>{draft.status === 'recording' ? 'LIVE' : 'PAUSED'}</Text>
          </View>
          <View style={styles.metricGrid}>
            <View style={styles.metricCard}><Text style={styles.metricLabel}>Active time</Text><Text style={styles.metricValue}>{formatActiveTime(activeSeconds)}</Text></View>
            <View style={styles.metricCard}><Text style={styles.metricLabel}>Distance</Text><Text style={styles.metricValue}>{distance.toFixed(2)} km</Text></View>
            <View style={styles.metricCard}><Text style={styles.metricLabel}>Active kcal · est.</Text><Text style={styles.metricValue}>{calories}</Text></View>
          </View>
          <View style={styles.buttonRow}>
            {draft.status === 'recording'
              ? <Button title="Pause" onPress={pause} secondary busy={busy} />
              : <Button title="Resume" onPress={resume} secondary busy={busy} />}
            <Button title="Stop & save" onPress={stopAndSave} busy={busy} />
          </View>
          <Text style={styles.smallNote}>Your route is encrypted on this device and in your saved workout. Stop or pause to end location updates.</Text>
        </>
      )}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <Text style={styles.smallNote}>Calories are estimates using activity type, intensity, duration and the weight entered. GPS distance can vary with signal quality.</Text>
    </Card>
  );
}

function WorkoutsScreen({
  workouts,
  onAdd,
  onDelete,
  busy,
  userId,
  vaultKey,
}: {
  workouts: WorkoutEntry[];
  onAdd: (value: WorkoutPayload, date: string) => Promise<boolean>;
  onDelete: (id: string) => void;
  busy: boolean;
  userId: string;
  vaultKey: string;
}) {
  const [showForm, setShowForm] = useState(false);
  const [type, setType] = useState('Strength');
  const [duration, setDuration] = useState('45');
  const [intensity, setIntensity] = useState<'Light' | 'Moderate' | 'Vigorous'>('Moderate');
  const [distance, setDistance] = useState('');
  const [date, setDate] = useState(todayKey());
  const [notes, setNotes] = useState('');
  const recent = workouts.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const week = workouts.filter((item) => {
    const days = Math.floor((new Date(todayKey() + 'T00:00:00').getTime() - new Date(item.date + 'T00:00:00').getTime()) / 86400000);
    return days >= 0 && days < 7;
  });
  const total = week.reduce((sum, item) => sum + item.durationMinutes, 0);
  const add = () => {
    const mins = Number(duration);
    const km = distance.trim() ? Number(distance) : undefined;
    if (!Number.isInteger(mins) || mins < 1 || mins > 720) {
      Alert.alert('Check duration', 'Enter a duration from 1 to 720 minutes.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date + 'T00:00:00').getTime())) {
      Alert.alert('Check date', 'Use the date format YYYY-MM-DD.');
      return;
    }
    if (km !== undefined && (!Number.isFinite(km) || km <= 0 || km > 1000)) {
      Alert.alert('Check distance', 'Enter a positive distance in kilometres, or leave it blank.');
      return;
    }
    onAdd({ type, durationMinutes: mins, intensity, distanceKm: km, notes: notes.trim() }, date);
    setDuration('45'); setIntensity('Moderate'); setDistance(''); setNotes(''); setDate(todayKey()); setShowForm(false);
  };
  return (
    <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
      <AppHeader title="Workouts" subtitle="Your movement, your way." />
      <View style={styles.greetingBlock}>
        <Text style={styles.eyebrow}>FREE ACTIVITY TRACKER · FREE + PREMIUM</Text>
        <Text style={styles.greeting}>Every move counts.</Text>
        <Text style={styles.body}>Manual activity logging is free. GPS workouts add route, distance, active time and estimated active calories for both plans.</Text>
      </View>
      <GpsWorkoutPanel userId={userId} vaultKey={vaultKey} onSave={onAdd} />
      <View style={styles.greetingBlock}>
        <Text style={styles.eyebrow}>PERSONAL ACTIVITY LOG</Text>
        <Text style={styles.greeting}>Keep moving at your pace.</Text>
        <Text style={styles.body}>Record your own sessions. No wearable or calorie estimates required.</Text>
      </View>
      <View style={styles.workoutSummary}>
        <View><Text style={styles.whiteEyebrow}>LAST 7 DAYS</Text><Text style={styles.workoutTotal}>{prettyHours(total)}</Text><Text style={styles.whiteSub}>Recorded activity time</Text></View>
        <View style={styles.workoutSummarySide}><Text style={styles.workoutCount}>{week.length}</Text><Text style={styles.whiteSub}>sessions</Text></View>
      </View>
      <Card>
        <Heading title="Weekly activity" />
        <WorkoutWeekChart workouts={workouts} />
      </Card>
      <Heading title="Workout history" action={showForm ? 'Close' : '＋ Add workout'} onAction={() => setShowForm(!showForm)} />
      {showForm ? (
        <Card>
          <Text style={styles.fieldLabel}>Workout type</Text>
          <View style={styles.chipWrap}>{workoutTypes.map((v) => <Chip key={v} label={v} active={type === v} onPress={() => setType(v)} />)}</View>
          <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder="2026-12-17" />
          <Field label="Duration (minutes)" value={duration} onChangeText={setDuration} keyboardType="number-pad" placeholder="45" />
          <Text style={styles.fieldLabel}>Intensity</Text>
          <View style={styles.chipWrap}>{(['Light', 'Moderate', 'Vigorous'] as const).map((v) => <Chip key={v} label={v} active={intensity === v} onPress={() => setIntensity(v)} />)}</View>
          <Field label="Distance in km (optional)" value={distance} onChangeText={setDistance} keyboardType="decimal-pad" placeholder="e.g. 5.2" />
          <Field label="Notes (optional)" value={notes} onChangeText={setNotes} placeholder="Route, routine or personal note" multiline maxLength={500} />
          <Button title="Save workout" onPress={add} busy={busy} />
        </Card>
      ) : null}
      {recent.length === 0 ? <EmptyState title="No workouts recorded" body="Add a walk, strength session, cycle, yoga practice, climb or any other movement you want to remember." /> : recent.map((item) => (
        <Card key={item.id}>
          <View style={styles.headingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{item.type}</Text>
              <Text style={styles.cardSubtitle}>{dateLabel(item.date)} · {item.intensity}</Text>
            </View>
            <Text style={styles.workoutDuration}>{prettyHours(item.durationMinutes)}</Text>
          </View>
          {item.distanceKm ? <Text style={styles.cardSubtitle}>Distance · {item.distanceKm} km{item.trackingSource === 'gps' ? ' · GPS route saved' : ''}</Text> : null}
          {item.activeTimeSeconds ? <Text style={styles.cardSubtitle}>Active time · {formatActiveTime(item.activeTimeSeconds)}</Text> : null}
          {item.estimatedCaloriesKcal !== undefined ? <Text style={styles.cardSubtitle}>Estimated active calories · {item.estimatedCaloriesKcal} kcal</Text> : null}
          {item.notes ? <Text style={styles.noteText}>{item.notes}</Text> : null}
          <Text onPress={() => Alert.alert('Delete workout?', 'This permanently removes this workout entry.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => onDelete(item.id) }])} style={styles.deleteLink}>Delete entry</Text>
        </Card>
      ))}
      <Text style={styles.smallNote}>Workout attributes: type, date, duration, intensity, optional distance and notes. No calories are guessed or presented as measured values.</Text>
    </ScrollView>
  );
}

function AppointmentsScreen({ appointments, onRefresh, refreshing }: { appointments: AppointmentEntry[]; onRefresh: () => void; refreshing: boolean }) {
  const upcoming = appointments.filter((item) => new Date(item.starts_at).getTime() >= Date.now() && !['cancelled', 'expired'].includes(item.booking_status));
  const previous = appointments.filter((item) => !upcoming.includes(item));
  return (
    <ScrollView contentContainerStyle={styles.screenContent}>
      <AppHeader title="Appointments" subtitle="SutoHealth booking history only." />
      <View style={styles.notice}><Text style={styles.noticeText}>This screen contains booking details only. It never displays consultation intake, clinical notes, diagnoses or prescriptions.</Text></View>
      <Heading title="Upcoming" action="Refresh" onAction={onRefresh} />
      {upcoming.length === 0 ? <EmptyState title="No upcoming bookings linked" body="Bookings made with the same verified mobile number can appear here after account linking. Only the doctor, date/time, reference and status are shown." /> : upcoming.map((item) => <AppointmentCard key={item.booking_reference} item={item} />)}
      <Heading title="Previous bookings" />
      {previous.length === 0 ? <Text style={styles.cardSubtitle}>No previous booking metadata is linked to this account yet.</Text> : previous.map((item) => <AppointmentCard key={item.booking_reference} item={item} />)}
      <Text style={styles.smallNote}>Booking history is read-only. HealthLog cannot create, change, pay for or cancel a booking from this screen.</Text>
    </ScrollView>
  );
}
function AppointmentCard({ item }: { item: AppointmentEntry }) {
  return (
    <Card>
      <Text style={styles.cardTitle}>{item.doctor_display_name || 'SutoHealth appointment'}</Text>
      <Text style={styles.cardSubtitle}>{dateTimeLabel(item.starts_at)}</Text>
      <View style={styles.headingRow}>
        <Text style={styles.cardSubtitle}>Reference · {item.booking_reference}</Text>
        <Text style={styles.trendBadge}>{item.booking_status.replace(/_/g, ' ')}</Text>
      </View>
    </Card>
  );
}

function ProfileScreen({
  name,
  email,
  onSaveName,
  onExport,
  onClear,
  onSignOut,
  saving,
}: {
  name: string;
  email: string;
  onSaveName: (value: string) => void;
  onExport: () => void;
  onClear: () => void;
  onSignOut: () => void;
  saving: boolean;
}) {
  const [draft, setDraft] = useState(name);
  useEffect(() => setDraft(name), [name]);
  return (
    <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
      <AppHeader title="Profile" subtitle="Your account and privacy controls." name={name} />
      <Card style={styles.profileCard}>
        <View style={styles.largeAvatar}><Text style={styles.largeAvatarText}>{(name?.[0] || 'H').toUpperCase()}</Text></View>
        <Text style={styles.profileName}>{name || 'HealthLog member'}</Text>
        <Text style={styles.cardSubtitle}>{email || 'Verified email account'}</Text>
        <View style={styles.encryptedPill}><Text style={styles.encryptedText}>PRIVATE VAULT · ENCRYPTED</Text></View>
      </Card>
      <Card>
        <Heading title="Personal details" />
        <Field label="Display name" value={draft} onChangeText={setDraft} placeholder="Your name" maxLength={80} />
        <Button title="Save display name" onPress={() => onSaveName(draft.trim())} busy={saving} />
      </Card>
      <Card>
        <Heading title="Your privacy" />
        <Text style={styles.cardSubtitle}>Wellness, medication tracker and workout content is encrypted on this device before upload. Your vault passphrase is never sent to SutoHealth. Booking history is limited to appointment metadata.</Text>
        <Button title="Export my HealthLog data" onPress={onExport} secondary />
        <Button title="Withdraw consent and clear my personal logs" onPress={onClear} danger />
      </Card>
      <Card>
        <Text style={styles.cardTitle}>Optional private journal</Text>
        <Text style={styles.cardSubtitle}>The adults-only intimacy journal remains disabled. It will not be enabled until encrypted local-only storage and biometric locking are implemented and reviewed.</Text>
      </Card>
      <Button title="Sign out" onPress={onSignOut} secondary />
      <Text style={styles.smallNote}>Deleting HealthLog tracking data does not cancel SutoHealth appointments. Account deletion is a separate request and does not alter booking records.</Text>
    </ScrollView>
  );
}

function decodeData(raw: any, userId: string, key: string) {
  const wellness: WellnessEntry[] = [];
  const medications: MedicationEntry[] = [];
  const workouts: WorkoutEntry[] = [];
  const doses: DoseEntry[] = [];
  const unreadable = 0;

  for (const row of raw?.wellness ?? []) {
    if (!String(row.ciphertext ?? '').startsWith('HLV1:')) continue;
    const value = decryptPayload<WellnessPayload>(userId, key, 'wellness', row as EncryptedPayload);
    wellness.push({ ...value, id: row.id, date: row.date, createdAt: row.created_at });
  }
  for (const row of raw?.medications ?? []) {
    if (row.entry_source !== 'patient' || row.status !== 'active' || !String(row.ciphertext ?? '').startsWith('HLV1:')) continue;
    const value = decryptPayload<MedicationPayload>(userId, key, 'medication', row as EncryptedPayload);
    medications.push({ ...value, id: row.id, status: row.status, createdAt: row.created_at });
  }
  for (const row of raw?.workouts ?? []) {
    if (!String(row.ciphertext ?? '').startsWith('HLV1:')) continue;
    const value = decryptPayload<WorkoutPayload>(userId, key, 'workout', row as EncryptedPayload);
    workouts.push({ ...value, id: row.id, date: row.date, createdAt: row.created_at });
  }
  for (const row of raw?.doses ?? []) doses.push(row as DoseEntry);

  const today = todayKey();
  const withTodayStatus = medications.map((medication) => {
    const current = doses
      .filter((dose) => dose.medication_id === medication.id && dose.scheduled_for.slice(0, 10) === today)
      .sort((a, b) => b.logged_at.localeCompare(a.logged_at))[0];
    return { ...medication, todayOutcome: current?.outcome };
  });

  return {
    wellness: wellness.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    medications: withTodayStatus,
    workouts: workouts.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    doses,
    unreadable,
  };
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [phase, setPhase] = useState<'loading' | 'signed_out' | 'consent' | 'vault' | 'app'>('loading');
  const [consentBusy, setConsentBusy] = useState(false);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultError, setVaultError] = useState('');
  const [vaultHasData, setVaultHasData] = useState(false);
  const [vaultKey, setVaultKey] = useState('');
  const [dataError, setDataError] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('Home');
  const [displayName, setDisplayName] = useState('');
  const [wellness, setWellness] = useState<WellnessEntry[]>([]);
  const [medications, setMedications] = useState<MedicationEntry[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>([]);
  const [doses, setDoses] = useState<DoseEntry[]>([]);
  const [appointments, setAppointments] = useState<AppointmentEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [unreadableCount, setUnreadableCount] = useState(0);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) setDataError(error.message);
      setSession(data.session);
      setAuthReady(true);
    }).catch((error) => {
      if (mounted) {
        setDataError(errorMessage(error));
        setAuthReady(true);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const refreshAppointmentHistory = useCallback(async () => {
    const { data: linkData, error: linkError } = await supabase.rpc('healthlog_link_my_appointments');
    if (linkError && !linkError.message.includes('verified_contact_required')) {
      throw linkError;
    }
    const { data, error } = await supabase.rpc('healthlog_my_appointments');
    if (error) throw error;
    setAppointments((data ?? []) as AppointmentEntry[]);
    return linkData;
  }, []);

  const decodeAndSet = useCallback((raw: any, userId: string, key: string) => {
    const parsed = decodeData(raw, userId, key);
    setWellness(parsed.wellness);
    setMedications(parsed.medications);
    setWorkouts(parsed.workouts);
    setDoses(parsed.doses);
    setUnreadableCount(parsed.unreadable);
  }, []);

  const initialiseSignedInUser = useCallback(async (current: Session) => {
    setPhase('loading');
    setDataError('');
    setDisplayName(String(current.user.user_metadata?.full_name ?? ''));
    try {
      const { data: consent, error: consentError } = await supabase.rpc('healthlog_has_required_consent');
      if (consentError) throw consentError;
      if (!consent) {
        setPhase('consent');
        return;
      }

      const { data: raw, error: dataLoadError } = await supabase.rpc('healthlog_get_my_data');
      if (dataLoadError) throw dataLoadError;
      const rows = raw ?? {};
      const hasRecords = ['wellness', 'medications', 'workouts'].some((key) => Array.isArray(rows[key]) && rows[key].some((row: any) => String(row.ciphertext ?? '').startsWith('HLV1:')));
      setVaultHasData(hasRecords);

      const storedKey = await getStoredVaultKey(current.user.id);
      if (storedKey) {
        try {
          decodeAndSet(rows, current.user.id, storedKey);
          setVaultKey(storedKey);
          await refreshAppointmentHistory().catch(() => setAppointments([]));
          setPhase('app');
          return;
        } catch {
          setVaultError('This device key did not unlock the saved records. Enter your recovery passphrase below.');
        }
      }
      setPhase('vault');
    } catch (error) {
      setDataError(errorMessage(error));
      setPhase('consent');
    }
  }, [decodeAndSet, refreshAppointmentHistory]);

  useEffect(() => {
    if (!authReady) return;
    if (!session) {
      setPhase('signed_out');
      setVaultKey('');
      setWellness([]); setMedications([]); setWorkouts([]); setDoses([]); setAppointments([]);
      return;
    }
    initialiseSignedInUser(session);
  }, [authReady, session?.user.id, initialiseSignedInUser]);

  const acceptConsent = async () => {
    setConsentBusy(true);
    setDataError('');
    try {
      const { error } = await supabase.rpc('healthlog_accept_consent', { p_policy_version: POLICY_VERSION });
      if (error) throw error;
      if (session) await initialiseSignedInUser(session);
    } catch (error) {
      setDataError(errorMessage(error));
    } finally {
      setConsentBusy(false);
    }
  };

  const unlockVault = async (passphrase: string, confirmation: string) => {
    if (!session) return;
    if (passphrase.length < 12) {
      setVaultError('Use at least 12 characters for your private vault passphrase.');
      return;
    }
    if (!vaultHasData && passphrase !== confirmation) {
      setVaultError('The two passphrases do not match.');
      return;
    }
    setVaultBusy(true);
    setVaultError('');
    try {
      const key = deriveVaultKey(session.user.id, passphrase);
      const { data: raw, error } = await supabase.rpc('healthlog_get_my_data');
      if (error) throw error;
      const decoded = decodeData(raw ?? {}, session.user.id, key);
      await storeVaultKey(session.user.id, key);
      decodeAndSet(raw ?? {}, session.user.id, key);
      setVaultKey(key);
      setUnreadableCount(decoded.unreadable);
      await refreshAppointmentHistory().catch(() => setAppointments([]));
      setPhase('app');
    } catch (error) {
      setVaultError(errorMessage(error));
    } finally {
      setVaultBusy(false);
    }
  };

  const saveWellness = async (value: WellnessPayload) => {
    if (!session || !vaultKey) return;
    setSaving(true);
    try {
      const encrypted = await encryptPayload(session.user.id, vaultKey, 'wellness', value);
      const { data, error } = await supabase.rpc('healthlog_save_wellness', {
        p_checkin_date: todayKey(),
        p_ciphertext: encrypted.ciphertext,
        p_iv: encrypted.iv,
        p_tag: encrypted.tag,
      });
      if (error) throw error;
      setWellness((current) => [{ ...value, id: data, date: todayKey(), createdAt: new Date().toISOString() }, ...current]);
      Alert.alert('Saved securely', 'Your wellness check-in is encrypted and saved to your account.');
    } catch (error) {
      Alert.alert('Could not save check-in', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const addMedication = async (value: MedicationPayload) => {
    if (!session || !vaultKey) return;
    setSaving(true);
    try {
      const encrypted = await encryptPayload(session.user.id, vaultKey, 'medication', value);
      const { data, error } = await supabase.rpc('healthlog_save_medication', {
        p_ciphertext: encrypted.ciphertext,
        p_iv: encrypted.iv,
        p_tag: encrypted.tag,
      });
      if (error) throw error;
      setMedications((current) => [{ ...value, id: data, status: 'active', createdAt: new Date().toISOString() }, ...current]);
    } catch (error) {
      Alert.alert('Could not save entry', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const logMedicationDose = async (medicationId: string, outcome: 'taken' | 'skipped') => {
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc('healthlog_log_medication_dose', {
        p_medication_id: medicationId,
        p_scheduled_for: new Date().toISOString(),
        p_outcome: outcome,
      });
      if (error) throw error;
      const item: DoseEntry = {
        id: data,
        medication_id: medicationId,
        scheduled_for: new Date().toISOString(),
        outcome,
        logged_at: new Date().toISOString(),
      };
      setDoses((current) => [item, ...current]);
      setMedications((current) => current.map((med) => med.id === medicationId ? { ...med, todayOutcome: outcome } : med));
    } catch (error) {
      Alert.alert('Could not update reminder', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const addWorkout = async (value: WorkoutPayload, date: string): Promise<boolean> => {
    if (!session || !vaultKey) return false;
    setSaving(true);
    try {
      const encrypted = await encryptPayload(session.user.id, vaultKey, 'workout', value);
      const { data, error } = await supabase.rpc('healthlog_save_workout', {
        p_activity_date: date,
        p_ciphertext: encrypted.ciphertext,
        p_iv: encrypted.iv,
        p_tag: encrypted.tag,
      });
      if (error) throw error;
      setWorkouts((current) => [{ ...value, id: data, date, createdAt: new Date().toISOString() }, ...current]);
      Alert.alert('Workout saved', 'Your workout, GPS route and activity estimates are encrypted and saved to your account.');
      return true;
    } catch (error) {
      Alert.alert('Could not save workout', errorMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const deleteRecord = async (kind: 'wellness' | 'medication' | 'workout', id: string) => {
    const { error } = await supabase.rpc('healthlog_delete_my_record', { p_kind: kind, p_id: id });
    if (error) {
      Alert.alert('Could not delete entry', error.message);
      return;
    }
    if (kind === 'wellness') setWellness((current) => current.filter((item) => item.id !== id));
    if (kind === 'medication') {
      setMedications((current) => current.filter((item) => item.id !== id));
      setDoses((current) => current.filter((item) => item.medication_id !== id));
    }
    if (kind === 'workout') setWorkouts((current) => current.filter((item) => item.id !== id));
  };

  const saveProfileName = async (value: string) => {
    setProfileSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: value } });
      if (error) throw error;
      setDisplayName(value);
      Alert.alert('Profile updated', 'Your display name has been saved.');
    } catch (error) {
      Alert.alert('Could not update profile', errorMessage(error));
    } finally {
      setProfileSaving(false);
    }
  };

  const exportData = async () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'HealthLog by Suto',
      scope: 'Personal wellness, self-entered medication tracker, workouts and booking metadata only.',
      wellness,
      medications,
      medicationDoseLogs: doses,
      workouts,
      appointments,
    };
    await Share.share({ message: JSON.stringify(payload, null, 2), title: 'HealthLog personal data export' });
  };

  const clearData = () => {
    Alert.alert(
      'Withdraw consent and clear personal logs?',
      'This permanently deletes your HealthLog wellness check-ins, self-entered medication entries, dose logs and workouts. SutoHealth appointment bookings are not deleted or changed. You will be signed out.',
      [
        { text: 'Keep my data', style: 'cancel' },
        {
          text: 'Withdraw and clear',
          style: 'destructive',
          onPress: async () => {
            if (!session) return;
            try {
              const { error } = await supabase.rpc('healthlog_withdraw_consent_and_clear_data', { p_policy_version: POLICY_VERSION });
              if (error) throw error;
              await clearVaultKey(session.user.id);
              await supabase.auth.signOut();
              setWellness([]); setMedications([]); setWorkouts([]); setDoses([]);
            } catch (error) {
              Alert.alert('Could not clear data', errorMessage(error));
            }
          },
        },
      ],
    );
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) Alert.alert('Sign out failed', error.message);
  };

  const refreshAppointments = async () => {
    try {
      await refreshAppointmentHistory();
    } catch (error) {
      Alert.alert('Could not refresh bookings', errorMessage(error));
    }
  };

  if (!authReady || phase === 'loading') {
    return (
      <SafeAreaProvider><SafeAreaView style={styles.safe}><StatusBar barStyle="dark-content" /><View style={styles.loading}><ActivityIndicator size="large" color={C.terracotta} /><Text style={styles.loadingText}>Opening your private HealthLog…</Text></View></SafeAreaView></SafeAreaProvider>
    );
  }
  if (phase === 'signed_out' || !session) return <SafeAreaProvider><AuthScreen /></SafeAreaProvider>;
  if (phase === 'consent') return <SafeAreaProvider><ConsentScreen onAccept={acceptConsent} onSignOut={signOut} busy={consentBusy} error={dataError} /></SafeAreaProvider>;
  if (phase === 'vault') return <SafeAreaProvider><VaultScreen hasData={vaultHasData} error={vaultError} onUnlock={unlockVault} onSignOut={signOut} busy={vaultBusy} /></SafeAreaProvider>;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.appShell}>
          {dataError ? <Pressable onPress={() => setDataError('')} style={styles.errorBanner}><Text style={styles.errorBannerText}>{dataError}  ×</Text></Pressable> : null}
          {unreadableCount > 0 ? <View style={styles.notice}><Text style={styles.noticeText}>{unreadableCount} older encrypted item(s) could not be opened with this vault key. They were left untouched.</Text></View> : null}
          <View style={styles.appBody}>
            {activeTab === 'Home' && <HomeScreen name={displayName} wellness={wellness} medications={medications} workouts={workouts} setTab={setActiveTab} />}
            {activeTab === 'Wellness' && <WellnessScreen entries={wellness} onSave={saveWellness} saving={saving} />}
            {activeTab === 'Medication' && <MedicationScreen medications={medications} onAdd={addMedication} onDose={logMedicationDose} onDelete={(id) => deleteRecord('medication', id)} busy={saving} />}
            {activeTab === 'Workouts' && <WorkoutsScreen workouts={workouts} onAdd={addWorkout} onDelete={(id) => deleteRecord('workout', id)} busy={saving} userId={session.user.id} vaultKey={vaultKey} />}
            {activeTab === 'Appointments' && <AppointmentsScreen appointments={appointments} onRefresh={refreshAppointments} refreshing={false} />}
            {activeTab === 'Profile' && <ProfileScreen name={displayName} email={session.user.email ?? ''} onSaveName={saveProfileName} onExport={exportData} onClear={clearData} onSignOut={signOut} saving={profileSaving} />}
          </View>
          <TabBar active={activeTab} onChange={setActiveTab} />
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.background },
  appShell: { flex: 1, backgroundColor: C.background },
  appBody: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { color: C.mutedText, fontSize: 13 },
  authPage: { flexGrow: 1, padding: 18, justifyContent: 'center' },
  authCard: { padding: 24, borderRadius: 28 },
  logo: { width: 178, height: 55, marginBottom: 22 },
  kicker: { alignSelf: 'flex-start', backgroundColor: C.peach, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7, marginBottom: 15 },
  kickerText: { color: C.darkTerracotta, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  heroTitle: { color: C.ink, fontSize: 30, lineHeight: 36, fontWeight: '900', letterSpacing: -0.8, marginBottom: 9 },
  body: { color: C.mutedText, fontSize: 13, lineHeight: 20, marginBottom: 12 },
  disclaimer: { color: C.mutedText, fontSize: 10, lineHeight: 16, textAlign: 'center', paddingHorizontal: 24, marginTop: 12 },
  fieldWrap: { marginTop: 12 },
  fieldLabel: { color: C.ink, fontSize: 11, fontWeight: '800', marginBottom: 7 },
  input: { minHeight: 48, borderWidth: 1, borderColor: C.line, borderRadius: 13, backgroundColor: C.background, paddingHorizontal: 13, color: C.ink, fontSize: 14 },
  inputMultiline: { minHeight: 82, textAlignVertical: 'top', paddingTop: 12 },
  button: { minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: C.ink, paddingHorizontal: 16, marginTop: 12 },
  buttonSecondary: { backgroundColor: C.peach },
  buttonDanger: { backgroundColor: C.dangerBg },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: C.white, fontSize: 13, fontWeight: '800' },
  buttonTextSecondary: { color: C.darkTerracotta },
  buttonTextDanger: { color: C.danger },
  smallNote: { color: C.mutedText, fontSize: 10, lineHeight: 16, marginTop: 14, textAlign: 'center' },
  notice: { backgroundColor: C.sage, borderRadius: 12, padding: 12, marginVertical: 9 },
  noticeText: { color: C.ink, fontSize: 11, lineHeight: 17 },
  errorText: { color: C.danger, fontSize: 12, lineHeight: 18, marginTop: 11 },
  errorBanner: { backgroundColor: C.dangerBg, paddingHorizontal: 14, paddingVertical: 8 },
  errorBannerText: { color: C.danger, fontSize: 11, fontWeight: '700' },
  textAction: { color: C.darkTerracotta, fontSize: 11, fontWeight: '800' },
  textActionCenter: { color: C.darkTerracotta, fontSize: 12, fontWeight: '800', textAlign: 'center', marginTop: 15 },
  showPassword: { alignSelf: 'flex-end', paddingVertical: 8 },
  policyBlock: { backgroundColor: C.background, borderRadius: 15, padding: 13, marginVertical: 14 },
  policyRow: { flexDirection: 'row', gap: 9, marginVertical: 7, alignItems: 'flex-start' },
  policyTick: { color: C.terracotta, fontWeight: '900', fontSize: 15, marginTop: -1 },
  policyText: { color: C.mutedText, fontSize: 11, lineHeight: 17, flex: 1 },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginVertical: 15 },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: C.terracotta, borderRadius: 6, marginTop: 1, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: C.terracotta },
  checkboxTick: { color: C.white, fontSize: 14, fontWeight: '900' },
  consentText: { color: C.ink, fontSize: 11, lineHeight: 17, flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 58, marginBottom: 11 },
  headerTitle: { color: C.ink, fontSize: 23, fontWeight: '900', letterSpacing: -0.5 },
  headerSubtitle: { color: C.mutedText, fontSize: 11, marginTop: 3 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.peach, alignItems: 'center', justifyContent: 'center', marginLeft: 10 },
  avatarText: { color: C.darkTerracotta, fontWeight: '900', fontSize: 16 },
  screenContent: { paddingHorizontal: 17, paddingTop: 8, paddingBottom: 24 },
  greetingBlock: { marginBottom: 18 },
  eyebrow: { color: C.terracotta, fontSize: 9, fontWeight: '900', letterSpacing: 1.2, marginBottom: 7 },
  greeting: { color: C.ink, fontSize: 27, lineHeight: 33, fontWeight: '900', letterSpacing: -0.7 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 11, marginTop: 4 },
  heading: { color: C.ink, fontSize: 16, fontWeight: '900' },
  card: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 19, padding: 15, marginBottom: 12 },
  cardTitle: { color: C.ink, fontSize: 14, fontWeight: '900' },
  cardSubtitle: { color: C.mutedText, fontSize: 11, lineHeight: 17, marginTop: 4 },
  cardFootnote: { color: C.mutedText, fontSize: 10, lineHeight: 15, marginTop: 9 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  metricCard: { width: '48.4%', minHeight: 118, borderRadius: 17, backgroundColor: C.sage, padding: 13 },
  peachSurface: { backgroundColor: C.peach },
  metricIcon: { color: C.darkTerracotta, fontSize: 18 },
  metricLabel: { color: C.mutedText, fontSize: 10, marginTop: 8 },
  metricValue: { color: C.ink, fontSize: 19, fontWeight: '900', marginTop: 3 },
  metricNote: { color: C.mutedText, fontSize: 9, marginTop: 3 },
  quickActionRow: { flexDirection: 'row', gap: 9 },
  quickAction: { flex: 1, backgroundColor: C.peach, borderRadius: 17, padding: 13 },
  quickActionIcon: { color: C.darkTerracotta, fontSize: 22 },
  quickActionTitle: { color: C.ink, fontSize: 12, fontWeight: '900', marginTop: 9 },
  quickActionSub: { color: C.mutedText, fontSize: 9, lineHeight: 14, marginTop: 3 },
  tabBar: { minHeight: 65, flexDirection: 'row', backgroundColor: C.card, borderTopColor: C.line, borderTopWidth: 1, justifyContent: 'space-around', alignItems: 'center', paddingHorizontal: 2, paddingBottom: Platform.OS === 'android' ? 4 : 0 },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  tabIconWrap: { minWidth: 33, height: 26, paddingHorizontal: 7, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tabIconWrapActive: { backgroundColor: C.peach },
  tabIcon: { color: C.mutedText, fontSize: 18, lineHeight: 22 },
  tabIconActive: { color: C.darkTerracotta, fontWeight: '900' },
  tabLabel: { color: C.mutedText, fontSize: 8, marginTop: 1, fontWeight: '700' },
  tabLabelActive: { color: C.darkTerracotta, fontWeight: '900' },
  chartRow: { height: 121, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 10 },
  chartCol: { flex: 1, alignItems: 'center', marginHorizontal: 4 },
  chartValue: { height: 14, fontSize: 8, color: C.mutedText, marginBottom: 4 },
  chartTrack: { height: 90, width: '100%', backgroundColor: C.background, borderRadius: 13, justifyContent: 'flex-end', overflow: 'hidden' },
  chartBar: { width: '100%', borderRadius: 13, backgroundColor: C.terracotta },
  chartDay: { fontSize: 9, color: C.mutedText, marginTop: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10, marginBottom: 4 },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.background, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 8 },
  chipActive: { backgroundColor: C.sage, borderColor: C.terracotta },
  chipText: { color: C.mutedText, fontSize: 10, fontWeight: '700' },
  chipTextActive: { color: C.darkTerracotta, fontWeight: '900' },
  softDivider: { height: 1, backgroundColor: C.line, marginVertical: 15 },
  waterCount: { color: C.darkTerracotta, fontSize: 15, fontWeight: '900' },
  waterControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, marginVertical: 12 },
  roundControl: { width: 37, height: 37, borderRadius: 19, backgroundColor: C.peach, alignItems: 'center', justifyContent: 'center' },
  roundText: { color: C.darkTerracotta, fontSize: 21, fontWeight: '900' },
  waterIcon: { color: C.terracotta, fontSize: 29 },
  ratingRow: { flexDirection: 'row', gap: 9, marginVertical: 12 },
  ratingDot: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.background },
  ratingSelected: { backgroundColor: C.ink, borderColor: C.ink },
  ratingText: { color: C.mutedText, fontSize: 12, fontWeight: '900' },
  trendBadge: { overflow: 'hidden', borderRadius: 16, backgroundColor: C.sage, paddingHorizontal: 9, paddingVertical: 6, color: C.darkTerracotta, fontSize: 9, fontWeight: '900' },
  noteText: { color: C.mutedText, fontSize: 11, lineHeight: 17, marginTop: 8 },
  emptyState: { alignItems: 'center', padding: 24, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 18, marginBottom: 12 },
  emptyIcon: { color: C.terracotta, fontSize: 28 },
  emptyTitle: { color: C.ink, fontWeight: '900', fontSize: 14, marginTop: 7 },
  emptyBody: { color: C.mutedText, fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 5 },
  statusPill: { backgroundColor: C.sage, color: C.darkTerracotta, fontSize: 9, borderRadius: 15, paddingHorizontal: 8, paddingVertical: 6, overflow: 'hidden', fontWeight: '900' },
  buttonRow: { flexDirection: 'row', gap: 7, marginTop: 14 },
  actionButton: { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: C.background, borderRadius: 10 },
  actionTaken: { backgroundColor: C.sage },
  actionSkipped: { backgroundColor: C.dangerBg },
  actionTakenText: { color: C.darkTerracotta, fontSize: 10, fontWeight: '900' },
  actionSkippedText: { color: C.danger, fontSize: 10, fontWeight: '900' },
  actionText: { color: C.mutedText, fontSize: 10, fontWeight: '900' },
  workoutSummary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: C.ink, borderRadius: 18, padding: 17, marginBottom: 15 },
  whiteEyebrow: { color: '#F3D8CA', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  workoutTotal: { color: C.white, fontSize: 26, fontWeight: '900', marginTop: 5 },
  whiteSub: { color: '#E8D9D0', fontSize: 10, marginTop: 3 },
  workoutSummarySide: { alignItems: 'flex-end' },
  workoutCount: { color: C.white, fontSize: 26, fontWeight: '900' },
  workoutDuration: { color: C.darkTerracotta, fontSize: 16, fontWeight: '900', marginLeft: 10 },
  deleteLink: { color: C.danger, fontWeight: '800', fontSize: 10, marginTop: 12, alignSelf: 'flex-end' },
  profileCard: { alignItems: 'center', paddingVertical: 24 },
  largeAvatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: C.peach, alignItems: 'center', justifyContent: 'center' },
  largeAvatarText: { color: C.darkTerracotta, fontSize: 26, fontWeight: '900' },
  profileName: { color: C.ink, fontSize: 20, fontWeight: '900', marginTop: 12 },
  encryptedPill: { backgroundColor: C.sage, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 7, marginTop: 12 },
  encryptedText: { color: C.darkTerracotta, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
});
