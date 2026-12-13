import Dexie, { type Table } from 'dexie';
import type { BodyMeasurement, CollectionName, Profile, Program, Session, SyncMeta, Workout } from './types';

export interface MetaRow {
  key: string;
  value: unknown;
}

class RepLogDB extends Dexie {
  profile!: Table<Profile, string>;
  programs!: Table<Program, string>;
  workouts!: Table<Workout, string>;
  sessions!: Table<Session, string>;
  measurements!: Table<BodyMeasurement, string>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super('replog');
    this.version(1).stores({
      profile: 'id, dirty',
      programs: 'id, active, archived, dirty',
      workouts: 'id, programId, dirty',
      sessions: 'id, date, workoutId, status, dirty',
      measurements: 'id, date, dirty',
      meta: 'key',
    });
  }
}

export const db = new RepLogDB();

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
