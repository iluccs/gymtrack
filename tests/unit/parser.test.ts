import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCSV, parseExerciseLine, parseJSON, parseText } from '../../src/import/parser';

describe('parseExerciseLine', () => {
  it('3x8-10 com descanso', () => {
    const r = parseExerciseLine('Supino reto com barra - 3x8-10 - descanso 90s');
    expect(r).toMatchObject({ name: 'Supino reto com barra', sets: 3, repsMin: 8, repsMax: 10, restSec: 90 });
  });
  it('séries por extenso', () => {
    expect(parseExerciseLine('Crucifixo 3 séries de 8 a 10 repetições')).toMatchObject({ name: 'Crucifixo', sets: 3, repsMin: 8, repsMax: 10 });
  });
  it('tempo', () => {
    expect(parseExerciseLine('Prancha 3x30s')).toMatchObject({ name: 'Prancha', sets: 3, durationSec: 30, repsMin: null });
    expect(parseExerciseLine('Esteira 20 min')).toMatchObject({ name: 'Esteira', durationSec: 1200 });
  });
  it('tabular', () => {
    expect(parseExerciseLine('Leg press | 4 | 10-12 | 60')).toMatchObject({ name: 'Leg press', sets: 4, repsMin: 10, repsMax: 12, restSec: 60 });
  });
  it('até a falha', () => {
    expect(parseExerciseLine('Flexão 3x até a falha')).toMatchObject({ name: 'Flexão', sets: 3, notes: 'Até a falha' });
  });
  it('sem prescrição', () => {
    expect(parseExerciseLine('Crucifixo inclinado')).toMatchObject({ name: 'Crucifixo inclinado', matched: false, sets: null });
  });
});

describe('parseText (ficha completa)', () => {
  const prog = parseText(readFileSync(new URL('../fixtures/ficha-exemplo.txt', import.meta.url), 'utf8'), 'ficha');
  it('identifica 5 treinos com dias', () => {
    expect(prog.workouts.map((w) => w.weekdays)).toEqual([[0], [1], [2], [3], [4]]);
    expect(prog.name).toBe('Ficha De Treino — Hipertrofia');
  });
  it('grupos musculares', () => {
    expect(prog.workouts[0].muscleGroups).toEqual(['Peito', 'Tríceps', 'Abdômen']);
    expect(prog.workouts[2].muscleGroups).toEqual(['Posterior', 'Glúteos']);
  });
  it('exercícios e tipos', () => {
    const a = prog.workouts[0];
    expect(a.exercises.map((e) => e.name)).toEqual([
      'Supino reto com barra', 'Supino inclinado com halteres', 'Crucifixo na máquina', 'Tríceps pulley com corda', 'Tríceps francês unilateral', 'Abdominal supra', 'Prancha',
    ]);
    expect(a.exercises[1]).toMatchObject({ equipment: 'dumbbell', loadMode: 'per_side', notes: 'pegada neutra' });
    expect(a.exercises[4].unilateral).toBe(true);
    expect(a.exercises[5].kind).toBe('abs');
    expect(a.exercises[6]).toMatchObject({ kind: 'core', durationSec: 30 });
    expect(prog.workouts[1].exercises[4]).toMatchObject({ kind: 'cardio', durationSec: 1200 });
  });
  it('observações e descanso em minutos', () => {
    expect(prog.workouts[2].notes).toContain('amplitude');
    expect(prog.workouts[2].exercises[0].restSec).toBe(120);
  });
  it('não inventa dados ausentes', () => {
    const cruc = prog.workouts[4].exercises.find((e) => e.name === 'Crucifixo inclinado')!;
    expect(cruc.sets).toBeNull();
    expect(cruc.repsMin).toBeNull();
    expect(prog.warnings.some((w) => w.includes('completar'))).toBe(true);
  });
});

describe('CSV e JSON', () => {
  it('CSV com cabeçalho', () => {
    const csv = 'dia;treino;exercício;séries;repetições;descanso\nsegunda;A;Supino reto;3;8-10;90\nsegunda;A;Prancha;3;30s;\nterça;B;Remada;4;10;60';
    const p = parseCSV(csv);
    expect(p.workouts).toHaveLength(2);
    expect(p.workouts[0]).toMatchObject({ name: 'A', weekdays: [0] });
    expect(p.workouts[0].exercises[0]).toMatchObject({ sets: 3, repsMin: 8, repsMax: 10, restSec: 90 });
    expect(p.workouts[0].exercises[1]).toMatchObject({ kind: 'core', durationSec: 30 });
  });
  it('JSON flexível', () => {
    const p = parseJSON(JSON.stringify({ nome: 'Minha ficha', treinos: [{ nome: 'A', dias: ['seg', 'qui'], exercicios: [{ nome: 'Agachamento', series: 4, reps: '8-12', descanso: '2min' }] }] }));
    expect(p.name).toBe('Minha ficha');
    expect(p.workouts[0].weekdays).toEqual([0, 3]);
    expect(p.workouts[0].exercises[0]).toMatchObject({ sets: 4, repsMin: 8, repsMax: 12, restSec: 120 });
  });
});
