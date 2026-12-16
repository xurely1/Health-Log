import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { C, R } from './src/theme';
import type { Medication, Mood, Tab, UserRole, IntimacyEntry, IntimacyActivity, IntimacyFeeling } from './src/types';

const logo = require('./assets/healthlog-wordmark.png');
const moods: { label: Mood; face: string }[] = [
  { label: 'Happy', face: '☺' },
  { label: 'Normal', face: '◡' },
  { label: 'Low', face: '☹' },
  { label: 'Stressed', face: '〰' },
  { label: 'Anxious', face: '◌' },
];
const week = [
  { day: 'M', value: 52 },
  { day: 'T', value: 72 },
  { day: 'W', value: 48 },
  { day: 'T', value: 84 },
  { day: 'F', value: 63 },
  { day: 'S', value: 92 },
  { day: 'S', value: 76 },
];

function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <View style={[styles.wordmarkWrap, compact && { width: 156, height: 47 }]}>
      <Image source={logo} resizeMode="contain" style={styles.wordmarkImage} />
    </View>
  );
}

function Label({ children, style }: { children: React.ReactNode; style?: any }) {
  return <Text style={[styles.label, style]}>{children}</Text>;
}

function Card({ children, style }: { children: React.ReactNode; style?: any }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

function PrimaryButton({
  title,
  onPress,
  style,
  light = false,
}: {
  title: string;
  onPress: () => void;
  style?: any;
  light?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.primaryButton, light && styles.lightButton, style, pressed && { opacity: 0.86 }]}>
      <Text style={[styles.primaryButtonText, light && { color: C.primary }]}>{title}</Text>
    </Pressable>
  );
}

function SmallChip({ title, active, onPress }: { title: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{title}</Text>
    </Pressable>
  );
}

function DemoBanner() {
  return (
    <View style={styles.demoBanner}>
      <Text style={styles.demoBannerIcon}>ⓘ</Text>
      <Text style={styles.demoBannerText}>Preview mode · Sample data only · Sample data only · Not connected to SutoHealth bookings</Text>
    </View>
  );
}

function WelcomeScreen({ onPreview, onSignIn }: { onPreview: () => void; onSignIn: () => void }) {
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      <ScrollView contentContainerStyle={styles.welcomeContent} showsVerticalScrollIndicator={false}>
        <View style={styles.welcomeCard}>
          <Wordmark />
          <View style={styles.kicker}>
            <Text style={styles.kickerText}>YOUR PRIVATE HEALTH COMPANION</Text>
          </View>
          <Text style={styles.heroTitle}>
            A calm, private log for how you feel <Text style={styles.heroAccent}>every day.</Text>
          </Text>
          <Text style={styles.heroBody}>
            Keep your mood, sleep, medication and daily activity in one simple place. Anyone can use HealthLog, whether or not you are a SutoHealth patient.
          </Text>
          <View style={styles.benefitPanel}>
            {[
              'Mood and wellbeing check-ins',
              'Medicine list and dose history',
              'SutoHealth appointment history (booking details only)',
            ].map((item) => (
              <View key={item} style={styles.benefitRow}>
                <View style={styles.checkCircle}><Text style={styles.checkText}>✓</Text></View>
                <Text style={styles.benefitText}>{item}</Text>
              </View>
            ))}
          </View>
          <PrimaryButton title="Continue with phone" onPress={onSignIn} style={{ marginTop: 24 }} />
          <PrimaryButton title="Explore app preview" onPress={onPreview} light style={{ marginTop: 10 }} />
          <Text style={styles.welcomeFootnote}>A personal organiser, not a diagnostic or emergency service.</Text>
        </View>
        <Text style={styles.welcomePrivacy}>Your health information should stay private. Secure account sign-in will be enabled with the HealthLog backend.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Header({ title, subtitle }: { title?: string; subtitle?: string }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        {title ? <Text style={styles.headerTitle}>{title}</Text> : <Wordmark compact />}
        {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
      </View>
      <View style={styles.avatar}><Text style={styles.avatarText}>R</Text></View>
    </View>
  );
}

function MetricCard({ icon, title, value, note, tint = 'green' }: { icon: string; title: string; value: string; note: string; tint?: 'green' | 'peach' }) {
  return (
    <View style={[styles.metricCard, tint === 'peach' ? styles.peachSurface : styles.greenSurface]}>
      <Text style={[styles.metricIcon, tint === 'peach' && { color: C.terracotta }]}>{icon}</Text>
      <Text style={styles.metricTitle}>{title}</Text>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricNote}>{note}</Text>
    </View>
  );
}

function WeekChart() {
  return (
    <View style={styles.chartRow}>
      {week.map((item, index) => (
        <View key={`${item.day}-${index}`} style={styles.chartCol}>
          <View style={styles.chartTrack}>
            <View style={[styles.chartBar, { height: `${item.value}%` }]} />
          </View>
          <Text style={styles.chartDay}>{item.day}</Text>
        </View>
      ))}
    </View>
  );
}

