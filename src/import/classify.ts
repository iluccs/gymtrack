import type { Equipment, ExerciseKind } from '../lib/types';
import { normalizeName } from '../lib/util';

const has = (s: string, re: RegExp) => re.test(normalizeName(s));

export function guessKind(name: string, section: ExerciseKind | null = null): ExerciseKind {
  if (has(name, /\b(prancha|plank|dead ?bug|bird ?dog|perdigueiro|pallof|hollow|roda abdominal|ab wheel|superman|core|farmer s walk|farmers walk|farmer walk|carregamento|suitcase carry)\b/)) return 'core';
  if (has(name, /\b(abdominal|abdomen|abdominais|crunch|infra|supra|obliquo|obliquos|canivete|elevacao de pernas|abs)\b/)) return 'abs';
  if (has(name, /\b(esteira|bike|bicicleta|eliptico|caminhada|corrida|escada|transport|aerobico|cardio|spinning|hiit|pular corda|remo ergometro|ergometrica)\b/)) return 'cardio';
  return section ?? 'strength';
}

export function guessEquipment(name: string): Equipment {
  const n = normalizeName(name);
  if (/\b(barra fixa|flexao|flexoes|paralela|paralelas|mergulho|peso corporal|prancha|abdominal|polichinelo|burpee)\b/.test(n)) return 'bodyweight';
  if (/\b(polia|cabo|cross|crossover|pulley|puxador|puxada|corda|face pull)\b/.test(n)) return 'cable';
  if (/\b(maquina|leg press|hack|smith|cadeira|mesa|extensora|flexora|peck|pec deck|voador|graviton|aparelho|articulad[oa]|abdutora|adutora)\b/.test(n)) return 'machine';
  if (/\b(halter|halteres|dumbbell|dumbell|hbl|kettlebell)\b/.test(n)) return 'dumbbell';
  if (/\b(barra|barbell|terra|stiff|supino reto|agachamento livre|remada curvada)\b/.test(n)) return 'barbell';
  return 'other';
}

export function guessUnilateral(name: string): boolean {
  return has(name, /\b(unilateral|alternad[oa]|bulgaro|um braco|uma perna|single|serrote|cada lado|por lado)\b/);
}

const GROUP_RULES: [RegExp, string][] = [
  [/\b(crucifixo inverso|voador inverso|face pull|elevacao lateral|elevacao frontal|desenvolvimento|deltoide|ombro|ombros)\b/, 'Ombros'],
  [/\b(gluteo|gluteos|elevacao pelvica|hip thrust|abducao|abdutora|coice|kickback|bulgaro|ponte)\b/, 'Glúteos'],
  [/\b(supino|crucifixo|peck|pec deck|voador|crossover|cross over|flexao|flexoes|peito|peitoral)\b/, 'Peito'],
  [/\b(stiff|flexora|terra romeno|mesa flexora|posterior|cadeira flexora)\b/, 'Posterior'],
  [/\b(agachamento|leg press|extensora|hack|afundo|passada|avanco|quadriceps|sissy)\b/, 'Quadríceps'],
  [/\b(remada|puxada|pulldown|barra fixa|pullover|serrote|costas|dorsal|levantamento terra|terra)\b/, 'Costas'],
  [/\b(triceps|testa|frances|mergulho|paralela|coice com halter)\b/, 'Tríceps'],
  [/\b(rosca|biceps|martelo)\b/, 'Bíceps'],
  [/\b(panturrilha|gemeos|soleo)\b/, 'Panturrilha'],
  [/\b(encolhimento|trapezio)\b/, 'Trapézio'],
  [/\b(antebraco|punho)\b/, 'Antebraço'],
];

export function guessMuscle(name: string, kind: ExerciseKind, fallback = ''): string {
  if (kind === 'cardio') return 'Aeróbico';
  if (kind === 'core') return 'Core';
  if (kind === 'abs') return 'Abdômen';
  const n = normalizeName(name);
  for (const [re, g] of GROUP_RULES) if (re.test(n)) return g;
  return fallback;
}

const HEADER_GROUPS: [RegExp, string][] = [
  [/\b(peito|peitoral)\b/, 'Peito'],
  [/\b(costas|dorsal|dorsais)\b/, 'Costas'],
  [/\b(ombro|ombros|deltoides?)\b/, 'Ombros'],
  [/\bbiceps\b/, 'Bíceps'],
  [/\btriceps\b/, 'Tríceps'],
  [/\b(quadriceps)\b/, 'Quadríceps'],
  [/\b(posterior|posteriores|isquiotibiais)\b/, 'Posterior'],
  [/\b(gluteo|gluteos)\b/, 'Glúteos'],
  [/\b(perna|pernas|membros inferiores|inferiores)\b/, 'Pernas'],
  [/\b(superiores|membros superiores)\b/, 'Superiores'],
  [/\b(panturrilha|panturrilhas)\b/, 'Panturrilha'],
  [/\b(trapezio)\b/, 'Trapézio'],
  [/\b(abdomen|abdominal|abdominais|abs)\b/, 'Abdômen'],
  [/\bcore\b/, 'Core'],
  [/\b(aerobico|aerobicos|cardio)\b/, 'Aeróbico'],
  [/\b(full ?body|corpo inteiro)\b/, 'Corpo inteiro'],
];

export function groupsInText(text: string): string[] {
  const n = normalizeName(text);
  const out: string[] = [];
  for (const [re, g] of HEADER_GROUPS) if (re.test(n) && !out.includes(g)) out.push(g);
  return out;
}

const WEEKDAY_RES: [RegExp, number][] = [
  [/\b(segunda|seg)\b/, 0],
  [/\b(terca|ter)\b/, 1],
  [/\b(quarta|qua)\b/, 2],
  [/\b(quinta|qui)\b/, 3],
  [/\b(sexta|sex)\b/, 4],
  [/\b(sabado|sab)\b/, 5],
  [/\b(domingo|dom)\b/, 6],
];

/** Dias da semana citados no texto (suporta "segunda a sexta"). */
export function weekdaysInText(text: string): number[] {
  const n = normalizeName(text).replace(/-feira/g, ' feira');
  const found: number[] = [];
  for (const [re, i] of WEEKDAY_RES) if (re.test(n)) found.push(i);
  if (found.length === 2 && /\b(a|ate)\b/.test(n)) {
    const [a, b] = found;
    const range: number[] = [];
    for (let i = a; i <= b; i++) range.push(i);
    return range;
  }
  return found;
}

export function parseWeekdayToken(t: string | number): number | null {
  if (typeof t === 'number') return t >= 0 && t <= 6 ? t : null;
  const w = weekdaysInText(t);
  return w.length === 1 ? w[0] : null;
}
