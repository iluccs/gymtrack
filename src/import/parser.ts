// Interpretação local (sem IA) de fichas de treino em texto, CSV e JSON.
// Regra principal: nunca inventar dados. O que não for identificado fica `null`
// e é sinalizado na prévia para preenchimento manual.

import { blankTemplate } from '../lib/repo';
import { kindFromCategory, sideUnitInText } from '../lib/prescription';
import type { ExerciseKind, ExerciseTemplate, SideUnit } from '../lib/types';
import { normalizeName, uid } from '../lib/util';
import { groupsInText, guessEquipment, guessKind, guessMuscle, guessUnilateral, parseWeekdayToken, weekdaysInText } from './classify';

export interface ParsedWorkout {
  key: string;
  name: string;
  weekdays: number[];
  muscleGroups: string[];
  notes: string;
  exercises: ExerciseTemplate[];
}

export interface ParsedProgram {
  name: string;
  notes: string;
  workouts: ParsedWorkout[];
  warnings: string[];
}

const NUM = '(\\d{1,3})';
const RANGE_SEP = '\\s*(?:a|-|–|—|/|~|ou|à)\\s*';

function toSec(value: number, unit: string | undefined): number {
  const u = (unit ?? '').toLowerCase();
  if (u.startsWith('min') || u === "'" || u === 'm') return Math.round(value * 60);
  return Math.round(value);
}

export interface LineInfo {
  name: string;
  sets: number | null;
  repsMin: number | null;
  repsMax: number | null;
  repsSuggested?: number | null;
  durationSec: number | null;
  durationMaxSec?: number | null;
  sideUnit?: SideUnit | null;
  restSec: number | null;
  notes: string;
  matched: boolean; // encontrou algum padrão numérico de prescrição
  sourceId?: string | null;
}

