import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, Pause, Play, Plus, Trophy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatDuration, formatShort } from '../lib/dates';
import { prescription, restText, suggestedReps, suggestionText } from '../lib/prescription';
import { bestOf, exerciseHistory, newSet, progressionHint, recomputeExercise } from '../lib/repo';
import { beep, restTimer, useStopwatch } from '../lib/timer';
import type { Difficulty, SessionExercise, SetEntry, Settings } from '../lib/types';
import { haptic } from '../lib/uiState';
import { cn, fmtNum } from '../lib/util';
import { CheckBox, NumField, Segmented } from './ui';

export const KIND_LABEL: Record<string, string> = { strength: 'Musculação', abs: 'Abdominal', core: 'Core', cardio: 'Aeróbico' };
export const EQUIP_LABEL: Record<string, string> = { barbell: 'Barra', dumbbell: 'Halteres', machine: 'Máquina', cable: 'Polia/cabo', bodyweight: 'Peso corporal', other: 'Outro' };
export const DIFF: { v: Difficulty; l: string }[] = [
  { v: 'facil', l: 'Fácil' },
  { v: 'moderado', l: 'Moderado' },
  { v: 'dificil', l: 'Difícil' },
  { v: 'muito_dificil', l: 'Muito difícil' },
];

export { prescription };

export const pad2 = (n: number) => String(n).padStart(2, '0');

function isTimeMode(ex: SessionExercise) {
  return !!ex.durationSec && !ex.repsMin;
}

/** Unidade de carga exibida: por halter, por lado ou total. */
export function loadUnit(ex: SessionExercise): { short: string; long: string } {
  if (ex.loadMode !== 'per_side') return { short: '', long: '' };
  return ex.equipment === 'dumbbell' ? { short: ' (halter)', long: 'por halter' } : { short: '/lado', long: 'por lado' };
}

function setText(s: SetEntry): string {
  const r = s.reps ? `${s.reps}` : s.durationSec ? `${s.durationSec}s` : '';
  if (s.weight) return `${fmtNum(s.weight, 2)}${r ? ` × ${r}` : ''}`;
  return r || '✓';
}

/** Linha "Última: …" com a melhor série da sessão anterior. */
function lastLine(ex: SessionExercise, last: SessionExercise | null): string | null {
  if (!last) return null;
  if (ex.kind === 'cardio') return last.cardio?.durationMin ? `Última: ${last.cardio.durationMin} min` : null;
  const done = last.sets_log.filter((s) => s.done);
  if (!done.length) return null;
  const top = done.reduce<SetEntry | null>((a, b) => ((b.weight ?? 0) >= (a?.weight ?? 0) ? b : a), null)!;
  if (top.weight) return `Última: ${fmtNum(top.weight, 2)} kg${ex.loadMode === 'per_side' ? '/lado' : ''}${top.reps ? ` × ${top.reps}` : ''}`;
  return `Última: ${setText(done[0])}`;
}

/** Histórico do exercício (excluindo a sessão atual) + ações de registro compartilhadas pela lista e pela tela de execução. */
export function useExerciseLog({
  ex,
  sessionId,
  sessionDate,
  settings,
  onChange,
  onCompleted,
}: {
  ex: SessionExercise;
  sessionId: string;
  sessionDate: string;
  settings: Settings;
  onChange: (ex: SessionExercise) => void;
  onCompleted?: () => void;
}) {
  const history = useLiveQuery(() => exerciseHistory(ex.name, { excludeSessionId: sessionId, beforeDate: sessionDate }), [ex.name, sessionId, sessionDate]);
  const hist = history ?? [];
  const last = hist[0]?.ex ?? null;

  const update = (next: SessionExercise) => {
    const r = recomputeExercise(next);
    onChange(r);
    if (r.done && !ex.done) onCompleted?.();
  };
  /** Editar carga/reps/tempo ou marcar a série confirma os valores: deixam de ser "sugeridos". */
  const setSet = (i: number, patch: Partial<SetEntry>) => {
    const sets_log = ex.sets_log.map((s, j) => (j === i ? { ...s, ...patch, prefilled: false } : s));
    update({ ...ex, sets_log });
  };
  const toggleSet = (i: number, v: boolean, patch: Partial<SetEntry> = {}) => {
    setSet(i, { ...patch, done: v, doneAt: v ? Date.now() : undefined });
    if (v) {
      if (settings.vibration) haptic();
      if (settings.autoStartTimer) {
        const next = ex.sets_log.findIndex((set, j) => j !== i && !set.done);
        restTimer.start(ex.restSec ?? settings.defaultRestSec, ex.name,
          next < 0 ? 'Séries concluídas' : 'Série ' + (next + 1) + ' de ' + ex.sets_log.length);
      }
    }
  };
  const toggleExercise = (v: boolean) => {
    if (v) {
      onChange({ ...ex, manualDone: true, done: true });
      if (settings.vibration) haptic();
      onCompleted?.();
    } else {
      onChange({ ...ex, manualDone: false, done: false, sets_log: ex.sets_log.map((s) => ({ ...s, done: false, doneAt: undefined })) });
    }
  };
  const addSet = () => update({ ...ex, sets_log: [...ex.sets_log, newSet(ex.sets_log[ex.sets_log.length - 1])] });
  const removeSet = () => ex.sets_log.length > 1 && update({ ...ex, sets_log: ex.sets_log.slice(0, -1) });

  return { loading: history === undefined, history: hist, last, best: bestOf(hist), update, setSet, toggleSet, toggleExercise, addSet, removeSet };
}

