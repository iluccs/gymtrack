// Atualiza uma ficha já cadastrada a partir de um arquivo importado, sem criar ficha duplicada.
// Os IDs dos treinos e exercícios existentes são preservados, então o vínculo com as sessões
// registradas continua o mesmo. O histórico (sessões, cargas, repetições, checkboxes) não é tocado:
// apenas sessões em andamento recebem a prescrição corrigida (ver refreshOpenSessions).

import type { ParsedProgram, ParsedWorkout } from '../import/parser';
import { alive, db, put, putMany } from './db';
import { refreshOpenSessions } from './repo';
import type { ExerciseTemplate, Program, Workout } from './types';
import { normalizeName, uid } from './util';

export interface UpdateSummary {
  workoutsUpdated: number;
  workoutsAdded: number;
  exercisesUpdated: number;
  exercisesAdded: number;
  exercisesRemoved: number;
  openSessionsRefreshed: number;
}

const sameDays = (a: number[], b: number[]) => a.length > 0 && a.length === b.length && a.every((x) => b.includes(x));

/** Procura entre as fichas existentes uma com o mesmo nome (ativa primeiro). */
export async function findProgramByName(name: string): Promise<Program | null> {
  const key = normalizeName(name);
  if (!key) return null;
  const progs = (await db.programs.toArray()).filter((p) => alive(p) && normalizeName(p.name) === key);
  progs.sort((a, b) => b.active - a.active || b.createdAt - a.createdAt);
  return progs[0] ?? null;
}

/** Associa cada exercício importado a um existente: id de origem > nome > mesma posição (troca de exercício). */
export function mergeExercises(existing: ExerciseTemplate[], incoming: ExerciseTemplate[]): { list: ExerciseTemplate[]; updated: number; added: number; removed: number } {
  const used = new Set<string>();
  const incomingNames = new Set(incoming.map((e) => normalizeName(e.name)));
  const match: (ExerciseTemplate | null)[] = incoming.map((p) => {
    const bySource = p.sourceId ? existing.find((e) => !used.has(e.id) && e.sourceId && e.sourceId === p.sourceId) : undefined;
    const byName = bySource ?? existing.find((e) => !used.has(e.id) && normalizeName(e.name) === normalizeName(p.name));
    if (byName) used.add(byName.id);
    return byName ?? null;
  });
  // Exercício trocado na mesma posição (ex.: "Supino reto com barra" → "com halteres")
  incoming.forEach((_, i) => {
    if (match[i]) return;
    const e = existing[i];
    if (e && !used.has(e.id) && !incomingNames.has(normalizeName(e.name))) {
      used.add(e.id);
      match[i] = e;
    }
  });
  let updated = 0;
  let added = 0;
  const list = incoming.map((p, i) => {
    const e = match[i];
    if (!e) {
      added++;
      return { ...p, id: p.id || uid() };
    }
    updated++;
    return {
      ...e,
      // prescrição e classificação vêm do arquivo de referência
      name: p.name,
      kind: p.kind,
      sets: p.sets,
      repsMin: p.repsMin,
      repsMax: p.repsMax,
      repsSuggested: p.repsSuggested ?? null,
      durationSec: p.durationSec,
      durationMaxSec: p.durationMaxSec ?? null,
      sideUnit: p.sideUnit ?? null,
      restSec: p.restSec,
      unilateral: p.unilateral,
      loadMode: p.loadMode,
      notes: p.notes || e.notes,
      sourceId: p.sourceId ?? e.sourceId ?? null,
      // personalizações feitas no app são mantidas quando o arquivo não informa nada melhor
      equipment: p.equipment !== 'other' ? p.equipment : e.equipment,
      muscleGroup: e.muscleGroup || p.muscleGroup,
    };
  });
  return { list, updated, added, removed: existing.filter((e) => !used.has(e.id)).length };
}

function findWorkout(existing: Workout[], pw: ParsedWorkout, used: Set<string>): Workout | undefined {
  const free = existing.filter((w) => !used.has(w.id));
  return free.find((w) => normalizeName(w.name) === normalizeName(pw.name)) ?? free.find((w) => sameDays(w.weekdays, pw.weekdays));
}

/** Aplica a ficha importada sobre uma ficha existente (mesmo id), sem duplicar. */
export async function updateProgramFromParsed(programId: string, parsed: ParsedProgram, source: string): Promise<UpdateSummary> {
  const program = await db.programs.get(programId);
  if (!program || !alive(program)) throw new Error('Ficha não encontrada.');
  const existing = (await db.workouts.where('programId').equals(programId).toArray()).filter(alive).sort((a, b) => a.order - b.order);
  const used = new Set<string>();
  const sum: UpdateSummary = { workoutsUpdated: 0, workoutsAdded: 0, exercisesUpdated: 0, exercisesAdded: 0, exercisesRemoved: 0, openSessionsRefreshed: 0 };
  const out: Workout[] = [];
  let nextOrder = existing.length;
  for (const pw of parsed.workouts) {
    const w = findWorkout(existing, pw, used);
    if (w) {
      used.add(w.id);
      const m = mergeExercises(w.exercises, pw.exercises);
      sum.workoutsUpdated++;
      sum.exercisesUpdated += m.updated;
      sum.exercisesAdded += m.added;
      sum.exercisesRemoved += m.removed;
      out.push({
        ...w,
        name: pw.name.trim() || w.name,
        weekdays: pw.weekdays.length ? pw.weekdays : w.weekdays,
        muscleGroups: w.muscleGroups.length ? w.muscleGroups : pw.muscleGroups,
        notes: pw.notes || w.notes,
        exercises: m.list,
      });
    } else {
      sum.workoutsAdded++;
      sum.exercisesAdded += pw.exercises.length;
      out.push({ id: uid(), updatedAt: 0, programId, name: pw.name.trim() || `Treino ${nextOrder + 1}`, weekdays: pw.weekdays, muscleGroups: pw.muscleGroups, order: nextOrder++, estimatedMin: null, notes: pw.notes, exercises: pw.exercises });
    }
  }
  // Treinos que não estão no arquivo ficam como estão (nada é apagado).
  if (out.length) await putMany('workouts', out);
  const stamp = new Date().toLocaleDateString('pt-BR');
  await put('programs', { ...program, source: `${source} (atualizada em ${stamp})`, notes: parsed.notes || program.notes });
  sum.openSessionsRefreshed = await refreshOpenSessions(out);
  return sum;
}
