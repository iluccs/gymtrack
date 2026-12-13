import { beforeEach, describe, expect, it } from 'vitest';
import { db, put } from '../../src/lib/db';
import { addDays, todayISO, weekStart, weekdayIndex } from '../../src/lib/dates';
import { blankTemplate, createSession, detectPRs, finishSession, progressionHint, weekStreak, recomputeExercise } from '../../src/lib/repo';
import { applyRemote } from '../../src/lib/sync';
import type { Session, Workout } from '../../src/lib/types';

const workout: Workout = {
  id: 'w1', updatedAt: 1, programId: 'p1', name: 'A', weekdays: [0], muscleGroups: ['Peito'], order: 0, estimatedMin: null, notes: '',
  exercises: [blankTemplate({ id: 't1', name: 'Supino reto', equipment: 'barbell', sets: 3, repsMin: 8, repsMax: 10 })],
};

async function logSession(date: string, sets: [number, number][]): Promise<Session> {
  const s = await createSession(date, workout);
  const ex = s.exercises[0];
  ex.sets_log = sets.map(([w, r], i) => ({ ...(ex.sets_log[i] ?? ex.sets_log[0]), id: `${date}-${i}`, weight: w, reps: r, done: true }));
  s.exercises[0] = recomputeExercise(ex);
  return put('sessions', s);
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('datas', () => {
  it('semana começa na segunda em São Paulo', () => {
    expect(weekdayIndex('2026-12-14')).toBe(0);
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    // 02:30 UTC de terça = 23:30 de segunda em São Paulo
    expect(todayISO(new Date('2026-12-15T02:30:00Z'))).toBe('2026-12-14');
  });
  it('sequência de semanas', () => {
    const base = '2026-12-14';
    const done = new Set<string>();
    for (const w of [-14, -7]) for (let d = 0; d < 5; d++) done.add(addDays(base, w + d));
    expect(weekStreak(done, 5, base)).toBe(2); // semana atual ainda não atingiu, não quebra a sequência
    for (let d = 0; d < 5; d++) done.add(addDays(base, d));
    expect(weekStreak(done, 5, base)).toBe(3);
  });
});

describe('sessões', () => {
  it('pré-preenche com a sessão anterior e não marca nada como feito', async () => {
    await logSession('2026-12-07', [[40, 10], [45, 8], [45, 8]]);
    const s = await createSession('2026-12-14', workout);
    expect(s.exercises[0].sets_log.map((x) => [x.weight, x.reps, x.done])).toEqual([[40, 10, false], [45, 8, false], [45, 8, false]]);
  });
  it('detecta recorde de carga e ignora primeira execução', async () => {
    const first = await logSession('2026-12-07', [[40, 10]]);
    expect(await detectPRs(first)).toEqual([]);
    const second = await logSession('2026-12-14', [[47.5, 6]]);
    const { prs, session } = await finishSession(second);
    expect(prs[0]).toMatchObject({ type: 'carga', value: 47.5, previous: 40 });
    expect(session.status).toBe('completed');
    expect(session.exercises[0].sets_log[0].isPR).toBe(true);
  });
  it('sugestão de progressão só quando todas as séries chegam ao topo', async () => {
    const s = await logSession('2026-12-07', [[40, 10], [40, 10], [40, 10]]);
    expect(progressionHint(workout.exercises[0], s.exercises[0])).toContain('42,5 kg');
    const s2 = await logSession('2026-12-08', [[40, 10], [40, 9], [40, 10]]);
    expect(progressionHint(workout.exercises[0], s2.exercises[0])).toBeNull();
  });
  it('conclusão manual não inventa cargas', async () => {
    const s = await createSession('2026-12-14', { ...workout, exercises: [blankTemplate({ name: 'Novo', sets: 3 })] });
    const ex = recomputeExercise({ ...s.exercises[0], manualDone: true });
    expect(ex.done).toBe(true);
    expect(ex.sets_log.every((x) => x.weight === null && !x.done)).toBe(true);
  });
});

describe('sincronização (mesclagem)', () => {
  it('last-write-wins e preserva alteração local mais nova', async () => {
    await put('measurements', { id: 'm1', updatedAt: 0, date: '2026-12-01', weightKg: 70, chest: null, waist: null, hips: null, glutes: null, arms: null, thighs: null });
    const local = await db.measurements.get('m1');
    // remoto mais antigo não sobrescreve alteração local pendente
    expect(await applyRemote({ id: 'm1', collection: 'measurements', data: { date: '2026-12-01', weightKg: 60 }, updated_at: local!.updatedAt - 1000, deleted: false })).toBe(false);
    expect((await db.measurements.get('m1'))!.weightKg).toBe(70);
    // remoto mais novo vence e fica limpo (não reenviado)
    expect(await applyRemote({ id: 'm1', collection: 'measurements', data: { date: '2026-12-01', weightKg: 71 }, updated_at: local!.updatedAt + 1000, deleted: false })).toBe(true);
    const after = await db.measurements.get('m1');
    expect(after).toMatchObject({ weightKg: 71, dirty: 0 });
    // reaplicar a mesma linha é idempotente
    expect(await applyRemote({ id: 'm1', collection: 'measurements', data: { date: '2026-12-01', weightKg: 71 }, updated_at: local!.updatedAt + 1000, deleted: false })).toBe(false);
    // exclusão remota propaga
    await applyRemote({ id: 'm1', collection: 'measurements', data: {}, updated_at: local!.updatedAt + 2000, deleted: true });
    expect((await db.measurements.get('m1'))!.deleted).toBe(1);
  });
});

describe('troca de usuário no aparelho', () => {
  it('mantém dados no primeiro login, apaga ao entrar outro usuário', async () => {
    const { ensureOwner, wipeLocalData } = await import('../../src/lib/sync');
    await wipeLocalData();
    await put('measurements', { id: 'x', updatedAt: 0, date: '2026-12-01', weightKg: 70, chest: null, waist: null, hips: null, glutes: null, arms: null, thighs: null });
    expect(await ensureOwner('user-a')).toBe('kept'); // dados do modo local vão para a conta
    expect(await db.measurements.count()).toBe(1);
    expect(await ensureOwner('user-a')).toBe('same');
    expect(await ensureOwner('user-b')).toBe('wiped');
    expect(await db.measurements.count()).toBe(0);
    expect((await db.profile.get('me'))?.name).toBe(''); // perfil em branco recriado
    expect(await ensureOwner('user-b')).toBe('same');
  });
});
