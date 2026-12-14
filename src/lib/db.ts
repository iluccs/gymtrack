import Dexie, { type Table } from 'dexie';
import { sideUnitInText } from './prescription';
import type { BodyMeasurement, CollectionName, ExerciseTemplate, Profile, Program, Session, SyncMeta, Workout } from './types';

export interface MetaRow {
  key: string;
  value: unknown;
}

class GymTrackDB extends Dexie {
  profile!: Table<Profile, string>;
  programs!: Table<Program, string>;
  workouts!: Table<Workout, string>;
  sessions!: Table<Session, string>;
  measurements!: Table<BodyMeasurement, string>;
  meta!: Table<MetaRow, string>;

  constructor(name = 'gymtrack') {
    super(name);
    this.version(1).stores({
      profile: 'id, dirty',
      programs: 'id, active, archived, dirty',
      workouts: 'id, programId, dirty',
      sessions: 'id, date, workoutId, status, dirty',
      measurements: 'id, date, dirty',
      meta: 'key',
    });
    // v2: prescrição completa (repetições sugeridas, faixa de duração, repetições por lado).
    // Mesmo esquema de índices; o upgrade só acrescenta campos novos com valores neutros e deduz
    // "por lado/perna" das observações. Nada é removido e séries/cargas/checkboxes não são tocados.
    this.version(2)
      .stores({
        profile: 'id, dirty',
        programs: 'id, active, archived, dirty',
        workouts: 'id, programId, dirty',
        sessions: 'id, date, workoutId, status, dirty',
        measurements: 'id, date, dirty',
        meta: 'key',
      })
      .upgrade(async (tx) => {
        await tx.table('workouts').toCollection().modify((w: Workout) => {
          w.exercises = (w.exercises ?? []).map((e) => normalizeTemplate(e));
        });
        await tx.table('sessions').toCollection().modify((s: Session) => {
          s.exercises = (s.exercises ?? []).map((e) => normalizeTemplate(e));
        });
      });
  }
}

/** Completa um exercício gravado por versões antigas com os campos novos da prescrição. */
export function normalizeTemplate<T extends ExerciseTemplate>(e: T): T {
  const sideUnit = e.sideUnit ?? sideUnitInText(e.notes ?? '');
  return {
    ...e,
    repsSuggested: e.repsSuggested ?? null,
    durationMaxSec: e.durationMaxSec ?? null,
    sideUnit: sideUnit ?? null,
    unilateral: e.unilateral || !!sideUnit,
    sourceId: e.sourceId ?? null,
  };
}

export const db = new GymTrackDB();

export const COLLECTIONS: CollectionName[] = ['profile', 'programs', 'workouts', 'sessions', 'measurements'];

export function table(name: CollectionName): Table<SyncMeta & Record<string, unknown>, string> {
  return db[name] as unknown as Table<SyncMeta & Record<string, unknown>, string>;
}

type Listener = () => void;
const listeners = new Set<Listener>();
/** Notificado a cada gravação local (usado pelo agendador de sincronização). */
export function onLocalWrite(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emitWrite() {
  listeners.forEach((l) => l());
}

/** Grava (insere/atualiza) um registro marcando-o para sincronização. */
export async function put<T extends SyncMeta>(name: CollectionName, row: T, opts: { keepUpdatedAt?: boolean } = {}): Promise<T> {
  const r = { ...row, updatedAt: opts.keepUpdatedAt && row.updatedAt ? row.updatedAt : Date.now(), dirty: 1 as const, deleted: (row.deleted ?? 0) as 0 | 1 };
  await table(name).put(r as never);
  emitWrite();
  return r;
}

export async function putMany<T extends SyncMeta>(name: CollectionName, rows: T[]): Promise<void> {
  const now = Date.now();
  await table(name).bulkPut(rows.map((row) => ({ ...row, updatedAt: now, dirty: 1, deleted: row.deleted ?? 0 })) as never);
  emitWrite();
}

/** Exclusão lógica: mantém o registro para propagar a exclusão à nuvem. */
export async function softDelete(name: CollectionName, id: string): Promise<void> {
  const row = await table(name).get(id);
  if (!row) return;
  await table(name).put({ ...row, deleted: 1, dirty: 1, updatedAt: Date.now() } as never);
  emitWrite();
}

export const alive = <T extends SyncMeta>(r: T | undefined): r is T => !!r && !r.deleted;

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const r = await db.meta.get(key);
  return (r?.value as T) ?? fallback;
}
export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

/** Pede ao navegador armazenamento persistente (reduz risco de limpeza pelo Safari). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    /* ignora */
  }
  return false;
}

// Copie também os metadados de propriedade e sincronização antes de criar o perfil.
export async function migrateLocalDatabase() {
  if (await db.profile.count() || !(await Dexie.exists('replog'))) return;
  const previous = new GymTrackDB('replog');
  try {
    const snapshot = await previous.transaction('r', previous.tables, () =>
      Promise.all(previous.tables.map(async table => ({
        name: table.name, rows: await table.toArray(),
      })))
    );
    await db.transaction('rw', db.tables, async () => {
      if (await db.profile.count()) return;
      for (const { name, rows } of snapshot) await db.table(name).bulkAdd(rows);
    });
  } finally {
    previous.close();
  }
}