/** Extrai prescrição de uma linha de exercício. Exportada para testes. */
export function parseExerciseLine(raw: string): LineInfo {
  let line = raw.replace(/\s+/g, ' ').trim();
  let m: RegExpExecArray | null;
  const info: LineInfo = { name: '', sets: null, repsMin: null, repsMax: null, repsSuggested: null, durationSec: null, durationMaxSec: null, sideUnit: null, restSec: null, notes: '', matched: false };
  const cut: [number, number][] = [];
  const mark = (m: RegExpExecArray | null) => {
    if (m) cut.push([m.index, m.index + m[0].length]);
  };

  // Repetições sugeridas: "sugestão: 10", "reps sugeridas 10", "10 repetições sugeridas", "(sugerido 12)"
  // Extraídas antes da faixa para não serem confundidas com ela.
  m = null;
  for (const re of [
    /\(?\s*(?:repeti[çc][õo]es|reps?)\s+sugerid[ao]s?\s*[:=]?\s*(\d{1,3})\s*\)?/i,
    /\(?\s*(\d{1,3})\s*(?:repeti[çc][õo]es|reps?)\s+sugerid[ao]s?\s*\)?/i,
    /\(?\s*(?:sugest[ãa]o|sugerid[ao]s?|alvo)\s*(?:de\s*)?[:=]?\s*(\d{1,3})\s*(?:repeti[çc][õo]es|reps?)?\s*\)?/i,
  ]) {
    m = re.exec(line);
    if (m) break;
  }
  if (m) {
    info.repsSuggested = Number(m[1]);
    mark(m);
  }

  // Lado: "por perna", "cada lado" (mantido no nome só se fizer parte dele, ex.: "Remada unilateral")
  m = /\b(?:por|cada)\s+(lado|perna|bra[çc]o)\b/i.exec(line);
  if (m) {
    info.sideUnit = sideUnitInText(m[0]);
    mark(m);
  }

  // Descanso: "descanso 60s", "intervalo: 1min", "desc. 90", "60s de descanso", "1'30 de intervalo"
  m = new RegExp(`(?:descanso|desc\\.?|intervalo|pausa|rest)\\s*[:=]?\\s*(\\d{1,3})(?:'(\\d{2}))?\\s*(s|seg|segundos|"|min|minutos|')?`, 'i').exec(line);
  if (m) {
    info.restSec = m[2] ? Number(m[1]) * 60 + Number(m[2]) : toSec(Number(m[1]), m[3] ?? 's');
    mark(m);
  } else {
    m = /(\d{1,3})(?:'(\d{2}))?\s*(s|seg|segundos|"|min|minutos|')\s*(?:de\s*)?(?:descanso|intervalo|pausa)/i.exec(line);
    if (m) {
      info.restSec = m[2] ? Number(m[1]) * 60 + Number(m[2]) : toSec(Number(m[1]), m[3]);
      mark(m);
    }
  }
  const strip = () => {
    cut.sort((a, b) => b[0] - a[0]);
    let s = line;
    for (const [a, b] of cut) s = s.slice(0, a) + ' ' + s.slice(b);
    cut.length = 0;
    line = s.replace(/\s+/g, ' ').trim();
  };
  strip();

  // "3 séries de 8 a 10 repetições" / "3 séries de 10" / "4 séries x 12"
  m = new RegExp(`(\\d{1,2})\\s*s[ée]ries?\\s*(?:de|x|×|com)?\\s*${NUM}(?:${RANGE_SEP}${NUM})?\\s*(repeti[çc][õo]es|reps?|rep\\.?|segundos|seg|s|minutos|min)?`, 'i').exec(line);
  if (m) {
    info.sets = Number(m[1]);
    const unit = (m[4] ?? '').toLowerCase();
    if (/^(s|seg|segundos|min|minutos)$/.test(unit)) {
      info.durationSec = toSec(Number(m[2]), unit);
      if (m[3]) info.durationMaxSec = toSec(Number(m[3]), unit);
    }
    else {
      info.repsMin = Number(m[2]);
      info.repsMax = m[3] ? Number(m[3]) : Number(m[2]);
    }
    info.matched = true;
    mark(m);
  }
  // "3x10", "4 x 8-12", "3x30s", "3X até a falha", "3x8/10"
  if (!info.matched) {
    m = new RegExp(`(\\d{1,2})\\s*[xX×*]\\s*(?:${NUM}(?:${RANGE_SEP}${NUM})?\\s*(segundos|seg\\b|s\\b|"|minutos|min\\b|repeti[çc][õo]es|reps?)?|(at[ée] a falha|falha|m[áa]x(?:imo)?))`, 'i').exec(line);
    if (m) {
      info.sets = Number(m[1]);
      const unit = (m[4] ?? '').toLowerCase();
      if (m[5]) info.notes = 'Até a falha';
      else if (/^(s|seg|segundos|"|min|minutos)$/.test(unit)) {
        info.durationSec = toSec(Number(m[2]), unit === '"' ? 's' : unit);
        if (m[3]) info.durationMaxSec = toSec(Number(m[3]), unit === '"' ? 's' : unit);
      }
      else {
        info.repsMin = Number(m[2]);
        info.repsMax = m[3] ? Number(m[3]) : Number(m[2]);
      }
      info.matched = true;
      mark(m);
    }
  }
  // Séries e repetições em trechos separados: "3 séries ... 10 repetições"
  if (!info.matched) {
    const ms = /(\d{1,2})\s*s[ée]ries?/i.exec(line);
    const mr = new RegExp(`${NUM}(?:${RANGE_SEP}${NUM})?\\s*(?:repeti[çc][õo]es|reps?)`, 'i').exec(line);
    if (ms) {
      info.sets = Number(ms[1]);
      info.matched = true;
      mark(ms);
    }
    if (mr) {
      info.repsMin = Number(mr[1]);
      info.repsMax = mr[2] ? Number(mr[2]) : Number(mr[1]);
      info.matched = true;
      mark(mr);
    }
  }
  strip();

  // Duração isolada (aeróbico, prancha): "20 min", "30 minutos", "45s", "1h"
  if (info.durationSec === null) {
    m = /(\d{1,3}(?:[.,]\d)?)\s*(min|minutos|'|seg|segundos|s\b|h\b|hora|horas)/i.exec(line);
    if (m && !(info.matched && /^(s|seg|segundos)$/i.test(m[2]))) {
      const v = Number(m[1].replace(',', '.'));
      const u = m[2].toLowerCase();
      info.durationSec = u.startsWith('h') ? Math.round(v * 3600) : toSec(v, u.startsWith('s') ? 's' : 'min');
      info.matched = true;
      mark(m);
      strip();
    }
  }

  // Formato tabular (PDF/planilha): "Supino reto 3 8-10 60" ou "Supino reto | 3 | 10"
  if (!info.matched) {
    m = new RegExp(`(?:^|[\\s|;\\t])(\\d{1,2})\\s*[|;\\t]?\\s+${NUM}(?:${RANGE_SEP}${NUM})?(?:\\s*[|;\\t]?\\s*(\\d{2,3})\\s*(s|seg|")?)?\\s*$`).exec(line);
    if (m && Number(m[1]) <= 10) {
      info.sets = Number(m[1]);
      info.repsMin = Number(m[2]);
      info.repsMax = m[3] ? Number(m[3]) : Number(m[2]);
      if (m[4] && info.restSec === null) info.restSec = Number(m[4]);
      info.matched = true;
      mark(m);
      strip();
    }
  }

  // Observações entre parênteses ou após " - obs"
  const paren = line.match(/\(([^)]*)\)/g);
  if (paren) {
    const txt = paren.map((p) => p.slice(1, -1).trim()).filter(Boolean).join('; ');
    if (txt) info.notes = [info.notes, txt].filter(Boolean).join('; ');
    line = line.replace(/\([^)]*\)/g, ' ');
  }
  const obs = /\b(?:obs\.?|observa[çc][ãa]o)\s*:?\s*(.+)$/i.exec(line);
  if (obs) {
    info.notes = [info.notes, obs[1].trim()].filter(Boolean).join('; ');
    line = line.slice(0, obs.index);
  }

  info.name = cleanName(line);
  return info;
}

