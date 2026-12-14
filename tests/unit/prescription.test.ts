import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { saveProgram } from '../../src/components/ImportSheet';
import { parseByFilename, parseCSV, parseExerciseLine, parseJSON, parseText } from '../../src/import/parser';
import { db, normalizeTemplate, put } from '../../src/lib/db';
import { prescription, restText, suggestedReps } from '../../src/lib/prescription';
import { findProgramByName, updateProgramFromParsed } from '../../src/lib/programUpdate';
import { createSession, doneSets, exerciseHistory, recomputeExercise } from '../../src/lib/repo';
import type { ExerciseTemplate, Workout } from '../../src/lib/types';

const fixture = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const ficha = () => parseJSON(fixture('ficha-exemplo.json'), 'ficha-exemplo');
const ex = (w: { exercises: ExerciseTemplate[] }, name: string) => w.exercises.find((e) => e.name.startsWith(name))!;
/** Versão antiga da mesma ficha: sem `repeticoes_sugeridas` e com o supino ainda com barra. */
function legacyJSON(): string {
  const d = JSON.parse(fixture('ficha-exemplo.json'));
  for (const dia of d.dias) for (const e of dia.exercicios) delete e.repeticoes_sugeridas;
  d.dias[0].exercicios[0].nome = 'Supino reto com barra';
  d.dias[0].exercicios[0].observacoes = '';
  return JSON.stringify(d);
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('importação do JSON anexado', () => {
  const p = ficha();
  it('treinos, dias (dia_semana) e dias de descanso', () => {
    expect(p.name).toBe('Ficha de exemplo');
    expect(p.workouts).toHaveLength(3); // sábado e domingo são descanso (sem exercícios)
    expect(p.workouts.map((w) => w.weekdays)).toEqual([[0], [1], [2]]);
    expect(p.workouts.reduce((a, w) => a + w.exercises.length, 0)).toBe(14);
  });
  it('repetições mínimas, máximas, sugeridas, séries e descanso', () => {
    const a = p.workouts[0];
    expect(ex(a, 'Supino reto com halteres')).toMatchObject({ sets: 3, repsMin: 8, repsMax: 10, repsSuggested: 10, restSec: 120, kind: 'strength', sourceId: 'A01', loadMode: 'per_side' });
    expect(ex(a, 'Crucifixo na máquina')).toMatchObject({ sets: 2, repsMin: 12, repsMax: 15, repsSuggested: 15, restSec: 60 });
    // todos os exercícios por repetições têm faixa e sugestão
    for (const w of p.workouts) for (const e of w.exercises) if (!e.durationSec) expect([e.name, e.repsMin, e.repsMax, e.repsSuggested].includes(null)).toBe(false);
  });
  it('exercícios por tempo: prancha, farmer’s walk e aeróbicos', () => {
    expect(ex(p.workouts[0], 'Prancha frontal')).toMatchObject({ kind: 'core', sets: 3, durationSec: 30, durationMaxSec: 45, repsMin: null, repsSuggested: null, restSec: 45 });
    expect(ex(p.workouts[0], 'Caminhada inclinada')).toMatchObject({ kind: 'cardio', durationSec: 600, sets: null });
    expect(ex(p.workouts[2], 'Farmer')).toMatchObject({ kind: 'core', sets: 3, durationSec: 30, repsMin: null });
    expect(ex(p.workouts[2], 'Prancha lateral')).toMatchObject({ durationSec: 30, sideUnit: 'lado', unilateral: true });
  });
  it('unilaterais: repetições por lado/perna', () => {
    expect(ex(p.workouts[1], 'Agachamento búlgaro')).toMatchObject({ unilateral: true, sideUnit: 'perna', repsSuggested: 10 });
    expect(ex(p.workouts[2], 'Remada unilateral')).toMatchObject({ unilateral: true, sideUnit: 'lado' });
    expect(ex(p.workouts[1], 'Bird dog')).toMatchObject({ sideUnit: 'lado', unilateral: true });
  });
  it('"Carga total do halter" não vira carga por lado', () => {
    expect(ex(p.workouts[1], 'Elevação pélvica')).toMatchObject({ loadMode: 'total' });
  });
  it('JSON antigo sem repeticoes_sugeridas continua sendo lido', () => {
    const v1 = parseJSON(legacyJSON());
    expect(ex(v1.workouts[0], 'Supino reto com barra')).toMatchObject({ repsMin: 8, repsMax: 10, repsSuggested: null, restSec: 120 });
  });
});

describe('texto, CSV e PDF (texto extraído)', () => {
  it('linha com faixa, sugestão, descanso e lado', () => {
    expect(parseExerciseLine('Agachamento búlgaro 3x10 por perna (sugestão: 10) descanso 120s')).toMatchObject({ name: 'Agachamento búlgaro', sets: 3, repsMin: 10, repsMax: 10, repsSuggested: 10, restSec: 120, sideUnit: 'perna' });
    expect(parseExerciseLine('Supino reto com halteres — 3 séries × 8–10 repetições — 10 repetições sugeridas — descanso 120 s')).toMatchObject({ name: 'Supino reto com halteres', sets: 3, repsMin: 8, repsMax: 10, repsSuggested: 10, restSec: 120 });
    expect(parseExerciseLine('Prancha frontal 3x30-45s descanso 45s')).toMatchObject({ sets: 3, durationSec: 30, durationMaxSec: 45, repsMin: null });
  });
  it('ficha em texto (TXT/PDF) mantém sugestão e lado', () => {
    const p = parseText('TREINO A - SEGUNDA - PEITO\nSupino reto com halteres 3x8-10 reps sugeridas 10 descanso 120s\nPrancha lateral 2x30s por lado\nFarmer’s walk 3x30s\n');
    const a = p.workouts[0];
    expect(a.exercises[0]).toMatchObject({ repsMin: 8, repsMax: 10, repsSuggested: 10, restSec: 120 });
    expect(a.exercises[1]).toMatchObject({ durationSec: 30, sideUnit: 'lado', unilateral: true });
    expect(a.exercises[2]).toMatchObject({ kind: 'core', durationSec: 30 });
  });
  it('CSV com colunas separadas (nomes do JSON)', () => {
    const csv = [
      'dia_semana;treino;exercicio;categoria;series;repeticoes_min;repeticoes_max;repeticoes_sugeridas;duracao_segundos;duracao_max_segundos;descanso_segundos;observacoes',
      'segunda;A;Supino reto com halteres;musculação;3;8;10;10;;;120;Carga por halter',
      'segunda;A;Prancha frontal;core;3;;;;30;45;45;',
      'segunda;A;Caminhada inclinada;aeróbico;;;;;600;600;;',
      'terça;B;Agachamento búlgaro;musculação;3;10;10;10;;;120;Por perna',
    ].join('\n');
    const p = parseByFilename('ficha.csv', csv);
    expect(p.workouts).toHaveLength(2);
    expect(p.workouts[0].exercises[0]).toMatchObject({ sets: 3, repsMin: 8, repsMax: 10, repsSuggested: 10, restSec: 120 });
    expect(p.workouts[0].exercises[1]).toMatchObject({ kind: 'core', durationSec: 30, durationMaxSec: 45 });
    expect(p.workouts[0].exercises[2]).toMatchObject({ kind: 'cardio', durationSec: 600 });
    expect(p.workouts[1].exercises[0]).toMatchObject({ sideUnit: 'perna', unilateral: true });
  });
  it('CSV antigo com coluna "repetições" continua funcionando', () => {
    const p = parseCSV('treino;exercício;séries;repetições\nA;Remada;3;30-45s');
    expect(p.workouts[0].exercises[0]).toMatchObject({ durationSec: 30, durationMaxSec: 45, repsMin: null });
  });
});

describe('exibição da prescrição', () => {
  const p = ficha();
  it('séries × faixa de repetições e descanso', () => {
    const supino = ex(p.workouts[0], 'Supino reto com halteres');
    expect(prescription(supino)).toBe('3 séries × 8–10 repetições');
    expect(restText(supino)).toBe('Descanso: 120 segundos');
  });
  it('por lado / por perna', () => {
    expect(prescription(ex(p.workouts[1], 'Agachamento búlgaro'))).toBe('3 séries × 10 repetições por perna');
    expect(prescription(ex(p.workouts[1], 'Bird dog'))).toBe('2 séries × 10 repetições por lado');
  });
  it('tempo em vez de repetições', () => {
    expect(prescription(ex(p.workouts[0], 'Prancha frontal'))).toBe('3 séries × 30–45 segundos');
    expect(prescription(ex(p.workouts[2], 'Prancha lateral'))).toBe('2 séries × 30 segundos por lado');
    expect(prescription(ex(p.workouts[2], 'Farmer'))).toBe('3 séries × 30 segundos');
    expect(prescription(ex(p.workouts[0], 'Caminhada inclinada'))).toBe('10 minutos');
    expect(prescription(ex(p.workouts[1], 'Bicicleta ergométrica'))).toBe('8 minutos');
  });
  it('fichas antigas sem sugestão usam o topo da faixa', () => {
    expect(suggestedReps({ kind: 'strength', sets: 3, repsMin: 8, repsMax: 12, durationSec: null, restSec: null })).toBe(12);
  });
});

async function importFicha(): Promise<Workout[]> {
  const pid = await saveProgram(ficha(), 'replace', 'JSON: ficha-exemplo.json');
  return (await db.workouts.where('programId').equals(pid).toArray()).sort((a, b) => a.order - b.order);
}

describe('pré-preenchimento do campo REPS', () => {
  it('3 séries de 8–10 com sugestão 10 → três campos com 10, editáveis e não realizados', async () => {
    const [a] = await importFicha();
    const s = await createSession('2026-12-14', a);
    const supino = s.exercises[0];
    expect(supino.name).toBe('Supino reto com halteres');
    expect(supino.sets_log.map((x) => [x.reps, x.weight, x.done, x.prefilled])).toEqual([
      [10, null, false, true],
      [10, null, false, true],
      [10, null, false, true],
    ]);
    // sugestão não conta como desempenho realizado
    expect(doneSets(supino)).toHaveLength(0);
    expect(await exerciseHistory(supino.name)).toHaveLength(0);
  });
  it('exercício por tempo pré-preenche segundos, não repetições', async () => {
    const [a] = await importFicha();
    const s = await createSession('2026-12-14', a);
    const prancha = s.exercises.find((e) => e.name === 'Prancha frontal')!;
    expect(prancha.sets_log.every((x) => x.reps === null && x.durationSec === 30)).toBe(true);
  });
  it('edição manual persiste e prevalece; treino anterior tem prioridade sobre a sugestão', async () => {
    const [a] = await importFicha();
    const s = await createSession('2026-12-14', a);
    const sup = s.exercises[0];
    sup.sets_log = sup.sets_log.map((x, i) => (i < 2 ? { ...x, weight: 20, reps: i === 0 ? 9 : 8, done: true, prefilled: false } : x));
    s.exercises[0] = recomputeExercise(sup);
    await put('sessions', s);
    // "fechar e reabrir": relê do IndexedDB
    const reread = (await db.sessions.get(s.id))!;
    expect(reread.exercises[0].sets_log.map((x) => [x.reps, x.weight, x.done])).toEqual([[9, 20, true], [8, 20, true], [10, null, false]]);
    // só as 2 séries concluídas contam
    expect(doneSets(reread.exercises[0]).map((x) => x.reps)).toEqual([9, 8]);
    // próximo treino: últimas reps/cargas realizadas; prescrição original continua no exercício
    const next = await createSession('2026-12-21', a);
    expect(next.exercises[0].sets_log.map((x) => [x.weight, x.reps, x.done])).toEqual([[20, 9, false], [20, 8, false], [20, 8, false]]);
    expect(prescription(next.exercises[0])).toBe('3 séries × 8–10 repetições');
  });
});

describe('correção da ficha já cadastrada', () => {
  /** Simula a ficha gravada pela versão com o bug: séries ok, repetições/tempos/descanso nulos. */
  async function legacyProgram() {
    const v1 = parseJSON(legacyJSON());
    for (const w of v1.workouts)
      w.exercises = w.exercises.map((e) => {
        const { repsSuggested: _a, durationMaxSec: _b, sideUnit: _c, sourceId: _d, ...old } = e;
        void _a, void _b, void _c, void _d;
        return { ...old, repsMin: null, repsMax: null, durationSec: null, restSec: null } as ExerciseTemplate;
      });
    const pid = await saveProgram(v1, 'replace', 'JSON: ficha-antiga.json');
    const ws = (await db.workouts.where('programId').equals(pid).toArray()).sort((a, b) => a.order - b.order);
    return { pid, ws };
  }

  it('atualiza a ficha existente sem duplicar e sem apagar histórico', async () => {
    const { pid, ws } = await legacyProgram();
    const a = ws[0];
    expect(prescription(a.exercises[0])).toBe('3 séries'); // sintoma do bug

    // sessão concluída (histórico) e sessão em andamento
    const done = await createSession('2026-12-07', a);
    done.exercises[1].sets_log = done.exercises[1].sets_log.map((x) => ({ ...x, weight: 14, reps: 11, done: true }));
    done.exercises[1] = recomputeExercise(done.exercises[1]);
    await put('sessions', { ...done, status: 'completed' as const, finishedAt: 1 });
    const open = await createSession('2026-12-14', a);
    open.exercises[1].sets_log[0] = { ...open.exercises[1].sets_log[0], weight: 16, reps: 9, done: true, prefilled: false };
    await put('sessions', open);
    const before = JSON.stringify(await db.sessions.get(done.id));

    const target = await findProgramByName(ficha().name);
    expect(target?.id).toBe(pid);
    const r = await updateProgramFromParsed(pid, ficha(), 'JSON: ficha-exemplo.json');

    // sem fichas/treinos duplicados; IDs preservados
    expect((await db.programs.toArray()).filter((p) => !p.deleted)).toHaveLength(1);
    const after = (await db.workouts.where('programId').equals(pid).toArray()).filter((w) => !w.deleted).sort((x, y) => x.order - y.order);
    expect(after.map((w) => w.id)).toEqual(ws.map((w) => w.id));
    expect(after[0].exercises.map((e) => e.id)).toEqual(a.exercises.map((e) => e.id)); // troca barra→halteres reaproveita o id
    expect(r).toMatchObject({ workoutsAdded: 0, exercisesAdded: 0, exercisesRemoved: 0, exercisesUpdated: 14 });

    // prescrição corrigida
    expect(after[0].exercises[0]).toMatchObject({ name: 'Supino reto com halteres', repsMin: 8, repsMax: 10, repsSuggested: 10, restSec: 120 });
    expect(prescription(after[0].exercises[0])).toBe('3 séries × 8–10 repetições');

    // histórico intacto
    expect(JSON.stringify(await db.sessions.get(done.id))).toBe(before);
    // sessão em andamento: prescrição nova, série registrada preservada, vazias preenchidas com a sugestão
    const o = (await db.sessions.get(open.id))!;
    const inc = o.exercises[1];
    expect(prescription(inc)).toBe('3 séries × 8–12 repetições');
    expect(inc.sets_log.map((x) => [x.weight, x.reps, x.done])).toEqual([[16, 9, true], [14, 11, false], [14, 11, false]]);
    expect(o.exercises[0].sets_log.map((x) => [x.reps, x.done, x.prefilled])).toEqual([[10, false, true], [10, false, true], [10, false, true]]);
    expect(r.openSessionsRefreshed).toBe(1);

    // reaplicar é idempotente (não duplica nada)
    await updateProgramFromParsed(pid, ficha(), 'JSON');
    expect((await db.workouts.toArray()).filter((w) => !w.deleted)).toHaveLength(3);
  });

  it('migração v2 completa campos antigos e deduz "por lado" das observações', () => {
    const old = { id: 'x', name: 'Remada unilateral', kind: 'strength', equipment: 'dumbbell', unilateral: false, loadMode: 'per_side', muscleGroup: 'Costas', sets: 3, repsMin: 10, repsMax: 12, durationSec: null, restSec: 90, notes: 'Por lado; Carga por halter' } as ExerciseTemplate;
    expect(normalizeTemplate(old)).toMatchObject({ repsSuggested: null, durationMaxSec: null, sideUnit: 'lado', unilateral: true, repsMin: 10 });
  });
});