function HomeScreen({
  role,
  medications,
  setTab,
}: {
  role: UserRole;
  medications: Medication[];
  setTab: (tab: Tab) => void;
}) {
  const takenCount = medications.filter((m) => m.status === 'taken').length;
  return (
    <ScrollView contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
      <Header subtitle="Your health, at your pace." />
      <DemoBanner />
      <View style={styles.greetingBlock}>
        <Text style={styles.eyebrow}>WEDNESDAY, 16 DECEMBER</Text>
        <Text style={styles.greeting}>Good evening, Ravi</Text>
        <Text style={styles.bodyText}>A little check-in can make a big difference.</Text>
      </View>
      <View style={styles.sectionHeadingRow}>
        <Text style={styles.sectionTitle}>Today at a glance</Text>
        <Text style={styles.smallLink} onPress={() => setTab('Wellness')}>View wellness</Text>
      </View>
      <View style={styles.metricGrid}>
        <MetricCard icon="☺" title="Mood" value="Happy" note="Your latest check-in" />
        <MetricCard icon="☾" title="Sleep" value="7h 20m" note="Restful night" />
        <MetricCard icon="＋" title="Medication" value={`${takenCount} of ${medications.length}`} note="Doses marked taken" tint="peach" />
        <MetricCard icon="◉" title="Water" value="6 glasses" note="Daily hydration" tint="peach" />
      </View>
      <Card style={{ marginTop: 18 }}>
        <View style={styles.sectionHeadingRow}>
          <View>
            <Text style={styles.cardTitle}>Your wellness week</Text>
            <Text style={styles.cardSubtitle}>A simple view of your check-ins</Text>
          </View>
          <Text style={styles.trendBadge}>This week ↗</Text>
        </View>
        <WeekChart />
      </Card>
      <View style={styles.sectionHeadingRow}>
        <Text style={styles.sectionTitle}>Medication today</Text>
        <Text style={styles.smallLink} onPress={() => setTab('Medication')}>See all</Text>
      </View>
      <Card>
        {medications.slice(0, 3).map((med, index) => (
          <View key={med.id} style={[styles.medRow, index > 0 && styles.dividedRow]}>
            <View style={styles.medIcon}><Text style={styles.medIconText}>＋</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.medName}>{med.name}</Text>
              <Text style={styles.cardSubtitle}>{med.dose} · {med.schedule}</Text>
            </View>
            <StatusPill status={med.status} />
          </View>
        ))}
      </Card>
      {role === 'patient' ? (
        <Card style={{ marginTop: 18, backgroundColor: C.primary, borderColor: C.primary }}>
          <Text style={styles.whiteEyebrow}>YOUR NEXT APPOINTMENT</Text>
          <Text style={styles.whiteCardTitle}>Dr Saketh Reddy Gangasani</Text>
          <Text style={styles.whiteCardBody}>Appointment booking · 18 Dec, 5:00 PM</Text>
          <Text style={styles.whiteLink} onPress={() => setTab('Appointments')}>View appointment details →</Text>
        </Card>
      ) : (
        <Card style={{ marginTop: 18, backgroundColor: C.secondary, borderColor: C.secondary }}>
          <Text style={styles.cardTitle}>Your wellness space is ready</Text>
          <Text style={styles.cardSubtitle}>You do not need a SutoHealth appointment to use HealthLog. Your SutoHealth booking history can be linked after identity verification.</Text>
        </Card>
      )}
      <Text style={styles.disclaimer}>Preview content only. HealthLog does not diagnose, prescribe or replace professional care.</Text>
    </ScrollView>
  );
}

function StatusPill({ status }: { status: Medication['status'] }) {
  const label = status === 'taken' ? 'Taken' : status === 'skipped' ? 'Skipped' : 'Upcoming';
  const style = status === 'taken' ? styles.statusTaken : status === 'skipped' ? styles.statusSkipped : styles.statusUpcoming;
  return <View style={[styles.statusPill, style]}><Text style={styles.statusText}>{label}</Text></View>;
}

