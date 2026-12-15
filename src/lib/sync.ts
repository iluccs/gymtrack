import { disableAlerts } from './restAlerts';
// Sincronização offline-first entre IndexedDB (Dexie) e Supabase.
//
// Modelo: cada registro local vira uma linha em `gymtrack_records` (id, collection, data jsonb,
// updated_at). Gravações locais marcam `dirty = 1`. A sincronização:
//   1. PULL: baixa linhas alteradas no servidor desde o último cursor (server_ts) e aplica
//      last-write-wins por updated_at (uma alteração local pendente mais nova é preservada).
//   2. PUSH: envia via upsert (chave user_id + id) os registros pendentes e limpa `dirty`
//      apenas se o registro não foi alterado durante o envio.
// IDs são UUIDs gerados no cliente, então reenvios nunca duplicam registros.

import { COLLECTIONS, db, getMeta, normalizeTemplate, onLocalWrite, setMeta, table } from './db';
import { ensureProfile } from './repo';
import { supabase } from './supabase';
import type { CollectionName, ExerciseTemplate, SyncMeta } from './types';

export type SyncState = 'local' | 'signed_out' | 'idle' | 'syncing' | 'offline' | 'error';

interface Status {
  state: SyncState;
  lastSync: number | null;
  pending: number;
  error: string | null;
}

let status: Status = { state: supabase ? 'signed_out' : 'local', lastSync: null, pending: 0, error: null };
const subs = new Set<(s: Status) => void>();
export function getSyncStatus(): Status {
  return status;
}
export function subscribeSync(fn: (s: Status) => void): () => void {
  subs.add(fn);
  fn(status);
  return () => subs.delete(fn);
}
function setStatus(p: Partial<Status>) {
  status = { ...status, ...p };
  subs.forEach((f) => f(status));
}

let recordsTable = 'gymtrack_records';
const OWNER_KEY = 'owner_user_id';

/** Apaga todos os dados deste aparelho (treinos, fichas, perfil, cursor de sync). */
export async function wipeLocalData(): Promise<void> {
  await disableAlerts().catch(() => {});
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
  try {
    localStorage.removeItem('gymtrack-timer');
  } catch {
    /* ignora */
  }
  await ensureProfile();
}

/**
 * Garante que os dados locais pertencem ao usuário logado.
 * - Aparelho sem dono (primeiro login, ou dados criados no modo local): os dados são mantidos e enviados à conta.
 * - Aparelho de outro usuário: os dados locais são apagados antes de baixar os da conta atual.
 */
export async function ensureOwner(userId: string): Promise<'kept' | 'wiped' | 'same'> {
  const owner = await getMeta<string | null>(OWNER_KEY, null);
  if (owner === userId) return 'same';
  let result: 'kept' | 'wiped' = 'kept';
  if (owner && owner !== userId) {
    await wipeLocalData();
    result = 'wiped';
  }
  await setMeta(OWNER_KEY, userId);
  return result;
}
const CURSOR_KEY = 'sync_cursor';

export async function countPending(): Promise<number> {
  let n = 0;
  for (const c of COLLECTIONS) n += await table(c).where('dirty').equals(1).count();
  return n;
}

interface RemoteRow {
  id: string;
  collection: CollectionName;
  data: Record<string, unknown>;
  updated_at: number;
  deleted: boolean;
  server_ts: string;
}

/** Aplica uma linha remota localmente (last-write-wins). Exportada para testes. */
export async function applyRemote(row: Pick<RemoteRow, 'id' | 'collection' | 'data' | 'updated_at' | 'deleted'>): Promise<boolean> {
  if (!COLLECTIONS.includes(row.collection)) return false;
  const t = table(row.collection);
  const local = await t.get(row.id);
  if (local && local.dirty && local.updatedAt > row.updated_at) return false;
  if (local && !local.dirty && local.updatedAt >= row.updated_at && !!local.deleted === row.deleted) return false;
  let data = row.data as Record<string, unknown>;
  // registros gravados por versões antigas do app recebem os campos novos da prescrição
  if ((row.collection === 'workouts' || row.collection === 'sessions') && Array.isArray(data.exercises))
    data = { ...data, exercises: (data.exercises as ExerciseTemplate[]).map((e) => normalizeTemplate(e)) };
  await t.put({ ...data, id: row.id, updatedAt: row.updated_at, deleted: row.deleted ? 1 : 0, dirty: 0 } as never);
  return true;
}

