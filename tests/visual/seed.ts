import { expect, type Page } from '@playwright/test';

// Dados de demonstração SOMENTE para os testes visuais (navegador de teste isolado).
// Nada disso é incluído no app: a ficha vem do fixture de exemplo e as sessões são
// geradas aqui, direto no IndexedDB do navegador de teste.

export const FIXTURE = new URL('../fixtures/ficha-exemplo.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
/** Quarta-feira, 16/12/2026, 12h em São Paulo: semana com seg/ter concluídos e quarta em andamento. */
export const NOW = new Date('2026-12-16T12:00:00-03:00');

export async function importFicha(page: Page) {
  await page.goto('/#treinos');
  await page.getByTestId('open-import').click();
  await page.getByTestId('import-file').setInputFiles(FIXTURE);
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await page.getByTestId('confirm-import').click();
  await expect(page.getByText('Ficha atual', { exact: true }).first()).toBeVisible();
}

/** Perfil, sessões das últimas semanas e medidas, gravados direto no IndexedDB "gymtrack". */
export async function seedHistory(page: Page) {
  await page.evaluate(async () => {
    const open = () =>
      new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open('gymtrack');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    const db = await open();
    const all = <T,>(store: string) =>
      new Promise<T[]>((res) => {
        const r = db.transaction(store).objectStore(store).getAll();
        r.onsuccess = () => res(r.result as T[]);
      });
    const putAll = (store: string, rows: unknown[]) =>
      new Promise<void>((res, rej) => {
        const tx = db.transaction(store, 'readwrite');
        rows.forEach((r) => tx.objectStore(store).put(r));
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      });
    type T = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const [profile] = await all<T>('profile');
    await putAll('profile', [{ ...profile, name: 'Lucas', heightCm: 176, startWeightKg: 70, weeklyGoal: 4, priorityGroups: ['Peito', 'Glúteos'], goal: 'Hipertrofia', updatedAt: Date.now(), dirty: 1 }]);
    const workouts = (await all<T>('workouts')).filter((w) => !w.deleted).sort((a, b) => a.order - b.order);
    const base: Record<string, number> = {};
    const weightFor = (name: string, week: number) => {
      base[name] ??= 8 + ((name.length * 7) % 30);
      return Math.round((base[name] + week * 1) * 2) / 2;
    };
    const day = (iso: string, h: number) => new Date(`${iso}T${String(h).padStart(2, '0')}:00:00-03:00`).getTime();
    const addDays = (iso: string, n: number) => {
      const d = new Date(`${iso}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    };
    const mkSession = (w: T, date: string, week: number, mode: 'done' | 'partial') => {
      let doneEx = 0;
      const exercises = w.exercises.map((t: T, i: number) => {
        const cardio = t.kind === 'cardio';
        const partial = mode === 'partial';
        const exDone = !partial || i === 0;
        const n = t.sets ?? 1;
        const reps = t.repsSuggested ?? t.repsMax ?? 10;
        const sets_log = cardio
          ? []
          : Array.from({ length: n }, (_, k) => {
              const doneSet = !partial ? true : i === 0 || (i === 1 && k === 0);
              const timed = !!t.durationSec && !t.repsMin;
              return {
                id: crypto.randomUUID(),
                weight: t.kind === 'strength' ? weightFor(t.name, week) : null,
                reps: timed ? null : Math.max(1, reps - (k === n - 1 ? 1 : 0)),
                durationSec: timed ? t.durationSec : null,
                rir: k === n - 1 ? 1 : 2,
                done: doneSet,
                doneAt: doneSet ? day(date, 18) + k * 120000 : undefined,
              };
            });
        if (exDone) doneEx++;
        return {
          ...t,
          id: crypto.randomUUID(),
          templateId: t.id,
          done: exDone,
          manualDone: false,
          sets_log,
          cardio: cardio ? { modality: t.name, durationMin: exDone ? Math.round((t.durationSec ?? 600) / 60) : null, speed: 5.5, incline: 8, distanceKm: null, rpe: 6 } : null,
          difficulty: exDone && !cardio ? 'moderado' : null,
          logNotes: '',
        };
      });
      void doneEx;
      return {
        id: crypto.randomUUID(),
        updatedAt: Date.now(),
        deleted: 0,
        dirty: 1,
        date,
        workoutId: w.id,
        programId: w.programId,
        workoutName: w.name,
        muscleGroups: w.muscleGroups,
        status: mode === 'done' ? 'completed' : 'in_progress',
        startedAt: day(date, 18),
        finishedAt: mode === 'done' ? day(date, 19) + 12 * 60000 : null,
        manual: false,
        notes: '',
        exercises,
      };
    };
    const sessions: unknown[] = [];
    const monday = '2026-12-14';
    for (let wk = 5; wk >= 1; wk--) {
      const m = addDays(monday, -7 * wk);
      workouts.forEach((w, i) => {
        if (wk === 3 && i === 2) return; // uma semana incompleta, para o calendário
        sessions.push(mkSession(w, addDays(m, i), 5 - wk, 'done'));
      });
    }
    sessions.push(mkSession(workouts[0], monday, 5, 'done'));
    sessions.push(mkSession(workouts[1], addDays(monday, 1), 5, 'done'));
    sessions.push(mkSession(workouts[2], addDays(monday, 2), 5, 'partial'));
    await putAll('sessions', sessions);
    await putAll('measurements', [
      { id: crypto.randomUUID(), updatedAt: Date.now(), deleted: 0, dirty: 1, date: '2026-11-02', weightKg: 70.4, chest: null, waist: 74, hips: null, glutes: 96, arms: null, thighs: null },
      { id: crypto.randomUUID(), updatedAt: Date.now(), deleted: 0, dirty: 1, date: '2026-11-23', weightKg: 70.9, chest: null, waist: 73.5, hips: null, glutes: 97, arms: null, thighs: null },
      { id: crypto.randomUUID(), updatedAt: Date.now(), deleted: 0, dirty: 1, date: '2026-12-14', weightKg: 71.3, chest: null, waist: 73.5, hips: null, glutes: 98, arms: null, thighs: null },
    ]);
    db.close();
  });
  await page.reload();
}
