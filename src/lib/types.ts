// Tipos do domínio do GymTrack.

export type ExerciseKind = 'strength' | 'abs' | 'core' | 'cardio';
export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'other';
export type LoadMode = 'total' | 'per_side';
export type Difficulty = 'facil' | 'moderado' | 'dificil' | 'muito_dificil';

/** Campos de sincronização presentes em todo registro persistido. */
export interface SyncMeta {
  id: string;
  updatedAt: number; // epoch ms
  deleted?: 0 | 1;
  dirty?: 0 | 1; // 1 = alteração local ainda não enviada à nuvem
}

export interface Settings {
  defaultRestSec: number;
  collapseOnComplete: boolean;
  theme: 'dark' | 'light';
  sound: boolean;
  vibration: boolean;
  autoStartTimer: boolean;
}

export interface Profile extends SyncMeta {
  name: string;
  heightCm: number;
  startWeightKg: number;
  goal: string;
  priorityGroups: string[];
  weeklyGoal: number;
  complementary: string[];
  settings: Settings;
}

export interface ExerciseTemplate {
  id: string;
  name: string;
  kind: ExerciseKind;
  equipment: Equipment;
  unilateral: boolean;
  loadMode: LoadMode;
  muscleGroup: string;
  sets: number | null; // null = não identificado
  repsMin: number | null;
  repsMax: number | null;
  /** Repetições sugeridas pela ficha (usadas para pré-preencher o campo REPS). Ausente em fichas antigas. */
  repsSuggested?: number | null;
  durationSec: number | null; // para prancha, aeróbico etc. (mínimo da faixa)
  /** Limite superior da faixa de duração (ex.: prancha 30–45 s). Ausente em fichas antigas. */
  durationMaxSec?: number | null;
  /** Unidade de lado quando as repetições/tempo são por lado (exercícios unilaterais). */
  sideUnit?: SideUnit | null;
  restSec: number | null;
  notes: string;
  /** Identificador do exercício no arquivo de origem (ex.: "A01"), usado para atualizar a ficha sem duplicar. */
  sourceId?: string | null;
}

export type SideUnit = 'lado' | 'perna' | 'braço';

export interface Program extends SyncMeta {
  name: string;
  active: 0 | 1;
  archived: 0 | 1;
  createdAt: number;
  source: string; // ex.: "PDF: ficha.pdf", "Manual"
  notes: string;
}

export interface Workout extends SyncMeta {
  programId: string;
  name: string;
  weekdays: number[]; // 0 = segunda ... 6 = domingo
  muscleGroups: string[];
  order: number;
  estimatedMin: number | null;
  notes: string;
  exercises: ExerciseTemplate[];
}

export interface SetEntry {
  id: string;
  weight: number | null; // kg
  reps: number | null;
  durationSec: number | null;
  rir: number | null;
  done: boolean;
  doneAt?: number;
  isPR?: boolean;
  /**
   * true = carga/reps/tempo vieram da ficha ou da sessão anterior e ainda não foram
   * confirmados (editados ou marcados como feitos). Séries não concluídas nunca contam
   * como desempenho realizado, com ou sem esta marcação.
   */
  prefilled?: boolean;
}

export interface CardioEntry {
  modality: string;
  durationMin: number | null;
  speed: number | null; // km/h
  incline: number | null; // %
  distanceKm: number | null;
  rpe: number | null; // 1-10
}

export interface SessionExercise extends ExerciseTemplate {
  templateId: string; // id do exercício na ficha (pode não existir mais)
  done: boolean;
  manualDone: boolean; // marcado manualmente, sem séries registradas
  sets_log: SetEntry[];
  cardio: CardioEntry | null;
  difficulty: Difficulty | null;
  logNotes: string;
}

export type SessionStatus = 'in_progress' | 'completed';

export interface Session extends SyncMeta {
  date: string; // YYYY-MM-DD (America/Sao_Paulo)
  workoutId: string | null;
  programId: string | null;
  workoutName: string;
  muscleGroups: string[];
  status: SessionStatus;
  startedAt: number;
  finishedAt: number | null;
  manual: boolean; // dia marcado manualmente como concluído
  notes: string;
  exercises: SessionExercise[];
}

export interface BodyMeasurement extends SyncMeta {
  date: string;
  weightKg: number | null;
  chest: number | null;
  waist: number | null;
  hips: number | null;
  glutes: number | null;
  arms: number | null;
  thighs: number | null;
}

export type CollectionName = 'profile' | 'programs' | 'workouts' | 'sessions' | 'measurements';