// ---------------------------------------------------------------------------
// Linha da lista do treino: "01 — Nome", prescrição, descanso, última carga.
// Tocar na linha abre a execução; tocar na caixa conclui sem abrir.
// ---------------------------------------------------------------------------
export function ExerciseRow({
  ex,
  index,
  next,
  sessionId,
  sessionDate,
  settings,
  onOpen,
  onChange,
  onCompleted,
  expanded,
  children,
}: {
  ex: SessionExercise;
  index: number;
  next: boolean;
  sessionId: string;
  sessionDate: string;
  settings: Settings;
  onOpen: () => void;
  onChange: (ex: SessionExercise) => void;
  onCompleted?: () => void;
  /** Modo em linha (edição no Histórico): mostra o corpo abaixo da linha. */
  expanded?: boolean;
  children?: React.ReactNode;
}) {
  const log = useExerciseLog({ ex, sessionId, sessionDate, settings, onChange, onCompleted });
  const rx = prescription(ex);
  const sug = suggestionText(ex);
  const rest = restText(ex);
  const lastTxt = lastLine(ex, log.last);
  const doneCount = ex.sets_log.filter((s) => s.done).length;
  const partial = !ex.done && doneCount > 0;
  return (
    <div className={cn('relative', next && 'bg-brand/[0.06]')} data-testid="exercise-card" data-next={next || undefined}>
      {next && <span className="absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full bg-brand" aria-hidden="true" />}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen();
          }
        }}
        className="flex items-start gap-3 pl-4 pr-3 py-3.5 cursor-pointer select-none active:bg-elevated/60 outline-none focus-visible:bg-elevated/60"
      >
        <span className={cn('mt-[1px] w-6 shrink-0 font-display text-[15px] font-semibold tnum', ex.done ? 'text-success' : next ? 'text-brand-text' : 'text-subtle')} aria-hidden="true">
          {pad2(index + 1)}
        </span>
        <div className="flex-1 min-w-0">
          <div className={cn('text-[16px] font-semibold leading-snug', ex.done ? 'text-muted' : 'text-fg')}>
            <span>{ex.name}</span>
          </div>
          <div className="mt-0.5 text-[14px] leading-snug text-muted">
            <span data-testid="exercise-prescription">
              {rx}
              {sug && ` · ${sug}`}
            </span>
            {ex.muscleGroup && <span className="text-subtle"> · {ex.muscleGroup}</span>}
          </div>
          {rest && (
            <div className="text-[13px] text-subtle" data-testid="exercise-rest">
              {rest}
            </div>
          )}
          {(lastTxt || partial || (ex.manualDone && doneCount < ex.sets_log.length)) && (
            <div className="mt-0.5 flex flex-wrap gap-x-2 text-[13px] text-subtle tnum">
              {lastTxt && <span>{lastTxt}</span>}
              {partial && (
                <span className="text-brand-text">
                  {doneCount} de {ex.sets_log.length} séries
                </span>
              )}
              {ex.manualDone && doneCount < ex.sets_log.length && <span>concluído manualmente</span>}
            </div>
          )}
        </div>
        {expanded !== undefined && <ChevronDown size={18} className={cn('mt-1 shrink-0 text-subtle transition-transform duration-base', expanded && 'rotate-180')} aria-hidden="true" />}
        <div className="-my-1">
          <CheckBox checked={ex.done} onChange={log.toggleExercise} label={`Concluir ${ex.name}`} outline={next} />
        </div>
      </div>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Corpo do exercício: histórico rápido, tabela de séries e seção avançada.