function WellnessScreen({ mood, setMood, water, setWater }: { mood: Mood; setMood: (m: Mood) => void; water: number; setWater: (n: number) => void }) {
  const [energy, setEnergy] = useState(4);
  const [stress, setStress] = useState(2);
  const [sleep, setSleep] = useState('7h 20m');
  const [activity, setActivity] = useState('');
  return (
    <ScrollView contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
      <Header title="Wellness" subtitle="Notice how you're feeling." />
      <DemoBanner />
      <View style={styles.greetingBlock}>
        <Text style={styles.eyebrow}>DAILY CHECK-IN</Text>
        <Text style={styles.greeting}>How are you today?</Text>
        <Text style={styles.bodyText}>There is no right or wrong answer. This is your space.</Text>
      </View>
      <Card>
        <Text style={styles.cardTitle}>Your mood</Text>
        <Text style={styles.cardSubtitle}>Choose the feeling that best describes today.</Text>
        <View style={styles.moodGrid}>
          {moods.map((m) => (
            <Pressable key={m.label} onPress={() => setMood(m.label)} style={[styles.moodOption, mood === m.label && styles.moodOptionSelected]}>
              <Text style={[styles.moodFace, mood === m.label && { color: C.primary }]}>{m.face}</Text>
              <Text style={[styles.moodLabel, mood === m.label && { color: C.primary, fontWeight: '700' }]}>{m.label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>
      <Card style={{ marginTop: 14 }}>
        <Text style={styles.cardTitle}>Sleep</Text>
        <Text style={styles.cardSubtitle}>How long did you sleep?</Text>
        <View style={styles.choiceRow}>
          {['Under 6h', '6–7h', '7–8h', '8h+'].map((v) => <SmallChip key={v} title={v} active={sleep === v || (sleep === '7h 20m' && v === '7–8h')} onPress={() => setSleep(v)} />)}
        </View>
      </Card>
      <Card style={{ marginTop: 14 }}>
        <Text style={styles.cardTitle}>Energy level</Text>
        <Text style={styles.cardSubtitle}>How energised do you feel?</Text>
        <RatingSelector value={energy} setValue={setEnergy} />
        <View style={styles.softDivider} />
        <Text style={styles.cardTitle}>Stress level</Text>
        <Text style={styles.cardSubtitle}>How much stress are you experiencing?</Text>
        <RatingSelector value={stress} setValue={setStress} />
      </Card>
      <Card style={{ marginTop: 14 }}>
        <View style={styles.sectionHeadingRow}>
          <View><Text style={styles.cardTitle}>Water intake</Text><Text style={styles.cardSubtitle}>Track your glasses today.</Text></View>
          <Text style={styles.waterValue}>{water} / 8</Text>
        </View>
        <View style={styles.waterControls}>
          <Pressable style={styles.roundControl} onPress={() => setWater(Math.max(0, water - 1))}><Text style={styles.roundControlText}>−</Text></Pressable>
          <Text style={styles.waterGlass}>◉</Text>
          <Pressable style={styles.roundControl} onPress={() => setWater(Math.min(20, water + 1))}><Text style={styles.roundControlText}>＋</Text></Pressable>
        </View>
        <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.min(100, (water / 8) * 100)}%` }]} /></View>
      </Card>
      <Card style={{ marginTop: 14 }}>
        <Text style={styles.cardTitle}>A note to yourself</Text>
        <TextInput value={activity} onChangeText={setActivity} placeholder="Anything you'd like to remember about today?" placeholderTextColor={C.mutedText} multiline style={styles.noteInput} />
      </Card>
      <PrimaryButton title="Save check-in" onPress={() => Alert.alert('Preview saved', 'This check-in is held in this app session only. Secure account storage will be connected with the backend.')} style={{ marginTop: 18 }} />
    </ScrollView>
  );
}

function RatingSelector({ value, setValue }: { value: number; setValue: (n: number) => void }) {
  return <View style={styles.ratingRow}>{[1, 2, 3, 4, 5].map((v) => <Pressable key={v} onPress={() => setValue(v)} style={[styles.ratingDot, value === v && styles.ratingDotSelected]}><Text style={[styles.ratingText, value === v && styles.ratingTextSelected]}>{v}</Text></Pressable>)}</View>;
}

function MedicationScreen({ medications, setMedications }: { medications: Medication[]; setMedications: (items: Medication[]) => void }) {
  const [modalVisible, setModalVisible] = useState(false);
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [schedule, setSchedule] = useState('Once daily');
  const markDose = (id: string, status: Medication['status']) => setMedications(medications.map((m) => m.id === id ? { ...m, status } : m));
  const addMedication = () => {
    if (!name.trim() || !dose.trim()) {
      Alert.alert('Add medication', 'Enter a medicine name and dosage to continue.');
      return;
    }
    setMedications([...medications, { id: String(Date.now()), name: name.trim(), dose: dose.trim(), schedule, status: 'upcoming' }]);
    setName(''); setDose(''); setSchedule('Once daily'); setModalVisible(false);
  };
  return (
    <>
      <ScrollView contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
        <Header title="Medication" subtitle="Your medicines, organised." />
        <DemoBanner />
        <View style={styles.greetingBlock}>
          <Text style={styles.eyebrow}>YOUR MEDICINE LIST</Text>
          <Text style={styles.greeting}>Stay on your schedule.</Text>
          <Text style={styles.bodyText}>Keep track of your own medication routine in one place.</Text>
        </View>
        <View style={styles.medSummary}>
          <View><Text style={styles.whiteEyebrow}>TODAY'S DOSES</Text><Text style={styles.medSummaryValue}>{medications.filter((m) => m.status === 'taken').length} of {medications.length} taken</Text></View>
          <View style={styles.medSummaryIcon}><Text style={{ color: C.white, fontSize: 26 }}>＋</Text></View>
        </View>
        <View style={styles.sectionHeadingRow}>
          <Text style={styles.sectionTitle}>Your medications</Text>
          <Text style={styles.smallLink} onPress={() => setModalVisible(true)}>＋ Add new</Text>
        </View>
        {medications.map((med) => (
          <Card key={med.id} style={{ marginBottom: 12 }}>
            <View style={styles.medRow}>
              <View style={styles.medIcon}><Text style={styles.medIconText}>＋</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.medName}>{med.name}</Text>
                <Text style={styles.cardSubtitle}>{med.dose} · {med.schedule}</Text>
              </View>
              <StatusPill status={med.status} />
            </View>
            <View style={styles.medActionRow}>
              <Pressable onPress={() => markDose(med.id, 'taken')} style={[styles.medAction, med.status === 'taken' && styles.medActionSelected]}><Text style={[styles.medActionText, med.status === 'taken' && { color: C.primary }]}>✓ Taken</Text></Pressable>
              <Pressable onPress={() => markDose(med.id, 'skipped')} style={[styles.medAction, med.status === 'skipped' && styles.medActionSkipped]}><Text style={[styles.medActionText, med.status === 'skipped' && { color: C.danger }]}>× Skipped</Text></Pressable>
              <Pressable onPress={() => markDose(med.id, 'upcoming')} style={styles.medAction}><Text style={styles.medActionText}>Reset</Text></Pressable>
            </View>
          </Card>
        ))}
        <Card style={{ backgroundColor: C.accent, borderColor: C.accent }}>
          <Text style={styles.cardTitle}>A gentle reminder</Text>
          <Text style={styles.cardSubtitle}>This is a personal medication reminder list. HealthLog does not issue, store or verify prescriptions.</Text>
        </Card>
      </ScrollView>
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            <View style={styles.sectionHeadingRow}><Text style={styles.modalTitle}>Add medication</Text><Text style={styles.closeButton} onPress={() => setModalVisible(false)}>✕</Text></View>
            <Label>Medicine name</Label>
            <TextInput value={name} onChangeText={setName} placeholder="e.g. Vitamin D" placeholderTextColor={C.mutedText} style={styles.formInput} />
            <Label>Dosage</Label>
            <TextInput value={dose} onChangeText={setDose} placeholder="e.g. 1 tablet" placeholderTextColor={C.mutedText} style={styles.formInput} />
            <Label>Frequency</Label>
            <View style={styles.choiceRow}>{['Once daily', 'Twice daily', 'As needed'].map((v) => <SmallChip key={v} title={v} active={schedule === v} onPress={() => setSchedule(v)} />)}</View>
            <PrimaryButton title="Add to my list" onPress={addMedication} style={{ marginTop: 22 }} />
            <Text style={styles.modalFootnote}>Demo entries are not saved to an account or shared with a clinician.</Text>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

function AppointmentsScreen() {
  return (
    <ScrollView contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
      <Header title="My appointments" subtitle="Your SutoHealth booking history." />
      <DemoBanner />
      <View style={styles.greetingBlock}>
        <Text style={styles.eyebrow}>BOOKING HISTORY LINKED</Text>
        <Text style={styles.greeting}>Your appointments, in one place.</Text>
        <Text style={styles.bodyText}>Booking details only · Sample content for design preview.</Text>
      </View>
      <Card style={{ backgroundColor: C.primary, borderColor: C.primary }}>
        <Text style={styles.whiteEyebrow}>UPCOMING APPOINTMENT</Text>
        <Text style={styles.whiteCardTitle}>Dr Saketh Reddy Gangasani</Text>
        <Text style={styles.whiteCardBody}>Psychiatrist · 18 December 2026 · 5:00 PM</Text>
        <View style={styles.whiteDivider} />
        <Text style={styles.whiteLink}>Appointment details →</Text>
      </Card>
      <Text style={styles.sectionTitle}>Previous appointments</Text>
      <Card>
        <Text style={styles.medName}>Appointment completed</Text>
        <Text style={styles.cardSubtitle}>Dr Saketh Reddy Gangasani · 04 December 2026 · Booking completed</Text>
      </Card>
      <Card>
        <Text style={styles.cardTitle}>Booking details only</Text>
        <Text style={styles.cardSubtitle}>After identity verification, this screen shows only appointment metadata: doctor, date, time, booking reference and status. It does not contain clinical notes, diagnoses, prescriptions or medical documents.</Text>
      </Card>
    </ScrollView>
  );
}

function IntimacyScreen({
  entries,
  activity,
  setActivity,
  feeling,
  setFeeling,
  onAdd,
  onClear,
}: {
  entries: IntimacyEntry[];
  activity: IntimacyActivity;
  setActivity: (value: IntimacyActivity) => void;
  feeling: IntimacyFeeling;
  setFeeling: (value: IntimacyFeeling) => void;
  onAdd: () => void;
  onClear: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
      <Header title="Intimacy" subtitle="Your private personal wellness space." />
      <View style={styles.privateBanner}>
        <Text style={styles.privateBannerIcon}>⌑</Text>
        <Text style={styles.privateBannerText}>Optional · Adults 18+ · Not shared with SutoHealth</Text>
      </View>
      <View style={styles.greetingBlock}>
        <Text style={styles.eyebrow}>PERSONAL JOURNAL</Text>
        <Text style={styles.greeting}>Your space, your choice.</Text>
        <Text style={styles.bodyText}>Record only what feels useful to you. Every field is optional.</Text>
      </View>
      <Card>
        <Text style={styles.cardTitle}>Add a personal entry</Text>
        <Text style={styles.cardSubtitle}>No partner names, location, explicit details or free-text notes are collected.</Text>
        <Label>Activity type</Label>
        <View style={styles.choiceRow}>
          {(['Partnered', 'Solo', 'Prefer not to say'] as IntimacyActivity[]).map((v) => (
            <SmallChip key={v} title={v} active={activity === v} onPress={() => setActivity(v)} />
          ))}
        </View>
        <Label>How did you feel?</Label>
        <View style={styles.choiceRow}>
          {(['Positive', 'Neutral', 'Uncomfortable', 'Prefer not to say'] as IntimacyFeeling[]).map((v) => (
            <SmallChip key={v} title={v} active={feeling === v} onPress={() => setFeeling(v)} />
          ))}
        </View>
        <PrimaryButton title="Add to private preview log" onPress={onAdd} style={{ marginTop: 20 }} />
      </Card>
      <Card style={{ backgroundColor: C.secondary, borderColor: C.secondary }}>
        <View style={styles.sectionHeadingRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Your entries</Text>
            <Text style={styles.cardSubtitle}>A simple personal timeline. No health score or medical interpretation.</Text>
          </View>
          <Text style={styles.trendBadge}>{entries.length} total</Text>
        </View>
        {entries.length === 0 ? (
          <Text style={styles.cardSubtitle}>No entries yet. You can leave this section empty and still use the rest of HealthLog.</Text>
        ) : entries.map((entry, index) => (
          <View key={entry.id} style={[styles.intimacyEntryRow, index > 0 && styles.dividedRow]}>
            <View style={styles.medIcon}><Text style={styles.medIconText}>♡</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.medName}>{entry.activity}</Text>
              <Text style={styles.cardSubtitle}>{entry.date} · Feeling: {entry.feeling}</Text>
            </View>
          </View>
        ))}
        {entries.length > 0 ? <Text style={styles.smallLink} onPress={onClear}>Clear all preview entries</Text> : null}
      </Card>
      <Card>
        <View style={styles.privacyTitleRow}>
          <Text style={styles.privacyIcon}>▣</Text>
          <Text style={styles.cardTitle}>Privacy first</Text>
        </View>
        <Text style={styles.cardSubtitle}>This prototype keeps entries only in temporary app memory. They disappear when the app session ends. Do not enter real intimate information until encrypted local storage, device authentication and deletion controls are implemented and tested.</Text>
        <Text style={styles.cardSubtitle}>This is not a medical, fertility, sexual-health assessment or diagnostic feature. It does not provide recommendations.</Text>
      </Card>
      <Text style={styles.disclaimer}>You can disable this feature at any time from Profile. Disabling it clears all preview entries.</Text>
    </ScrollView>
  );
}

function ProfileScreen({ role, setRole, onExit, intimacyEnabled, onEnableIntimacy, onDisableIntimacy }: { role: UserRole; setRole: (r: UserRole) => void; onExit: () => void; intimacyEnabled: boolean; onEnableIntimacy: () => void; onDisableIntimacy: () => void }) {
  return (
    <ScrollView contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
      <Header title="Profile" subtitle="Your account and preferences." />
      <DemoBanner />
      <Card style={styles.profileCard}>
        <View style={styles.largeAvatar}><Text style={styles.largeAvatarText}>R</Text></View>
        <Text style={styles.profileName}>Ravi Demo</Text>
        <Text style={styles.cardSubtitle}>Preview account · +91 90000 00000</Text>
        <View style={styles.roleBadge}><Text style={styles.roleBadgeText}>{role === 'patient' ? 'BOOKING HISTORY DEMO' : 'PERSONAL WELLNESS DEMO'}</Text></View>
      </Card>
      <Text style={styles.sectionTitle}>Preview role</Text>
      <Card>
        <Text style={styles.cardTitle}>Explore both user journeys</Text>
        <Text style={styles.cardSubtitle}>Switching roles here only changes sample screens. It does not verify an account or connect live booking history.</Text>
        <Pressable onPress={() => setRole('user')} style={[styles.roleOption, role === 'user' && styles.roleOptionSelected]}>
          <View style={styles.roleOptionText}><Text style={styles.medName}>Regular user</Text><Text style={styles.cardSubtitle}>Wellness and medication only</Text></View><Text style={styles.radio}>{role === 'user' ? '●' : '○'}</Text>
        </Pressable>
        <Pressable onPress={() => setRole('patient')} style={[styles.roleOption, role === 'patient' && styles.roleOptionSelected]}>
          <View style={styles.roleOptionText}><Text style={styles.medName}>SutoHealth booking demo</Text><Text style={styles.cardSubtitle}>Shows appointment metadata only</Text></View><Text style={styles.radio}>{role === 'patient' ? '●' : '○'}</Text>
        </Pressable>
      </Card>
      <Text style={styles.sectionTitle}>Optional personal feature</Text>
      <Card>
        <View style={styles.sectionHeadingRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Intimacy & personal wellness</Text>
            <Text style={styles.cardSubtitle}>An adults-only personal journal. Off by default and separate from SutoHealth appointments.</Text>
          </View>
          <View style={[styles.featureStatePill, intimacyEnabled && styles.featureStatePillOn]}><Text style={styles.featureStateText}>{intimacyEnabled ? 'ON' : 'OFF'}</Text></View>
        </View>
        {intimacyEnabled ? (
          <PrimaryButton title="Turn off and clear entries" light onPress={onDisableIntimacy} style={{ marginTop: 14 }} />
        ) : (
          <PrimaryButton title="Enable optional feature" onPress={onEnableIntimacy} style={{ marginTop: 14 }} />
        )}
        <Text style={styles.modalFootnote}>Enabling is a self-attested 18+ preview gate, not verified age assurance. Secure local storage and biometric locking are not yet implemented.</Text>
      </Card>
      <Card>
        {['Privacy and security', 'Notification preferences', 'Download my data', 'Delete account'].map((item, i) => <View key={item} style={[styles.settingRow, i > 0 && styles.dividedRow]}><Text style={styles.settingText}>{item}</Text><Text style={styles.settingArrow}>›</Text></View>)}
      </Card>
      <PrimaryButton title="Back to welcome screen" light onPress={onExit} style={{ marginTop: 6 }} />
      <Text style={styles.disclaimer}>These settings are visual previews. Secure account management will be connected before production.</Text>
    </ScrollView>
  );
}

function TabBar({ active, onChange, isPatient, intimacyEnabled }: { active: Tab; onChange: (tab: Tab) => void; isPatient: boolean; intimacyEnabled: boolean }) {
  const tabs: { key: Tab; icon: string }[] = [
    { key: 'Home', icon: '⌂' },
    { key: 'Wellness', icon: '♡' },
    { key: 'Medication', icon: '＋' },
    ...(intimacyEnabled ? [{ key: 'Intimacy' as Tab, icon: '♡' }] : []),
    ...(isPatient ? [{ key: 'Appointments' as Tab, icon: '▤' }] : []),
    { key: 'Profile', icon: '○' },
  ];
  return (
    <View style={styles.tabBar}>
      {tabs.map((tab) => {
        const selected = active === tab.key;
        return (
          <Pressable key={tab.key} onPress={() => onChange(tab.key)} style={styles.tabItem}>
            <View style={[styles.tabIconWrap, selected && styles.tabIconSelected]}><Text style={[styles.tabIcon, selected && styles.tabIconActive]}>{tab.icon}</Text></View>
            <Text style={[styles.tabLabel, selected && styles.tabLabelActive]}>{tab.key}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function App() {
  const [preview, setPreview] = useState(false);
  const [role, setRole] = useState<UserRole>('user');
  const [tab, setTab] = useState<Tab>('Home');
  const [mood, setMood] = useState<Mood>('Happy');
  const [water, setWater] = useState(6);
  const [medications, setMedications] = useState<Medication[]>([
    { id: 'm1', name: 'Vitamin D3', dose: '1 capsule', schedule: 'Morning · 9:00 AM', status: 'taken' },
    { id: 'm2', name: 'Daily supplement', dose: '1 tablet', schedule: 'Afternoon · 2:00 PM', status: 'taken' },
    { id: 'm3', name: 'Evening medication', dose: '1 tablet', schedule: 'Evening · 8:00 PM', status: 'upcoming' },
  ]);
  // Private feature is intentionally off by default. These are preview-only in-memory entries.
  const [intimacyEnabled, setIntimacyEnabled] = useState(false);
  const [intimacyEntries, setIntimacyEntries] = useState<IntimacyEntry[]>([]);
  const [intimacyActivity, setIntimacyActivity] = useState<IntimacyActivity>('Prefer not to say');
  const [intimacyFeeling, setIntimacyFeeling] = useState<IntimacyFeeling>('Prefer not to say');

  const enableIntimacy = () => {
    Alert.alert(
      'Adults only · 18+',
      'This optional personal journal is only for adults aged 18 or older. It is off by default and is never part of your SutoHealth appointment history. Are you 18 or older?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'I am 18 or older',
          onPress: () => Alert.alert(
            'Important privacy notice',
            'This is a design preview. Entries stay only in temporary app memory and are not encrypted or saved. Do not enter real intimate information until secure local storage and device locking are implemented.',
            [
              { text: 'Keep it off', style: 'cancel' },
              { text: 'Enable preview', onPress: () => setIntimacyEnabled(true) },
            ],
          ),
        },
      ],
    );
  };

  const disableIntimacy = () => {
    Alert.alert('Turn off this feature?', 'This will hide the Intimacy tab and clear every preview entry in this app session.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Turn off and clear', style: 'destructive', onPress: () => {
        setIntimacyEntries([]);
        setIntimacyEnabled(false);
        setTab('Home');
      } },
    ]);
  };

  const addIntimacyEntry = () => {
    const date = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    setIntimacyEntries((current) => [{ id: String(Date.now()), date, activity: intimacyActivity, feeling: intimacyFeeling }, ...current]);
    Alert.alert('Preview entry added', 'This entry is held only in app memory and will disappear when this session ends. Do not use real intimate information in this preview.');
  };

  const handleSignIn = () => {
    Alert.alert(
      'Secure sign-in is being connected',
      'MSG91 OTP and the HealthLog backend must be configured before real accounts can sign in. You can explore the app preview now.',
      [{ text: 'OK' }],
    );
  };

  const safeTab = useMemo(() => {
    if (role !== 'patient' && tab === 'Appointments') return 'Home';
    if (!intimacyEnabled && tab === 'Intimacy') return 'Home';
    return tab;
  }, [role, tab, intimacyEnabled]);
  if (!preview) return <SafeAreaProvider><WelcomeScreen onPreview={() => setPreview(true)} onSignIn={handleSignIn} /></SafeAreaProvider>;

  return (
    <SafeAreaProvider>
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      <View style={styles.appShell}>
        <View style={styles.appBody}>
          {safeTab === 'Home' && <HomeScreen role={role} medications={medications} setTab={setTab} />}
          {safeTab === 'Wellness' && <WellnessScreen mood={mood} setMood={setMood} water={water} setWater={setWater} />}
          {safeTab === 'Medication' && <MedicationScreen medications={medications} setMedications={setMedications} />}
          {safeTab === 'Appointments' && role === 'patient' && <AppointmentsScreen />}
          {safeTab === 'Intimacy' && intimacyEnabled && <IntimacyScreen entries={intimacyEntries} activity={intimacyActivity} setActivity={setIntimacyActivity} feeling={intimacyFeeling} setFeeling={setIntimacyFeeling} onAdd={addIntimacyEntry} onClear={() => Alert.alert('Clear all entries?', 'This removes every preview entry from the current session.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear all', style: 'destructive', onPress: () => setIntimacyEntries([]) }])} />}
          {safeTab === 'Profile' && <ProfileScreen role={role} setRole={(r) => { setRole(r); if (r === 'user' && tab === 'Appointments') setTab('Home'); }} intimacyEnabled={intimacyEnabled} onEnableIntimacy={enableIntimacy} onDisableIntimacy={disableIntimacy} onExit={() => { setPreview(false); setTab('Home'); setRole('user'); }} />}
        </View>
        <TabBar active={safeTab} onChange={setTab} isPatient={role === 'patient'} intimacyEnabled={intimacyEnabled} />
      </View>
    </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.background },
  appShell: { flex: 1, backgroundColor: C.background },
  appBody: { flex: 1 },
  welcomeContent: { flexGrow: 1, paddingHorizontal: 18, paddingVertical: 18, justifyContent: 'center' },
  welcomeCard: { backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: 32, padding: 25, shadowColor: C.primary, shadowOpacity: 0.06, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 2 },
  wordmarkWrap: { width: 190, height: 57, marginBottom: 28, justifyContent: 'center' },
  wordmarkImage: { width: '100%', height: '100%' },
  kicker: { alignSelf: 'flex-start', backgroundColor: C.secondary, borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 7, marginBottom: 16 },
  kickerText: { color: C.secondaryText, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  heroTitle: { color: C.primary, fontSize: 35, lineHeight: 40, fontWeight: '800', letterSpacing: -1.1 },
  heroAccent: { color: C.terracotta },
  heroBody: { color: C.mutedText, fontSize: 15, lineHeight: 24, marginTop: 17 },
  benefitPanel: { backgroundColor: C.muted, borderRadius: R.lg, padding: 16, marginTop: 23, gap: 13 },
  benefitRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkCircle: { width: 23, height: 23, borderRadius: 12, backgroundColor: C.secondary, alignItems: 'center', justifyContent: 'center' },
  checkText: { color: C.primary, fontSize: 14, fontWeight: '900' },
  benefitText: { color: C.mutedText, fontSize: 13, fontWeight: '600' },
  primaryButton: { minHeight: 54, borderRadius: 17, backgroundColor: C.primary, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18 },
  lightButton: { backgroundColor: C.secondary },
  primaryButtonText: { color: C.white, fontSize: 15, fontWeight: '800' },
  welcomeFootnote: { color: C.mutedText, fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 20 },
  welcomePrivacy: { color: C.mutedText, fontSize: 12, lineHeight: 19, textAlign: 'center', paddingHorizontal: 20, paddingTop: 16 },
  screenContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  headerTitle: { color: C.primary, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  headerSubtitle: { color: C.mutedText, fontSize: 12, marginTop: 2 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.secondary, alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
  avatarText: { color: C.primary, fontWeight: '800', fontSize: 16 },
  demoBanner: { backgroundColor: C.warningBg, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 18 },
  demoBannerIcon: { color: C.warning, fontSize: 13, fontWeight: '800' },
  demoBannerText: { color: '#7E5B2B', fontSize: 10, fontWeight: '600', flex: 1 },
  greetingBlock: { marginBottom: 20 },
  eyebrow: { color: C.terracotta, fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginBottom: 7 },
  greeting: { color: C.primary, fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.8 },
  bodyText: { color: C.mutedText, fontSize: 13, lineHeight: 20, marginTop: 5 },
  sectionHeadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, marginTop: 4 },
  sectionTitle: { color: C.primary, fontSize: 17, fontWeight: '800', marginTop: 18, marginBottom: 12 },
  smallLink: { color: C.primary, fontSize: 12, fontWeight: '800' },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricCard: { width: '48.3%', minHeight: 130, borderRadius: R.lg, padding: 14 },
  greenSurface: { backgroundColor: C.secondary },
  peachSurface: { backgroundColor: C.accent },
  metricIcon: { color: C.primary, fontSize: 20, fontWeight: '700' },
  metricTitle: { color: C.mutedText, fontSize: 11, marginTop: 8 },
  metricValue: { color: C.foreground, fontSize: 19, fontWeight: '800', marginTop: 3 },
  metricNote: { color: C.mutedText, fontSize: 10, marginTop: 4 },
  card: { backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.border, padding: 17, marginBottom: 13 },
  cardTitle: { color: C.primary, fontSize: 15, fontWeight: '800' },
  cardSubtitle: { color: C.mutedText, fontSize: 11, lineHeight: 17, marginTop: 4 },
  trendBadge: { color: C.primary, backgroundColor: C.secondary, borderRadius: R.pill, fontSize: 10, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 6 },
  chartRow: { height: 118, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 18, paddingHorizontal: 2 },
  chartCol: { flex: 1, alignItems: 'center', height: '100%', marginHorizontal: 4 },
  chartTrack: { height: 92, width: '100%', alignItems: 'center', justifyContent: 'flex-end', backgroundColor: C.muted, borderRadius: 20, overflow: 'hidden' },
  chartBar: { width: '100%', backgroundColor: C.primary, borderRadius: 20 },
  chartDay: { color: C.mutedText, fontSize: 10, marginTop: 8 },
  medRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 5 },
  dividedRow: { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 13, marginTop: 11 },
  medIcon: { width: 39, height: 39, borderRadius: 14, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  medIconText: { color: C.terracotta, fontSize: 22, fontWeight: '600' },
  medName: { color: C.foreground, fontSize: 13, fontWeight: '800' },
  statusPill: { borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 6 },
  statusTaken: { backgroundColor: C.secondary },
  statusSkipped: { backgroundColor: C.dangerBg },
  statusUpcoming: { backgroundColor: C.muted },
  statusText: { color: C.secondaryText, fontSize: 9, fontWeight: '800' },
  whiteEyebrow: { color: C.accent, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  whiteCardTitle: { color: C.white, fontSize: 19, fontWeight: '800', marginTop: 8 },
  whiteCardBody: { color: '#F5EAE3', fontSize: 12, marginTop: 6 },
  whiteLink: { color: C.white, fontSize: 12, fontWeight: '800', marginTop: 16 },
  disclaimer: { color: C.mutedText, fontSize: 10, lineHeight: 16, textAlign: 'center', marginTop: 10, marginBottom: 5 },
  moodGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 18 },
  moodOption: { width: '18.5%', alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 15, backgroundColor: C.background, borderWidth: 1, borderColor: C.border },
  moodOptionSelected: { backgroundColor: C.secondary, borderColor: C.primary },
  moodFace: { color: C.mutedText, fontSize: 24, fontWeight: '700' },
  moodLabel: { color: C.mutedText, fontSize: 9, marginTop: 6 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 13 },
  chip: { borderWidth: 1, borderColor: C.border, backgroundColor: C.background, borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 8 },
  chipActive: { backgroundColor: C.secondary, borderColor: C.primary },
  chipText: { color: C.mutedText, fontSize: 10, fontWeight: '600' },
  chipTextActive: { color: C.primary, fontWeight: '800' },
  ratingRow: { flexDirection: 'row', gap: 9, marginTop: 14, marginBottom: 8 },
  ratingDot: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.background, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  ratingDotSelected: { backgroundColor: C.primary, borderColor: C.primary },
  ratingText: { color: C.mutedText, fontSize: 12, fontWeight: '700' },
  ratingTextSelected: { color: C.white },
  softDivider: { height: 1, backgroundColor: C.border, marginVertical: 15 },
  waterValue: { color: C.primary, fontSize: 18, fontWeight: '800' },
  waterControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28, marginTop: 14, marginBottom: 12 },
  roundControl: { height: 36, width: 36, borderRadius: 18, backgroundColor: C.secondary, alignItems: 'center', justifyContent: 'center' },
  roundControlText: { color: C.primary, fontSize: 21, fontWeight: '700' },
  waterGlass: { color: C.terracotta, fontSize: 30 },
  progressTrack: { height: 8, backgroundColor: C.muted, borderRadius: R.pill, overflow: 'hidden' },
  progressFill: { height: 8, backgroundColor: C.primary, borderRadius: R.pill },
  noteInput: { minHeight: 86, textAlignVertical: 'top', borderWidth: 1, borderColor: C.border, backgroundColor: C.background, borderRadius: 14, marginTop: 13, padding: 12, color: C.foreground, fontSize: 13 },
  medSummary: { backgroundColor: C.primary, borderRadius: R.lg, padding: 17, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  medSummaryValue: { color: C.white, fontSize: 21, fontWeight: '800', marginTop: 5 },
  medSummaryIcon: { width: 48, height: 48, borderRadius: 18, backgroundColor: '#49372D', alignItems: 'center', justifyContent: 'center' },
  medActionRow: { flexDirection: 'row', gap: 8, marginTop: 15, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.border },
  medAction: { flex: 1, alignItems: 'center', borderRadius: 12, paddingVertical: 9, backgroundColor: C.background },
  medActionSelected: { backgroundColor: C.secondary },
  medActionSkipped: { backgroundColor: C.dangerBg },
  medActionText: { color: C.mutedText, fontSize: 10, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(36,27,22,0.38)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: C.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, paddingBottom: 34 },
  modalHandle: { alignSelf: 'center', width: 42, height: 4, borderRadius: 3, backgroundColor: C.border, marginBottom: 18 },
  modalTitle: { color: C.primary, fontSize: 20, fontWeight: '800' },
  closeButton: { color: C.mutedText, fontSize: 18, padding: 3 },
  label: { color: C.foreground, fontSize: 12, fontWeight: '700', marginTop: 13, marginBottom: 6 },
  formInput: { borderWidth: 1, borderColor: C.border, borderRadius: 13, paddingHorizontal: 13, paddingVertical: 12, backgroundColor: C.background, color: C.foreground, fontSize: 14 },
  modalFootnote: { color: C.mutedText, fontSize: 10, lineHeight: 15, marginTop: 12, textAlign: 'center' },
  whiteDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.2)', marginTop: 18 },
  docLink: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 14, marginTop: 14, borderTopWidth: 1, borderTopColor: C.border },
  docIcon: { color: C.terracotta, fontSize: 22 },
  profileCard: { alignItems: 'center', paddingVertical: 24 },
  largeAvatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: C.secondary, alignItems: 'center', justifyContent: 'center' },
  largeAvatarText: { color: C.primary, fontSize: 26, fontWeight: '800' },
  profileName: { color: C.primary, fontSize: 20, fontWeight: '800', marginTop: 12 },
  roleBadge: { backgroundColor: C.secondary, paddingHorizontal: 11, paddingVertical: 7, borderRadius: R.pill, marginTop: 12 },
  roleBadgeText: { color: C.primary, fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  roleOption: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12, marginTop: 11 },
  roleOptionSelected: { borderColor: C.primary, backgroundColor: C.primaryLight },
  roleOptionText: { flex: 1 },
  radio: { color: C.primary, fontSize: 19, marginLeft: 10 },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13 },
  privateBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.secondary, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 18 },
  privateBannerIcon: { color: C.secondaryText, fontSize: 16, fontWeight: '800' },
  privateBannerText: { color: C.secondaryText, fontSize: 10, fontWeight: '800', flex: 1 },
  intimacyEntryRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 10 },
  privacyTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  privacyIcon: { color: C.secondaryText, fontSize: 19 },
  featureStatePill: { backgroundColor: C.muted, borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 7 },
  featureStatePillOn: { backgroundColor: C.secondary },
  featureStateText: { color: C.secondaryText, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  settingText: { color: C.foreground, fontSize: 13, fontWeight: '600' },
  settingArrow: { color: C.mutedText, fontSize: 22 },
  tabBar: { minHeight: 69, flexDirection: 'row', backgroundColor: C.card, borderTopColor: C.border, borderTopWidth: 1, justifyContent: 'space-around', alignItems: 'center', paddingHorizontal: 5, paddingBottom: Platform.OS === 'android' ? 5 : 0 },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 5 },
  tabIconWrap: { height: 28, minWidth: 38, paddingHorizontal: 10, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' },
  tabIconSelected: { backgroundColor: C.secondary },
  tabIcon: { color: C.mutedText, fontSize: 21, lineHeight: 24 },
  tabIconActive: { color: C.primary, fontWeight: '800' },
  tabLabel: { color: C.mutedText, fontSize: 9, marginTop: 2, fontWeight: '600' },
  tabLabelActive: { color: C.primary, fontWeight: '800' },
});
