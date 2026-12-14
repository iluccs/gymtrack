import { alive, db, put, softDelete } from './db';
import { addDays, todayISO, weekDates, weekStart, weekdayIndex } from './dates';
import type {
  ExerciseTemplate,
  Profile,
  Session,
  SessionExercise,
  SetEntry,
  Settings,
  Workout,
} from './types';
import { isTimeBased, suggestedReps } from './prescription';
import { clone, normalizeName, uid } from './util';

export const PROFILE_ID = 'me';

export const DEFAULT_SETTINGS: Settings = {
  defaultRestSec: 90,
  collapseOnComplete: true,
  theme: 'dark',
  sound: true,
  vibration: true,
  autoStartTimer: true,
};

export function defaultProfile(): Profile {
  return {
    id: PROFILE_ID,
    updatedAt: 0,
    name: '',
    heightCm: 0,
    startWeightKg: 0,
    goal: '',
    priorityGroups: [],
    weeklyGoal: 5,
    complementary: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

/** Cria o perfil inicial apenas se ainda não existir (nem localmente, nem vindo da nuvem). */
export async function ensureProfile(): Promise<Profile> {
  const p = await db.profile.get(PROFILE_ID);
  if (p) return { ...p, settings: { ...DEFAULT_SETTINGS, ...p.settings } };
  const np = defaultProfile();
  // updatedAt = 0 garante que um perfil vindo da nuvem sempre prevaleça sobre o padrão.
  await db.profile.put({ ...np, dirty: 1, deleted: 0 });
  return np;
}

// ---------- Fichas / treinos ----------

export async function getActiveProgramId(): Promise<string | null> {
  const progs = (await db.programs.toArray()).filter((p) => alive(p) && p.active && !p.archived);
  progs.sort((a, b) => b.createdAt - a.createdAt);
  return progs[0]?.id ?? null;
}

export async function getActiveWorkouts(): Promise<Workout[]> {
  const pid = await getActiveProgramId();
  if (!pid) return [];
  const ws = (await db.workouts.where('programId').equals(pid).toArray()).filter(alive);
  return ws.sort((a, b) => a.order - b.order);
}

export function workoutForDate(date: string, workouts: Workout[]): Workout | null {
  const wd = weekdayIndex(date);
  return workouts.find((w) => w.weekdays.includes(wd)) ?? null;
}

export function estimateMinutes(w: { estimatedMin: number | null; exercises: ExerciseTemplate[] }, defaultRest = 90): number {
  if (w.estimatedMin) return w.estimatedMin;
  let sec = 0;
  for (const e of w.exercises) {
    if (e.kind === 'cardio') sec += e.durationSec ?? 600;
    else {
      const sets = e.sets ?? 3;
      const work = e.durationSec ?? 40;
      sec += sets * (work + (e.restSec ?? defaultRest)) + 60;
    }
  }
  return Math.max(5, Math.round(sec / 60 / 5) * 5);
}

export function blankTemplate(partial: Partial<ExerciseTemplate> = {}): ExerciseTemplate {
  return {
    id: uid(),
    name: '',
    kind: 'strength',
    equipment: 'other',
    unilateral: false,
    loadMode: 'total',
    muscleGroup: '',
    sets: 3,
    repsMin: 8,
    repsMax: 12,
    repsSuggested: null,
    durationSec: null,
    durationMaxSec: null,
    sideUnit: null,
    restSec: null,
    notes: '',
    sourceId: null,
    ...partial,
  };
}

// ---------- Histórico por exercício ----------

export interface ExercisePerf {
  date: string;
  sessionId: string;
  ex: SessionExercise;
}

/** Todas as execuções registradas de um exercício (mais recentes primeiro). */
export async function exerciseHistory(name: string, opts: { excludeSessionId?: string; beforeDate?: string } = {}): Promise<ExercisePerf[]> {
  const key = normalizeName(name);
  const sessions = (await db.sessions.toArray()).filter(alive);
  const out: ExercisePerf[] = [];
  for (const s of sessions) {
    if (opts.excludeSessionId && s.id === opts.excludeSessionId) continue;
    if (opts.beforeDate && s.date > opts.beforeDate) continue;
    for (const ex of s.exercises) {
      if (normalizeName(ex.name) !== key) continue;
      const hasData = ex.sets_log.some((st) => st.done) || (ex.kind === 'cardio' && ex.done);
      if (hasData) out.push({ date: s.date, sessionId: s.id, ex });
    }
  }
  const startedAt = new Map(sessions.map((s) => [s.id, s.startedAt]));
  out.sort((a, b) => (a.date === b.date ? (startedAt.get(b.sessionId) ?? 0) - (startedAt.get(a.sessionId) ?? 0) : a.date < b.date ? 1 : -1));
  return out;
}

export function effectiveLoad(ex: Pick<ExerciseTemplate, 'loadMode'>, weight: number | null): number {
  if (!weight) return 0;
  return ex.loadMode === 'per_side' ? weight * 2 : weight;
}

export function e1rm(weight: number, reps: number): number {
  if (reps <= 1) return weight;
  return weight * (1 + reps / 30); // Epley
}

export function doneSets(ex: SessionExercise): SetEntry[] {
  return ex.sets_log.filter((s) => s.done);
}

export function exerciseVolume(ex: SessionExercise): number {
  return doneSets(ex).reduce((acc, s) => acc + effectiveLoad(ex, s.weight) * (s.reps ?? 0), 0);
}

export function sessionVolume(s: Session): number {
  return s.exercises.reduce((a, e) => a + (e.kind === 'cardio' ? 0 : exerciseVolume(e)), 0);
}

export interface Best {
  maxWeight: number | null;
  maxWeightReps: number | null;
  maxE1rm: number | null;
  maxReps: number | null;
  maxVolume: number | null;
  date: string | null;
}

export function bestOf(history: ExercisePerf[]): Best {
  const b: Best = { maxWeight: null, maxWeightReps: null, maxE1rm: null, maxReps: null, maxVolume: null, date: null };
  for (const h of history) {
    const vol = exerciseVolume(h.ex);
    if (vol > 0 && (b.maxVolume === null || vol > b.maxVolume)) b.maxVolume = vol;
    for (const s of doneSets(h.ex)) {
      if (s.weight && (b.maxWeight === null || s.weight > b.maxWeight || (s.weight === b.maxWeight && (s.reps ?? 0) > (b.maxWeightReps ?? 0)))) {
        b.maxWeight = s.weight;
        b.maxWeightReps = s.reps;
        b.date = h.date;
      }
      if (s.weight && s.reps) {
        const e = e1rm(s.weight, s.reps);
        if (b.maxE1rm === null || e > b.maxE1rm) b.maxE1rm = e;
      }
      if (s.reps && (b.maxReps === null || s.reps > b.maxReps)) b.maxReps = s.reps;
    }
  }
  return b;
}

// ---------- Sessões ----------

function snapshotExercise(t: ExerciseTemplate, last: SessionExercise | null): SessionExercise {
  const n = t.sets ?? (last ? last.sets_log.length : 0) ?? 0;
  const lastDone = last ? last.sets_log.filter((s) => s.done) : [];
  const sets_log: SetEntry[] =
    t.kind === 'cardio'
      ? []
      : Array.from({ length: Math.max(n, 1) }, (_, i) => {
          // Preferência: o que foi realizado na última sessão; senão, a sugestão da ficha.
          const ref = lastDone[i] ?? lastDone[lastDone.length - 1];
          const timeBased = isTimeBased(t);
          const weight = ref?.weight ?? null;
          const reps = timeBased ? null : ref?.reps ?? suggestedReps(t);
          const durationSec = ref?.durationSec ?? t.durationSec ?? null;
          return {
            id: uid(),
            weight,
            reps,
            durationSec,
            rir: null,
            done: false,
            prefilled: weight !== null || reps !== null || durationSec !== null,
          };
        });
  return {
    ...clone(t),
    id: uid(),
    templateId: t.id,
    done: false,
    manualDone: false,
    sets_log,
    cardio:
      t.kind === 'cardio'
        ? {
            modality: last?.cardio?.modality || t.name,
            durationMin: t.durationSec ? Math.round(t.durationSec / 60) : last?.cardio?.durationMin ?? null,
            speed: last?.cardio?.speed ?? null,
            incline: last?.cardio?.incline ?? null,
            distanceKm: null,
            rpe: null,
          }
        : null,
    difficulty: null,
    logNotes: '',
  };
}

/** Monta (sem gravar) uma sessão a partir de um treino da ficha, pré-preenchida com a sessão anterior. */
export async function buildSession(date: string, w: Workout | null, opts: { manual?: boolean } = {}): Promise<Session> {
  const exercises: SessionExercise[] = [];
  for (const t of w?.exercises ?? []) {
    const hist = await exerciseHistory(t.name);
    exercises.push(snapshotExercise(t, hist[0]?.ex ?? null));
  }
  const s: Session = {
    id: uid(),
    updatedAt: 0,
    date,
    workoutId: w?.id ?? null,
    programId: w?.programId ?? null,
    workoutName: w?.name ?? 'Treino livre',
    muscleGroups: w?.muscleGroups ?? [],
    status: 'in_progress',
    startedAt: Date.now(),
    finishedAt: null,
    manual: !!opts.manual,
    notes: '',
    exercises,
  };
  return s;
}

export function templateToSessionExercise(t: ExerciseTemplate, last: SessionExercise | null): SessionExercise {
  return snapshotExercise(t, last);
}

/** Cria e grava uma sessão. */
export async function createSession(date: string, w: Workout | null, opts: { manual?: boolean } = {}): Promise<Session> {
  return put('sessions', await buildSession(date, w, opts));
}

export async function sessionsOn(date: string): Promise<Session[]> {
  return (await db.sessions.where('date').equals(date).toArray()).filter(alive).sort((a, b) => a.startedAt - b.startedAt);
}

/** Recalcula o status "done" de um exercício após mudanças nas séries. */
export function recomputeExercise(ex: SessionExercise): SessionExercise {
  if (ex.kind === 'cardio') return ex;
  const allDone = ex.sets_log.length > 0 && ex.sets_log.every((s) => s.done);
  return { ...ex, done: ex.manualDone || allDone };
}

export function sessionProgress(s: Session): { done: number; total: number; pct: number } {
  const total = s.exercises.length;
  const done = s.exercises.filter((e) => e.done).length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

export async function saveSession(s: Session): Promise<Session> {
  return put('sessions', s);
}

/** Marca recordes pessoais nas séries e finaliza a sessão. Retorna os recordes. */
export async function finishSession(s: Session): Promise<{ session: Session; prs: PR[] }> {
  const prs = await detectPRs(s);
  const prSetIds = new Set(prs.map((p) => p.setId));
  const exercises = s.exercises.map((e) => ({ ...e, sets_log: e.sets_log.map((st) => ({ ...st, isPR: prSetIds.has(st.id) })) }));
  const session = await put('sessions', { ...s, exercises, status: 'completed' as const, finishedAt: Date.now() });
  return { session, prs };
}

export interface PR {
  exercise: string;
  type: 'carga' | '1RM estimado' | 'repetições';
  value: number;
  previous: number | null;
  setId: string;
}

export async function detectPRs(s: Session): Promise<PR[]> {
  const out: PR[] = [];
  for (const ex of s.exercises) {
    if (ex.kind === 'cardio') continue;
    const sets = doneSets(ex);
    if (!sets.length) continue;
    const prev = bestOf(await exerciseHistory(ex.name, { excludeSessionId: s.id, beforeDate: s.date }));
    const hadHistory = prev.maxWeight !== null || prev.maxReps !== null;
    if (!hadHistory) continue; // primeira execução não conta como recorde
    const topW = sets.reduce<SetEntry | null>((a, b) => ((b.weight ?? 0) > (a?.weight ?? 0) ? b : a), null);
    if (topW?.weight && prev.maxWeight !== null && topW.weight > prev.maxWeight) {
      out.push({ exercise: ex.name, type: 'carga', value: topW.weight, previous: prev.maxWeight, setId: topW.id });
      continue;
    }
    let bestE: { v: number; id: string } | null = null;
    for (const st of sets) if (st.weight && st.reps) {
      const v = e1rm(st.weight, st.reps);
      if (!bestE || v > bestE.v) bestE = { v, id: st.id };
    }
    if (bestE && prev.maxE1rm !== null && bestE.v > prev.maxE1rm + 0.01) {
      out.push({ exercise: ex.name, type: '1RM estimado', value: Math.round(bestE.v * 10) / 10, previous: Math.round(prev.maxE1rm * 10) / 10, setId: bestE.id });
      continue;
    }
    if (!sets.some((x) => x.weight)) {
      const topR = sets.reduce<SetEntry | null>((a, b) => ((b.reps ?? 0) > (a?.reps ?? 0) ? b : a), null);
      if (topR?.reps && prev.maxReps !== null && topR.reps > prev.maxReps)
        out.push({ exercise: ex.name, type: 'repetições', value: topR.reps, previous: prev.maxReps, setId: topR.id });
    }
  }
  return out;
}

/** Marca manualmente o dia como concluído (cria sessão se necessário). */
export async function markDayDone(date: string, w: Workout | null): Promise<void> {
  const ss = await sessionsOn(date);
  if (ss.length) {
    for (const s of ss) if (s.status !== 'completed') await put('sessions', { ...s, status: 'completed' as const, finishedAt: Date.now() });
    return;
  }
  const s = await createSession(date, w, { manual: true });
  await put('sessions', { ...s, status: 'completed' as const, finishedAt: Date.now() });
}

function hasLoggedData(s: Session): boolean {
  return s.exercises.some((e) => e.done || e.sets_log.some((x) => x.done));
}

/** Desmarca o dia: sessões voltam a "em andamento"; sessões manuais vazias são removidas. */
export async function unmarkDay(date: string): Promise<void> {
  for (const s of await sessionsOn(date)) {
    if (s.status !== 'completed') continue;
    if (s.manual && !hasLoggedData(s)) await softDelete('sessions', s.id);
    else await put('sessions', { ...s, status: 'in_progress' as const, finishedAt: null });
  }
}

// ---------- Semana ----------

export type DayStatus = 'done' | 'progress' | 'pending' | 'rest';

export function dayStatus(date: string, sessions: Session[], workouts: Workout[]): DayStatus {
  const ss = sessions.filter((s) => s.date === date && !s.deleted);
  if (ss.some((s) => s.status === 'completed')) return 'done';
  if (ss.length) return 'progress';
  return workoutForDate(date, workouts) ? 'pending' : 'rest';
}

export function completedDates(sessions: Session[]): Set<string> {
  return new Set(sessions.filter((s) => !s.deleted && s.status === 'completed').map((s) => s.date));
}

export function weekCompletedCount(start: string, done: Set<string>): number {
  return weekDates(start).filter((d) => done.has(d)).length;
}

/** Semanas consecutivas com a meta atingida (a semana atual só conta se já atingiu). */
export function weekStreak(done: Set<string>, goal: number, today = todayISO()): number {
  let ws = weekStart(today);
  let streak = 0;
  if (weekCompletedCount(ws, done) >= goal) streak++;
  ws = addDays(ws, -7);
  while (weekCompletedCount(ws, done) >= goal) {
    streak++;
    ws = addDays(ws, -7);
  }
  return streak;
}

// ---------- Progressão ----------

const INCREMENT: Record<string, number> = { barbell: 2.5, dumbbell: 1, machine: 2.5, cable: 2.5, other: 2.5, bodyweight: 0 };

/** Sugestão conservadora e opcional de aumento de carga. Nunca altera nada automaticamente. */
export function progressionHint(t: Pick<ExerciseTemplate, 'equipment' | 'loadMode' | 'sets' | 'repsMax' | 'kind'>, last: SessionExercise | null): string | null {
  if (!last || t.kind === 'cardio' || !t.repsMax) return null;
  const sets = doneSets(last);
  const needed = t.sets ?? sets.length;
  if (sets.length < needed || !sets.length) return null;
  const allTop = sets.every((s) => (s.reps ?? 0) >= (t.repsMax as number));
  const effortOk = sets.every((s) => s.rir === null || s.rir >= 1) && last.difficulty !== 'muito_dificil';
  if (!allTop || !effortOk) return null;
  const weights = sets.map((s) => s.weight ?? 0);
  const base = Math.min(...weights);
  if (t.equipment === 'bodyweight' || base <= 0) return 'Todas as séries no topo da faixa — considere adicionar carga ou dificultar a execução.';
  const inc = INCREMENT[t.equipment] ?? 2.5;
  const suffix = t.loadMode === 'per_side' ? ' por lado' : '';
  return `Você atingiu ${t.repsMax} reps em todas as séries. Sugestão opcional: ${(base + inc).toLocaleString('pt-BR')} kg${suffix} (+${inc.toLocaleString('pt-BR')}).`;
}

export function newSet(prev?: SetEntry): SetEntry {
  const s: SetEntry = { id: uid(), weight: prev?.weight ?? null, reps: prev?.reps ?? null, durationSec: prev?.durationSec ?? null, rir: null, done: false };
  return { ...s, prefilled: s.weight !== null || s.reps !== null || s.durationSec !== null };
}

/** Campos da prescrição copiados da ficha para o registro da sessão (nunca toca no que foi registrado). */
export const PRESCRIPTION_FIELDS = ['sets', 'repsMin', 'repsMax', 'repsSuggested', 'durationSec', 'durationMaxSec', 'sideUnit', 'restSec', 'unilateral', 'kind'] as const;

/**
 * Atualiza a prescrição dos exercícios de sessões EM ANDAMENTO a partir da ficha corrigida
 * e preenche com a sugestão apenas os campos REPS vazios de séries ainda não concluídas.
 * Sessões finalizadas, séries concluídas, cargas, checkboxes e observações ficam intactos.
 */
export async function refreshOpenSessions(workouts: Workout[]): Promise<number> {
  const byWorkout = new Map(workouts.map((w) => [w.id, w]));
  const open = (await db.sessions.toArray()).filter((s) => alive(s) && s.status === 'in_progress' && s.workoutId && byWorkout.has(s.workoutId));
  let changed = 0;
  for (const s of open) {
    const tpl = new Map(byWorkout.get(s.workoutId!)!.exercises.map((e) => [e.id, e]));
    let dirty = false;
    const exercises = s.exercises.map((ex) => {
      const t = tpl.get(ex.templateId);
      if (!t) return ex;
      // Tipo mudou (ex.: farmer's walk lido antes como aeróbico) e nada foi registrado: recria o bloco de séries.
      if (t.kind !== ex.kind && !ex.done && !ex.sets_log.some((x) => x.done)) {
        dirty = true;
        return { ...snapshotExercise(t, null), id: ex.id, difficulty: ex.difficulty, logNotes: ex.logNotes };
      }
      const next = { ...ex } as SessionExercise;
      for (const k of PRESCRIPTION_FIELDS) (next as unknown as Record<string, unknown>)[k] = t[k] ?? null;
      const sug = suggestedReps(next);
      next.sets_log = ex.sets_log.map((st) => (!st.done && st.reps === null && sug !== null ? { ...st, reps: sug, prefilled: true } : st));
      if (JSON.stringify(next) !== JSON.stringify(ex)) dirty = true;
      return next;
    });
    if (dirty) {
      await put('sessions', { ...s, exercises });
      changed++;
    }
  }
  return changed;
}