// Usado na tela de execução e, em linha, na edição de sessões do Histórico.
// ---------------------------------------------------------------------------
export function ExerciseBody({
  ex,
  log,
  showMeta = true,
}: {
  ex: SessionExercise;
  log: ReturnType<typeof useExerciseLog>;
  showMeta?: boolean;
}) {
  const [advanced, setAdvanced] = useState(false);
  const unit = loadUnit(ex);
  const timeMode = isTimeMode(ex);
  const hint = progressionHint(ex, log.last);
  const repsPlaceholder = suggestedReps(ex);
  const anySuggested = ex.sets_log.some((s) => s.prefilled && !s.done);
  const current = ex.sets_log.findIndex((s) => !s.done);
  const lastDone = log.last?.sets_log.filter((s) => s.done) ?? [];
  const hasStrengthLoad = ex.kind === 'strength';

  return (
    <div>
      {showMeta && ex.notes && <p className="mb-3 text-[14px] text-muted">{ex.notes}</p>}

      {/* Histórico rápido: somente dados reais */}
      <div className="grid grid-cols-2 gap-3 rounded-card bg-surface p-3.5" data-testid="quick-history">
        {log.loading ? (
          <div className="col-span-2 h-10" />
        ) : !log.last ? (
          <div className="col-span-2">
            <div className="text-footnote text-muted">Histórico</div>
            <div className="text-[15px] font-semibold">Primeiro registro</div>
          </div>
        ) : (
          <>
            <div className="min-w-0">
              <div className="text-footnote text-muted">Último treino · {formatShort(log.history[0].date)}</div>
              <div className="mt-0.5 text-[15px] font-semibold tnum leading-snug">
                {ex.kind === 'cardio' ? `${log.last.cardio?.durationMin ?? '—'} min` : lastDone.length ? compactSets(lastDone) : '—'}
              </div>
              {ex.kind !== 'cardio' && unit.long && lastDone.some((s) => s.weight) && <div className="text-[12px] text-subtle">carga {unit.long}</div>}
            </div>
            <div className="min-w-0">
              <div className="text-footnote text-muted">{log.best.maxWeight !== null ? 'Melhor carga' : 'Mais repetições'}</div>
              <div className="mt-0.5 text-[15px] font-semibold tnum leading-snug">
                {log.best.maxWeight !== null ? `${fmtNum(log.best.maxWeight, 2)} kg × ${log.best.maxWeightReps ?? '—'}` : log.best.maxReps !== null ? String(log.best.maxReps) : '—'}
              </div>
              {log.best.maxWeight !== null && unit.long && <div className="text-[12px] text-subtle">{unit.long}</div>}
            </div>
          </>
        )}
      </div>

      {hint && <p className="mt-3 px-1 text-[14px] text-muted">{hint}</p>}

      {ex.kind === 'cardio' ? (
        <div className="mt-4">
          <CardioBlock ex={ex} onChange={log.update} />
        </div>
      ) : (
        <div className="mt-4">
          <div className={cn('grid gap-2 px-1 pb-1.5 text-footnote font-medium text-muted', gridCols)}>
            <span>Série</span>
            <span className="text-center truncate">{hasStrengthLoad ? `Kg${unit.short}` : 'Carga extra'}</span>
            <span className="text-center truncate">
              {timeMode ? 'Seg' : 'Reps'}
              {ex.sideUnit ? `/${ex.sideUnit}` : ''}
            </span>
            <span className="text-center">Feito</span>
          </div>
          <div>
            {ex.sets_log.map((s, i) => (
              <div
                key={s.id}
                className={cn('grid gap-2 items-center rounded-btn px-1 py-1.5', gridCols, i === current && 'bg-brand/[0.07]')}
                data-testid="set-row"
                data-current={i === current || undefined}
              >
                <span className={cn('grid place-items-center h-11 font-display text-[16px] font-semibold tnum', s.done ? 'text-success' : i === current ? 'text-brand-text' : 'text-subtle')}>
                  {s.isPR ? <Trophy size={16} aria-label={`Série ${i + 1}, recorde pessoal`} /> : i + 1}
                </span>
                <NumField
                  label={`Carga série ${i + 1}`}
                  value={s.weight}
                  muted={!!s.prefilled && !s.done}
                  onChange={(v) => log.setSet(i, { weight: v })}
                  placeholder={ex.equipment === 'bodyweight' || !hasStrengthLoad ? 'PC' : 'kg'}
                />
                {timeMode ? (
                  <TimedField
                    value={s.durationSec}
                    muted={!!s.prefilled && !s.done}
                    target={ex.durationSec ?? 30}
                    onChange={(v) => log.setSet(i, { durationSec: v })}
                    onFinish={(sec) => log.toggleSet(i, true, { durationSec: sec })}
                  />
                ) : (
                  <NumField
                    label={`Repetições série ${i + 1}`}
                    value={s.reps}
                    onChange={(v) => log.setSet(i, { reps: v === null ? null : Math.round(v) })}
                    decimal={false}
                    muted={!!s.prefilled && !s.done}
                    placeholder={repsPlaceholder ? String(repsPlaceholder) : 'reps'}
                  />
                )}
                <div className="grid place-items-center">
                  <CheckBox checked={s.done} onChange={(v) => log.toggleSet(i, v)} label={`Concluir série ${i + 1}`} outline={i === current} />
                </div>
              </div>
            ))}
          </div>
          {anySuggested && (
            <p className="mt-2 px-1 text-[13px] text-subtle" data-testid="suggested-hint">
              Valores em cinza são sugestões{ex.sets_log.some((s) => s.prefilled && s.weight !== null) ? ' da última sessão e da ficha' : ' da ficha'}. Só séries marcadas contam como realizadas.
            </p>
          )}
          <button type="button" className="mt-1 flex min-h-[44px] items-center gap-1.5 px-1 text-[15px] font-semibold text-brand-text" onClick={log.addSet}>
            <Plus size={16} /> Adicionar série
          </button>
        </div>
      )}

      {/* Seção avançada: RIR por série, dificuldade e observações */}
      <div className="mt-2 border-t border-line">
        <button type="button" className="flex w-full min-h-[48px] items-center justify-between gap-2 px-1 text-left" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
          <span>
            <span className="block text-[15px] font-semibold">Detalhes</span>
            <span className="block text-[13px] text-muted">
              {[ex.kind === 'strength' ? 'RIR' : null, 'dificuldade', 'observações'].filter(Boolean).join(', ')}
              {ex.difficulty ? ` · ${DIFF.find((d) => d.v === ex.difficulty)?.l}` : ''}
            </span>
          </span>
          <ChevronDown size={18} className={cn('shrink-0 text-subtle transition-transform duration-base', advanced && 'rotate-180')} aria-hidden="true" />
        </button>
        {advanced && (
          <div className="pb-2 animate-fade">
            {ex.kind === 'strength' && ex.sets_log.length > 0 && (
              <div className="mb-4">
                <div className="label px-1">Repetições em reserva (RIR) por série</div>
                <div className="grid grid-cols-3 gap-2 min-[380px]:grid-cols-4">
                  {ex.sets_log.map((s, i) => (
                    <label key={s.id} className="block">
                      <span className="block px-1 pb-1 text-[12px] text-subtle">Série {i + 1}</span>
                      <NumField label={`RIR série ${i + 1}`} value={s.rir} onChange={(v) => log.setSet(i, { rir: v === null ? null : Math.round(v) })} decimal={false} placeholder="–" />
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="label px-1">Dificuldade percebida</div>
            <Segmented
              label="Dificuldade percebida"
              value={ex.difficulty ?? ('' as Difficulty)}
              onChange={(v) => log.update({ ...ex, difficulty: ex.difficulty === v ? null : v })}
              options={DIFF.map((d) => ({ value: d.v, label: <span className="leading-tight">{d.l}</span> }))}
            />
            <label className="label px-1 mt-4" htmlFor={`notes-${ex.id}`}>
              Observações
            </label>
            <textarea id={`notes-${ex.id}`} className="field text-[16px] min-h-[64px]" rows={2} placeholder="Ex.: ajustar banco, pegada" value={ex.logNotes} onChange={(e) => log.update({ ...ex, logNotes: e.target.value })} />
          </div>
        )}
      </div>
    </div>
  );
}

const gridCols = 'grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem]';

function TimedField({ value, target, onChange, onFinish, muted }: { value: number | null; target: number; onChange: (v: number | null) => void; onFinish: (sec: number) => void; muted?: boolean }) {
  const sw = useStopwatch();
  const beeped = useRef(false);
  useEffect(() => {
    if (sw.running && sw.elapsedSec >= target && !beeped.current) {
      beeped.current = true;
      beep();
    }
  }, [sw.running, sw.elapsedSec, target]);
  if (sw.running)
    return (
      <button
        type="button"
        className="h-11 rounded-field bg-brand text-brand-on font-semibold tnum flex items-center justify-center gap-1"
        onClick={(e) => {
          e.stopPropagation();
          const sec = sw.elapsedSec;
          sw.reset();
          beeped.current = false;
          onFinish(sec);
        }}
        aria-label="Parar cronômetro"
      >
        <Pause size={14} /> {formatDuration(sw.elapsedSec)}
      </button>
    );
  return (
    <div className="flex gap-1 min-w-0">
      <NumField className="flex-1" label="Segundos" value={value} muted={muted} onChange={onChange} decimal={false} placeholder={String(target)} />
      <button
        type="button"
        className="grid place-items-center w-9 shrink-0 h-11 rounded-field bg-elevated text-brand-text"
        aria-label="Iniciar cronômetro"
        onClick={(e) => {
          e.stopPropagation();
          sw.start();
        }}
      >
        <Play size={14} />
      </button>
    </div>
  );
}

function CardioBlock({ ex, onChange }: { ex: SessionExercise; onChange: (ex: SessionExercise) => void }) {
  const c = ex.cardio ?? { modality: ex.name, durationMin: null, speed: null, incline: null, distanceKm: null, rpe: null };
  const set = (p: Partial<typeof c>) => onChange({ ...ex, cardio: { ...c, ...p } });
  const sw = useStopwatch();
  return (
    <div className="space-y-3">
      <div>
        <label className="label">Modalidade</label>
        <input className="field" value={c.modality} onChange={(e) => set({ modality: e.target.value })} placeholder="Esteira, bike, caminhada…" />
      </div>
      <div className="grid grid-cols-2 gap-2 min-[380px]:grid-cols-3">
        <div>
          <label className="label">Duração (min)</label>
          <NumField label="Duração" value={c.durationMin} onChange={(v) => set({ durationMin: v })} />
        </div>
        <div>
          <label className="label">Velocidade</label>
          <NumField label="Velocidade" value={c.speed} onChange={(v) => set({ speed: v })} suffix="km/h" />
        </div>
        <div>
          <label className="label">Inclinação</label>
          <NumField label="Inclinação" value={c.incline} onChange={(v) => set({ incline: v })} suffix="%" />
        </div>
        <div>
          <label className="label">Distância</label>
          <NumField label="Distância" value={c.distanceKm} onChange={(v) => set({ distanceKm: v })} suffix="km" />
        </div>
        <div>
          <label className="label">Intensidade 1–10</label>
          <NumField label="Intensidade" value={c.rpe} onChange={(v) => set({ rpe: v === null ? null : Math.min(10, Math.max(1, Math.round(v))) })} decimal={false} />
        </div>
      </div>
      <button
        type="button"
        className={cn('w-full min-h-[48px] flex items-center justify-center gap-2 rounded-btn text-[15px] font-semibold tnum', sw.running ? 'bg-brand text-brand-on' : 'bg-elevated text-brand-text')}
        onClick={() => {
          if (sw.running) {
            const min = Math.max(1, Math.round(sw.elapsedSec / 60));
            sw.reset();
            onChange({ ...ex, cardio: { ...c, durationMin: min }, done: true });
          } else sw.start();
        }}
      >
        {sw.running ? (
          <>
            <Pause size={16} /> {formatDuration(sw.elapsedSec)} · parar e registrar
          </>
        ) : (
          <>
            <Play size={16} /> Iniciar cronômetro
          </>
        )}
      </button>
    </div>
  );
}

/** "18 kg × 12, 12, 11" quando a carga é igual em todas as séries; senão "18 × 12 · 20 × 10". */
function compactSets(sets: SetEntry[]): string {
  const ws = new Set(sets.map((s) => s.weight ?? 0));
  if (ws.size === 1) {
    const w = sets[0].weight;
    const reps = sets.map((s) => (s.reps ? String(s.reps) : s.durationSec ? `${s.durationSec}s` : '—')).join(', ');
    return w ? `${fmtNum(w, 2)} kg × ${reps}` : reps;
  }
  return sets.map(setText).join(' · ') + ' kg';
}
