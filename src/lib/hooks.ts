import { useLiveQuery } from 'dexie-react-hooks';
import { alive, db } from './db';
import { DEFAULT_SETTINGS, PROFILE_ID, defaultProfile, getActiveProgramId } from './repo';
import type { BodyMeasurement, Profile, Program, Session, Workout } from './types';

export function useProfile(): Profile {
  const p = useLiveQuery(() => db.profile.get(PROFILE_ID), []);
  const base = p ?? defaultProfile();
  return { ...base, settings: { ...DEFAULT_SETTINGS, ...base.settings } };
}

export function usePrograms(): Program[] | undefined {
  return useLiveQuery(async () => (await db.programs.toArray()).filter(alive).sort((a, b) => b.createdAt - a.createdAt), []);
}

export function useActiveProgram(): { program: Program | null; workouts: Workout[] } | undefined {
  return useLiveQuery(async () => {
    const id = await getActiveProgramId();
    if (!id) return { program: null, workouts: [] };
    const program = (await db.programs.get(id)) ?? null;
    const workouts = (await db.workouts.where('programId').equals(id).toArray()).filter(alive).sort((a, b) => a.order - b.order);
    return { program, workouts };
  }, []);
}

export function useWorkoutsOf(programId: string | null): Workout[] {
  return (
    useLiveQuery(async () => (programId ? (await db.workouts.where('programId').equals(programId).toArray()).filter(alive).sort((a, b) => a.order - b.order) : []), [programId]) ?? []
  );
}

export function useAllSessions(): Session[] | undefined {
  return useLiveQuery(async () => (await db.sessions.toArray()).filter(alive), []);
}

export function useSessionsBetween(from: string, to: string): Session[] | undefined {
  return useLiveQuery(async () => (await db.sessions.where('date').between(from, to, true, true).toArray()).filter(alive), [from, to]);
}

export function useMeasurements(): BodyMeasurement[] | undefined {
  return useLiveQuery(async () => (await db.measurements.toArray()).filter(alive).sort((a, b) => (a.date < b.date ? -1 : 1)), []);
}
