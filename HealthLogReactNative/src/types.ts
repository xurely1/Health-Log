export type Tab = 'Home' | 'Wellness' | 'Medication' | 'Consultations' | 'Profile';
export type UserRole = 'user' | 'patient';
export type DoseStatus = 'upcoming' | 'taken' | 'skipped';
export type Mood = 'Happy' | 'Normal' | 'Low' | 'Stressed' | 'Anxious';

export type Medication = {
  id: string;
  name: string;
  dose: string;
  schedule: string;
  status: DoseStatus;
};