function cleanName(s: string): string {
  return s
    .replace(/^(?:[-*•·▪●◦–—>]+|\d{1,2}\s*[.)º°-]|\d{1,2}\s+(?=[A-Za-zÀ-ú]))\s*/, '')
    .replace(/[|;:\-–—,.\s]+$/g, '')
    .replace(/^[|;:\-–—,.\s]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCase(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

const HEADER_RE = /^treino\b|^(?:ficha|dia|rotina|divis[ãa]o)\s*[:\-–]?\s*([a-f]|\d{1,2})\b|^([A-F])\s*[-:–—)]\s+\S|^([A-F])$/i;
const NOTES_RE = /^(?:obs\.?|observa[çc][õo]es?|nota|notas|aten[çc][ãa]o|importante)\b\s*:?\s*/i;
const GLOBAL_REST_RE = /^(?:descanso|intervalo)\s*(?:entre\s*s[ée]ries)?\s*[:=-]?\s*(\d{1,3})\s*(s|seg|segundos|min|minutos)?\s*$/i;
const SECTION_RE = /^(abdominais?|abd[ôo]men|abs|core|aer[óo]bicos?|cardio|alongamentos?|aquecimento)\s*:?\s*$/i;

function isHeader(line: string, info: LineInfo): boolean {
  if (info.matched) return false;
  if (line.length > 70) return false;
  if (HEADER_RE.test(line)) return true;
  const wd = weekdaysInText(line);
  if (wd.length && line.length <= 50) {
    const n = normalizeName(line);
    // linhas curtas que citam dias da semana por extenso ou abreviados no início
    if (/^(segunda|terca|quarta|quinta|sexta|sabado|domingo|seg|ter|qua|qui|sex|sab|dom)\b/.test(n)) return true;
    if (/\b(segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/.test(n) && groupsInText(line).length) return true;
  }
  return false;
}

function sectionKind(line: string): ExerciseKind | null {
  const n = normalizeName(line);
  if (/aerobic|cardio/.test(n)) return 'cardio';
  if (/core/.test(n)) return 'core';
  if (/abd|abs/.test(n)) return 'abs';
  return null;
}

function headerName(line: string): string {
  const t = line.replace(/[:\s]+$/, '').trim();
  return titleCase(t);
}

/**
 * @param explicitKind categoria declarada no arquivo (JSON/CSV). Tem prioridade sobre a
 * dedução pelo nome — ex.: "Farmer's walk (caminhada…)" é core, não aeróbico.
 */
function buildExercise(info: LineInfo, section: ExerciseKind | null, wGroups: string[], explicitKind: ExerciseKind | null = null): ExerciseTemplate {
  const kind = explicitKind ?? guessKind(info.name, section);
  const equipment = guessEquipment(info.name);
  const notesN = normalizeName(info.notes);
  const sideUnit = info.sideUnit ?? sideUnitInText(info.notes);
  const loadMode = /\bcarga total\b/.test(notesN) ? 'total' : equipment === 'dumbbell' || /\bcarga por (halter|lado)\b/.test(notesN) ? 'per_side' : 'total';
  const timeBased = kind === 'cardio' || (!!info.durationSec && !info.repsMin);
  const t = blankTemplate({
    name: titleCase(info.name),
    kind,
    equipment,
    unilateral: !!sideUnit || guessUnilateral(info.name),
    loadMode,
    muscleGroup: guessMuscle(info.name, kind, wGroups.length === 1 ? wGroups[0] : ''),
    sets: info.sets,
    repsMin: info.repsMin,
    repsMax: info.repsMax,
    repsSuggested: timeBased ? null : info.repsSuggested ?? null,
    durationSec: info.durationSec,
    durationMaxSec: info.durationSec && info.durationMaxSec && info.durationMaxSec > info.durationSec ? info.durationMaxSec : null,
    sideUnit: sideUnit ?? null,
    restSec: info.restSec,
    notes: info.notes,
    sourceId: info.sourceId ?? null,
  });
  if (kind === 'cardio') {
    t.sets = info.sets;
    t.repsMin = null;
    t.repsMax = null;
  }
  return t;
}

/** Interpreta texto livre (TXT, texto colado ou extraído de PDF). */
export function parseText(text: string, sourceName = 'Ficha importada'): ParsedProgram {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/\t+/g, ' | ').replace(/\s+/g, ' ').trim())
    .filter((l) => l && !/^[-=_*•.\s|]+$/.test(l));

  const prog: ParsedProgram = { name: sourceName, notes: '', workouts: [], warnings: [] };
  let cur: ParsedWorkout | null = null;
  let section: ExerciseKind | null = null;
  let globalRest: number | null = null;
  const generalNotes: string[] = [];

  const newWorkout = (name: string, weekdays: number[], groups: string[]): ParsedWorkout => {
    const w: ParsedWorkout = { key: uid(), name, weekdays, muscleGroups: groups, notes: '', exercises: [] };
    prog.workouts.push(w);
    section = null;
    return w;
  };

  for (const line of lines) {
    const gr = GLOBAL_REST_RE.exec(line);
    if (gr) {
      const sec = toSec(Number(gr[1]), gr[2] ?? 's');
      if (cur) cur.exercises.forEach((e) => (e.restSec ??= sec));
      globalRest = sec;
      continue;
    }
    if (NOTES_RE.test(line)) {
      const txt = line.replace(NOTES_RE, '').trim();
      if (cur) cur.notes = [cur.notes, txt].filter(Boolean).join('\n');
      else generalNotes.push(txt);
      continue;
    }
    if (SECTION_RE.test(line)) {
      section = sectionKind(line);
      if (!cur) cur = newWorkout(headerName(line), [], groupsInText(line));
      else {
        const g = groupsInText(line);
        g.forEach((x) => !cur!.muscleGroups.includes(x) && cur!.muscleGroups.push(x));
      }
      continue;
    }
    const info = parseExerciseLine(line);
    if (isHeader(line, info)) {
      cur = newWorkout(headerName(line), weekdaysInText(line), groupsInText(line));
      continue;
    }
    if (!info.matched) {
      // Linha só com grupos musculares (ex.: "PEITO E TRÍCEPS") logo após o cabeçalho
      const groups = groupsInText(line);
      const n = normalizeName(line);
      const onlyGroups = groups.length > 0 && n.split(' ').every((w) => /^(e|de|do|da|com|\+|[a-z]{0,2})$/.test(w) || groupsInText(w).length > 0 || /^(membros|inferiores|superiores|full|body)$/.test(w));
      if (onlyGroups) {
        if (!cur) cur = newWorkout(headerName(line), [], groups);
        else if (!cur.exercises.length) groups.forEach((g) => !cur!.muscleGroups.includes(g) && cur!.muscleGroups.push(g));
        else section = sectionKind(line) ?? section;
        continue;
      }
      // Antes do primeiro treino: título/observações gerais da ficha
      if (!cur) {
        if (prog.name === sourceName && line.length <= 60 && !prog.workouts.length) prog.name = headerName(line);
        else generalNotes.push(line);
        continue;
      }
      // Possível exercício sem prescrição identificável
      if (!/[a-zà-ú]{3,}/i.test(line) || line.length > 80) {
        cur.notes = [cur.notes, line].filter(Boolean).join('\n');
        continue;
      }
    }
    if (!info.name || !/[a-zà-ú]{2,}/i.test(info.name)) continue;
    if (!cur) cur = newWorkout('Treino 1', [], []);
    const ex = buildExercise(info, section, cur.muscleGroups);
    if (ex.restSec === null && globalRest !== null) ex.restSec = globalRest;
    cur.exercises.push(ex);
  }

  prog.notes = generalNotes.join('\n');
  finalize(prog);
  return prog;
}