async function pull(userId: string): Promise<void> {
  if (!supabase) return;
  const cursor = await getMeta<string | null>(CURSOR_KEY, null);
  // pequena sobreposição de 10s para não perder gravações concorrentes; reaplicar é idempotente
  const since = cursor ? new Date(new Date(cursor).getTime() - 10_000).toISOString() : '1970-01-01T00:00:00Z';
  let maxTs = cursor;
  let from = 0;
  const page = 500;
  for (;;) {
    const { data, error } = await supabase
      .from(recordsTable)
      .select('id, collection, data, updated_at, deleted, server_ts')
      .eq('user_id', userId)
      .gt('server_ts', since)
      .order('server_ts', { ascending: true })
      .range(from, from + page - 1);
    // Instalações que ainda não aplicaram a migração SQL.
    if (error?.code === 'PGRST205' && recordsTable === 'gymtrack_records' && from === 0) {
      recordsTable = 'replog_records';
      continue;
    }
    if (error) throw error;
    const rows = (data ?? []) as RemoteRow[];
    for (const r of rows) {
      await applyRemote(r);
      if (!maxTs || r.server_ts > maxTs) maxTs = r.server_ts;
    }
    if (rows.length < page) break;
    from += page;
  }
  if (maxTs) await setMeta(CURSOR_KEY, maxTs);
}

async function push(userId: string): Promise<void> {
  if (!supabase) return;
  for (const c of COLLECTIONS) {
    const rows = (await table(c).where('dirty').equals(1).toArray()) as (SyncMeta & Record<string, unknown>)[];
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      const payload = chunk.map((r) => {
        const { dirty: _d, deleted, updatedAt, ...data } = r;
        void _d;
        return { id: r.id, user_id: userId, collection: c, data, updated_at: updatedAt, deleted: !!deleted };
      });
      const { error } = await supabase.from(recordsTable).upsert(payload, { onConflict: 'user_id,id' });
      if (error) throw error;
      await db.transaction('rw', table(c), async () => {
        for (const r of chunk) {
          const cur = await table(c).get(r.id);
          if (cur && cur.updatedAt === r.updatedAt) await table(c).update(r.id, { dirty: 0 } as never);
        }
      });
    }
  }
}

/** Envia o que estiver pendente, apaga os dados do aparelho e sai da conta. */
export async function signOutAndWipe(): Promise<void> {
  await wipeLocalData();
  await supabase?.auth.signOut();
}

let running: Promise<void> | null = null;
let again = false;

export async function syncNow(): Promise<void> {
  if (!supabase) {
    setStatus({ state: 'local', pending: await countPending() });
    return;
  }
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user) {
        setStatus({ state: 'signed_out', pending: await countPending() });
        return;
      }
      if (!navigator.onLine) {
        setStatus({ state: 'offline', pending: await countPending() });
        return;
      }
      setStatus({ state: 'syncing', error: null });
      await ensureOwner(user.id);
      recordsTable = 'gymtrack_records';
      await pull(user.id);
      await push(user.id);
      setStatus({ state: 'idle', lastSync: Date.now(), pending: await countPending(), error: null });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      setStatus({ state: navigator.onLine ? 'error' : 'offline', error: msg, pending: await countPending() });
    } finally {
      running = null;
      if (again) {
        again = false;
        void syncNow();
      }
    }
  })();
  return running;
}

let timer: ReturnType<typeof setTimeout> | null = null;
function schedule(ms = 2500) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), ms);
}

let started = false;
/** Liga os gatilhos automáticos de sincronização. */
export function startAutoSync(): void {
  if (started) return;
  started = true;
  onLocalWrite(() => {
    void countPending().then((pending) => setStatus({ pending }));
    schedule();
  });
  window.addEventListener('online', () => schedule(500));
  window.addEventListener('offline', () => setStatus({ state: supabase ? 'offline' : 'local' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(300);
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow();
  }, 60_000);
  supabase?.auth.onAuthStateChange(() => schedule(100));
  void syncNow();
}
