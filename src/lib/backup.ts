import { COLLECTIONS, db, putMany, table } from './db';
import type { CollectionName, Session, SyncMeta } from './types';

export interface BackupFile {
  app: 'GymTrack' | 'RepLog';
  version: 1;
  exportedAt: string;
  data: Record<CollectionName, unknown[]>;
}

export async function buildBackup(): Promise<BackupFile> {
  const data = {} as Record<CollectionName, unknown[]>;
  for (const c of COLLECTIONS) {
    const rows = (await table(c).toArray()).filter((r) => !r.deleted);
    data[c] = rows.map((r) => {
      const { dirty: _d, ...rest } = r;
      void _d;
      return rest;
    });
  }
  return { app: 'GymTrack', version: 1, exportedAt: new Date().toISOString(), data };
}

export function isBackup(v: unknown): v is BackupFile {
  return !!v && typeof v === 'object' && ['GymTrack', 'RepLog'].includes((v as BackupFile).app) && !!(v as BackupFile).data;
}

/** Restaura um backup: registros com o mesmo id são substituídos; os demais são preservados. */
export async function restoreBackup(b: BackupFile): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const c of COLLECTIONS) {
    const rows = (b.data[c] ?? []).filter((r): r is SyncMeta => !!r && typeof (r as SyncMeta).id === 'string');
    if (rows.length) await putMany(c, rows.map((r) => ({ ...r, deleted: 0 as const })));
    counts[c] = rows.length;
  }
  return counts;
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function historyCSV(): Promise<string> {
  const sessions = ((await db.sessions.toArray()) as Session[]).filter((s) => !s.deleted).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startedAt - b.startedAt));
  const head = ['data', 'treino', 'status', 'exercicio', 'tipo', 'serie', 'carga_kg', 'modo_carga', 'repeticoes', 'tempo_s', 'rir', 'serie_concluida', 'exercicio_concluido', 'dificuldade', 'aerobico_modalidade', 'aerobico_min', 'velocidade_kmh', 'inclinacao', 'distancia_km', 'intensidade', 'observacoes'];
  const lines = [head.join(',')];
  for (const s of sessions) {
    for (const e of s.exercises) {
      const base = [s.date, s.workoutName, s.status === 'completed' ? 'concluido' : 'incompleto', e.name, e.kind];
      const tail = [e.difficulty ?? '', e.cardio?.modality ?? '', e.cardio?.durationMin ?? '', e.cardio?.speed ?? '', e.cardio?.incline ?? '', e.cardio?.distanceKm ?? '', e.cardio?.rpe ?? '', e.logNotes];
      if (!e.sets_log.length) {
        lines.push([...base, '', '', '', '', '', '', '', e.done ? 'sim' : 'nao', ...tail].map(csvCell).join(','));
      }
      e.sets_log.forEach((st, i) => {
        lines.push([...base, i + 1, st.weight ?? '', e.loadMode === 'per_side' ? 'por_lado' : 'total', st.reps ?? '', st.durationSec ?? '', st.rir ?? '', st.done ? 'sim' : 'nao', e.done ? 'sim' : 'nao', ...tail].map(csvCell).join(','));
      });
    }
  }
  return lines.join('\n');
}

export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