function finalize(prog: ParsedProgram) {
  prog.workouts = prog.workouts.filter((w) => w.exercises.length > 0);
  for (const w of prog.workouts) {
    if (!w.muscleGroups.length) {
      const gs: string[] = [];
      for (const e of w.exercises) if (e.muscleGroup && !gs.includes(e.muscleGroup)) gs.push(e.muscleGroup);
      w.muscleGroups = gs.slice(0, 4);
    }
  }
  prog.warnings = collectWarnings(prog);
}

export function collectWarnings(prog: ParsedProgram): string[] {
  const out: string[] = [];
  if (!prog.workouts.length) out.push('Nenhum treino foi identificado. Verifique o arquivo ou cadastre manualmente.');
  for (const w of prog.workouts) {
    if (!w.weekdays.length) out.push(`"${w.name}": dias da semana não identificados.`);
    const missing = w.exercises.filter((e) => exerciseMissing(e).length);
    if (missing.length) out.push(`"${w.name}": ${missing.length} exercício(s) com informações a completar.`);
  }
  return out;
}

export function exerciseMissing(e: ExerciseTemplate): string[] {
  const m: string[] = [];
  if (!e.name.trim()) m.push('nome');
  if (e.kind === 'cardio') {
    if (!e.durationSec) m.push('duração');
    return m;
  }
  if (!e.sets) m.push('séries');
  if (!e.durationSec && !e.repsMin && !e.notes.toLowerCase().includes('falha')) m.push('repetições');
  return m;
}

