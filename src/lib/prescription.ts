// Prescrição de um exercício: texto exibido abaixo do nome e valor sugerido para o campo REPS.
import type { ExerciseKind, ExerciseTemplate, SideUnit } from './types';
import { normalizeName } from './util';

type Rx = Pick<ExerciseTemplate, 'kind' | 'sets' | 'repsMin' | 'repsMax' | 'durationSec' | 'restSec'> &
  Partial<Pick<ExerciseTemplate, 'repsSuggested' | 'durationMaxSec' | 'sideUnit' | 'unilateral'>>;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "45 segundos", "10 minutos", "1 min 30 s". */
export function formatSeconds(sec: number): string {
  if (sec < 60) return plural(sec, 'segundo', 'segundos');
  if (sec % 60 === 0) return plural(sec / 60, 'minuto', 'minutos');
  return `${Math.floor(sec / 60)} min ${sec % 60} s`;
}

function range(a: number, b: number | null | undefined): string {
  return b && b !== a ? `${a}–${b}` : `${a}`;
}

/** Faixa de duração: "30–45 segundos", "10 minutos". */
export function formatDurationRange(min: number, max: number | null | undefined): string {
  if (!max || max === min) return formatSeconds(min);
  if (min % 60 === 0 && max % 60 === 0 && min >= 60) return `${min / 60}–${max / 60} minutos`;
  if (max < 60) return `${min}–${max} segundos`;
  return `${formatSeconds(min)} a ${formatSeconds(max)}`;
}

/** É exercício por tempo (prancha, farmer's walk, aeróbico) em vez de repetições? */
export function isTimeBased(ex: Pick<Rx, 'kind' | 'durationSec' | 'repsMin'>): boolean {
  return ex.kind === 'cardio' || (!!ex.durationSec && !ex.repsMin);
}

function sideSuffix(ex: Rx): string {
  return ex.sideUnit ? ` por ${ex.sideUnit}` : '';
}

/**
 * Linha principal da prescrição. Exemplos:
 *   "3 séries × 8–10 repetições"  ·  "3 séries × 10 repetições por perna"
 *   "3 séries × 30–45 segundos"    ·  "10 minutos"
 */
export function prescription(ex: Rx): string {
  if (ex.kind === 'cardio') {
    const d = ex.durationSec ? formatDurationRange(ex.durationSec, ex.durationMaxSec) : 'Duração livre';
    return ex.sets && ex.sets > 1 ? `${plural(ex.sets, 'série', 'séries')} × ${d}` : d;
  }
  const sets = ex.sets ? plural(ex.sets, 'série', 'séries') : '? séries';
  if (ex.durationSec && !ex.repsMin) return `${sets} × ${formatDurationRange(ex.durationSec, ex.durationMaxSec)}${sideSuffix(ex)}`;
  if (!ex.repsMin) return sets;
  const unit = ex.repsMin === 1 && (!ex.repsMax || ex.repsMax === 1) ? 'repetição' : 'repetições';
  return `${sets} × ${range(ex.repsMin, ex.repsMax)} ${unit}${sideSuffix(ex)}`;
}

/** "Sugestão: 10 repetições" — só quando a sugestão acrescenta informação à faixa. */
export function suggestionText(ex: Rx): string | null {
  if (isTimeBased(ex) || !ex.repsSuggested) return null;
  if (ex.repsMin === ex.repsSuggested && (ex.repsMax ?? ex.repsMin) === ex.repsSuggested) return null;
  return `Sugestão: ${plural(ex.repsSuggested, 'repetição', 'repetições')}`;
}

/** "Descanso: 120 segundos" */
export function restText(ex: Pick<Rx, 'restSec'>): string | null {
  return ex.restSec ? `Descanso: ${plural(ex.restSec, 'segundo', 'segundos')}` : null;
}

/** Repetições usadas para pré-preencher o campo REPS: sugeridas > topo da faixa > mínimo. */
export function suggestedReps(ex: Rx): number | null {
  if (isTimeBased(ex)) return null;
  return ex.repsSuggested ?? ex.repsMax ?? ex.repsMin ?? null;
}

/** Detecta "por lado", "por perna", "cada braço" etc. em observações ou na linha da ficha. */
export function sideUnitInText(text: string): SideUnit | null {
  const m = /\b(?:por|cada)\s+(lado|perna|braco)\b/.exec(normalizeName(text));
  if (!m) return null;
  return m[1] === 'braco' ? 'braço' : (m[1] as SideUnit);
}

/** Converte a categoria declarada no arquivo ("musculação", "aeróbico"…) no tipo interno. */
export function kindFromCategory(raw: string): ExerciseKind | null {
  const n = normalizeName(raw);
  if (!n) return null;
  if (['strength', 'abs', 'core', 'cardio'].includes(n)) return n as ExerciseKind;
  if (/aerob|cardio/.test(n)) return 'cardio';
  if (/core/.test(n)) return 'core';
  if (/abd/.test(n)) return 'abs';
  if (/muscula|forca|hipertrof/.test(n)) return 'strength';
  return null;
}