// ---------------- CSV ----------------

function splitCSVLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const COLS: Record<string, RegExp> = {
  day: /^(dia|dias|dia da semana|dia semana|dias da semana)$/,
  workout: /^(treino|divisao|ficha|rotina|nome do treino)$/,
  group: /^(grupo|grupos|grupo muscular|grupos musculares|musculo|musculos)$/,
  exercise: /^(exercicio|exercicios|nome|atividade|nome do exercicio)$/,
  sets: /^(series|serie|sets|sx|quantidade de series)$/,
  reps: /^(repeticoes|repeticao|reps|rep|faixa de repeticoes)$/,
  repsMin: /^(repeticoes min|repeticoes minimas|repeticao minima|reps min|rep min|min reps|reps minimas)$/,
  repsMax: /^(repeticoes max|repeticoes maximas|repeticao maxima|reps max|rep max|max reps|reps maximas)$/,
  repsSuggested: /^(repeticoes sugeridas|repeticao sugerida|reps sugeridas|rep sugerida|sugestao|sugeridas|repeticoes alvo|reps alvo|alvo)$/,
  rest: /^(descanso|intervalo|descanso s|descanso seg|descanso segundos|intervalo segundos|rest|rest sec)$/,
  duration: /^(duracao|tempo|minutos|duracao min|tempo min|duracao minutos)$/,
  durationSecs: /^(duracao s|duracao seg|duracao segundos|tempo s|tempo seg|tempo segundos|segundos)$/,
  durationMax: /^(duracao max|duracao maxima|duracao max segundos|duracao max s|tempo max|tempo maximo)$/,
  kind: /^(tipo|categoria)$/,
  notes: /^(observacoes|observacao|obs|notas)$/,
  id: /^(id|codigo exercicio)$/,
};

function parseReps(v: string): [number | null, number | null, string] {
  const m = /(\d{1,3})(?:\s*(?:a|-|–|\/|~)\s*(\d{1,3}))?/.exec(v);
  if (!m) return [null, null, /falha|max/i.test(v) ? 'Até a falha' : ''];
  return [Number(m[1]), m[2] ? Number(m[2]) : Number(m[1]), ''];
}
function parseSecs(v: string, defUnit: 's' | 'min'): number | null {
  const m = /(\d+(?:[.,]\d+)?)\s*(s|seg|segundos|min|minutos|')?/i.exec(v);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  const u = (m[2] ?? defUnit).toLowerCase();
  return u.startsWith('m') || u === "'" ? Math.round(n * 60) : Math.round(n);
}

export function parseCSV(text: string, sourceName = 'Ficha CSV'): ParsedProgram {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return { name: sourceName, notes: '', workouts: [], warnings: ['Arquivo vazio.'] };
  const first = lines[0];
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const header = splitCSVLine(first, sep).map((h) => normalizeName(h));
  const idx: Record<string, number> = {};
  for (const [k, re] of Object.entries(COLS)) idx[k] = header.findIndex((h) => re.test(h));
  if (idx.exercise < 0) {
    // sem cabeçalho reconhecível: trata como texto
    return parseText(lines.map((l) => splitCSVLine(l, sep).join(' ')).join('\n'), sourceName);
  }
  const prog: ParsedProgram = { name: sourceName, notes: '', workouts: [], warnings: [] };
  const byKey = new Map<string, ParsedWorkout>();
  const get = (row: string[], k: string) => (idx[k] >= 0 ? row[idx[k]] ?? '' : '');
  for (const l of lines.slice(1)) {
    const row = splitCSVLine(l, sep);
    const name = get(row, 'exercise');
    if (!name) continue;
    const wName = get(row, 'workout') || get(row, 'day') || 'Treino 1';
    let w = byKey.get(wName);
    if (!w) {
      const dayTxt = get(row, 'day') || wName;
      w = { key: uid(), name: titleCase(wName), weekdays: weekdaysInText(dayTxt), muscleGroups: groupsInText(get(row, 'group') || wName), notes: '', exercises: [] };
      byKey.set(wName, w);
      prog.workouts.push(w);
    }
    for (const g of groupsInText(get(row, 'group'))) if (!w.muscleGroups.includes(g)) w.muscleGroups.push(g);
    let [rMin, rMax, note] = parseReps(get(row, 'reps'));
    const setsN = parseInt(get(row, 'sets'), 10);
    const explicitKind = kindFromCategory(get(row, 'kind'));
    const repsCell = get(row, 'reps');
    const repsIsTime = /\d\s*(s|seg|min)/i.test(repsCell);
    if (repsIsTime) [rMin, rMax] = [null, null];
    const cellNum = (k: string) => numOrNull(get(row, k));
    if (cellNum('repsMin') !== null) rMin = cellNum('repsMin');
    if (cellNum('repsMax') !== null) rMax = cellNum('repsMax');
    const durationSec = get(row, 'durationSecs')
      ? parseSecs(get(row, 'durationSecs'), 's')
      : get(row, 'duration')
        ? parseSecs(get(row, 'duration'), 'min')
        : repsIsTime
          ? parseSecs(repsCell, 's')
          : null;
    const repsTimeMax = repsIsTime ? /\d+\s*(?:a|-|–|\/|~)\s*(\d+)/.exec(repsCell) : null;
    const notes = [note, get(row, 'notes')].filter(Boolean).join('; ');
    const info: LineInfo = {
      name,
      sets: Number.isFinite(setsN) ? setsN : null,
      repsMin: rMin,
      repsMax: rMax ?? rMin,
      repsSuggested: cellNum('repsSuggested'),
      durationSec,
      durationMaxSec: get(row, 'durationMax') ? parseSecs(get(row, 'durationMax'), 's') : repsTimeMax ? parseSecs(`${repsTimeMax[1]}${/min/i.test(repsCell) ? 'min' : 's'}`, 's') : null,
      restSec: get(row, 'rest') ? parseSecs(get(row, 'rest'), 's') : null,
      notes,
      sideUnit: sideUnitInText(`${notes} ${repsCell}`),
      matched: true,
      sourceId: get(row, 'id') || null,
    };
    const ex = buildExercise(info, null, w.muscleGroups, explicitKind);
    const grp = get(row, 'group');
    if (grp && groupsInText(grp).length === 1 && ex.kind === 'strength') ex.muscleGroup = groupsInText(grp)[0];
    w.exercises.push(ex);
  }
  finalize(prog);
  return prog;
}

// ---------------- JSON ----------------

type AnyObj = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const numOrNull = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(str(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

export function parseJSON(text: string, sourceName = 'Ficha JSON'): ParsedProgram {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { name: sourceName, notes: '', workouts: [], warnings: ['JSON inválido.'] };
  }
  if (data && typeof data === 'object' && ['GymTrack', 'RepLog'].includes(String((data as AnyObj).app))) {
    return { name: sourceName, notes: '', workouts: [], warnings: ['Este arquivo é um backup do GymTrack. Use Ajustes › Restaurar backup.'] };
  }
  const root = (Array.isArray(data) ? { workouts: data } : data) as AnyObj;
  const ws = (root.workouts ?? root.treinos ?? root.dias ?? []) as AnyObj[];
  const prog: ParsedProgram = { name: str(root.name ?? root.nome) || sourceName, notes: str(root.notes ?? root.observacoes), workouts: [], warnings: [] };
  for (const w of Array.isArray(ws) ? ws : []) {
    if (!w || typeof w !== 'object') continue;
    const name = str(w.name ?? w.nome ?? w.treino) || `Treino ${prog.workouts.length + 1}`;
    const rawDays = (w.weekdays ?? w.dias ?? w.days ?? w.dia ?? w.dia_semana ?? w.diaSemana ?? []) as unknown;
    let days = (Array.isArray(rawDays) ? rawDays : [rawDays])
      .flatMap((d) => (typeof d === 'number' ? [parseWeekdayToken(d)] : weekdaysInText(str(d))))
      .filter((d): d is number => d !== null);
    // dia_iso: 1 = segunda … 7 = domingo (ISO 8601)
    const iso = numOrNull(w.dia_iso ?? w.diaIso ?? w.iso_weekday);
    if (!days.length && iso !== null && iso >= 1 && iso <= 7) days = [iso - 1];
    const groupsRaw = (w.muscleGroups ?? w.grupos ?? w.grupo ?? []) as unknown;
    const groups = Array.isArray(groupsRaw) ? groupsRaw.map(str).filter(Boolean) : groupsInText(str(groupsRaw));
    const pw: ParsedWorkout = { key: uid(), name, weekdays: [...new Set(days)], muscleGroups: groups, notes: str(w.notes ?? w.observacoes), exercises: [] };
    for (const e of ((w.exercises ?? w.exercicios ?? []) as AnyObj[]) ?? []) {
      if (!e || typeof e !== 'object') continue;
      const ename = str(e.name ?? e.nome ?? e.exercicio);
      if (!ename) continue;
      const pick = (...keys: string[]) => {
        for (const k of keys) if (e[k] !== undefined && e[k] !== null && e[k] !== '') return e[k];
        return undefined;
      };
      let rMin = numOrNull(pick('repsMin', 'reps_min', 'repeticoes_min', 'repeticoes_minimas', 'rep_min', 'min_reps'));
      let rMax = numOrNull(pick('repsMax', 'reps_max', 'repeticoes_max', 'repeticoes_maximas', 'rep_max', 'max_reps'));
      let note = '';
      const repsTxt = pick('reps', 'repeticoes', 'faixa_repeticoes');
      let repsTxtIsTime = false;
      if (rMin === null && repsTxt !== undefined) {
        repsTxtIsTime = typeof repsTxt === 'string' && /\d\s*(s|seg|min)/i.test(repsTxt);
        if (!repsTxtIsTime) [rMin, rMax, note] = parseReps(str(repsTxt));
      }
      const explicitKind = kindFromCategory(str(pick('kind', 'tipo', 'categoria', 'category')));
      // `descanso` também é usado (como booleano) para dias de descanso: só vale se for número/texto
      const restRaw = pick('restSec', 'rest_sec', 'descanso_segundos', 'descanso_s', 'intervalo_segundos', 'rest', 'intervalo', 'descanso');
      const durSecRaw = pick('durationSec', 'duration_sec', 'duracao_segundos', 'duracao_s', 'tempo_segundos');
      const durMinRaw = pick('duracao_minutos', 'duracao_min', 'tempo_minutos', 'durationMin');
      const durTxtRaw = pick('duracao', 'tempo', 'duration') ?? (repsTxtIsTime ? repsTxt : undefined);
      const durMaxSecRaw = pick('durationMaxSec', 'duration_max_sec', 'duracao_max_segundos', 'duracao_maxima_segundos', 'tempo_max_segundos');
      const durMaxMinRaw = pick('duracao_max_minutos', 'duracao_maxima_minutos');
      const asSecs = (v: unknown, unit: 's' | 'min') => (typeof v === 'boolean' || v === undefined ? null : typeof v === 'number' ? (unit === 'min' ? Math.round(v * 60) : v) : parseSecs(str(v), unit));
      const notes = [note, str(e.notes ?? e.observacoes ?? e.obs)].filter(Boolean).join('; ');
      const info: LineInfo = {
        name: ename,
        sets: numOrNull(pick('sets', 'series', 'quantidade_series')),
        repsMin: rMin,
        repsMax: rMax ?? rMin,
        repsSuggested: numOrNull(pick('repsSuggested', 'reps_suggested', 'repeticoes_sugeridas', 'reps_sugeridas', 'repeticoes_alvo', 'sugestao_repeticoes')),
        durationSec: asSecs(durSecRaw, 's') ?? asSecs(durMinRaw, 'min') ?? asSecs(durTxtRaw, 's'),
        durationMaxSec: asSecs(durMaxSecRaw, 's') ?? asSecs(durMaxMinRaw, 'min'),
        restSec: asSecs(restRaw, 's'),
        notes,
        sideUnit: typeof e.sideUnit === 'string' ? sideUnitInText(`por ${e.sideUnit}`) : sideUnitInText(notes),
        matched: true,
        sourceId: str(e.id ?? e.codigo) || null,
      };
      const ex = buildExercise(info, null, pw.muscleGroups, explicitKind);
      if (e.muscleGroup || e.grupo) ex.muscleGroup = str(e.muscleGroup ?? e.grupo);
      if (['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'].includes(str(e.equipment))) ex.equipment = str(e.equipment) as ExerciseTemplate['equipment'];
      if (typeof e.unilateral === 'boolean') ex.unilateral = e.unilateral;
      if (e.loadMode === 'total' || e.loadMode === 'per_side') ex.loadMode = e.loadMode;
      pw.exercises.push(ex);
    }
    prog.workouts.push(pw);
  }
  finalize(prog);
  return prog;
}

export function parseByFilename(filename: string, text: string): ParsedProgram {
  const base = filename.replace(/\.[^.]+$/, '');
  const ext = filename.split('.').pop()?.toLowerCase();
  if (ext === 'json') return parseJSON(text, base);
  if (ext === 'csv' || ext === 'tsv') return parseCSV(text, base);
  const t = text.trim();
  if (t.startsWith('{') || t.startsWith('[')) return parseJSON(t, base);
  return parseText(text, base);
}
