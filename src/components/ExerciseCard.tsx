import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, History, Minus, Pause, Play, Plus, Sparkles, Trash2, Trophy } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { formatDuration, formatShort } from '../lib/dates';
import { prescription, restText, suggestedReps, suggestionText } from '../lib/prescription';
import { bestOf, exerciseHistory, newSet, progressionHint, recomputeExercise } from '../lib/repo';
import { beep, restTimer, useStopwatch } from '../lib/timer';
import type { Difficulty, SessionExercise, SetEntry, Settings } from '../lib/types';
import { cn, fmtNum } from '../lib/util';
import { CheckBox, NumField } from './ui';

export const KIND_LABEL: Record<string, string> = { strength: 'Musculação', abs: 'Abdominal', core: 'Core', cardio: 'Aeróbico' };
export const EQUIP_LABEL: Record<string, string> = { barbell: 'Barra', dumbbell: 'Halteres', machine: 'Máquina', cable: 'Polia/cabo', bodyweight: 'Peso corporal', other: 'Outro' };
const DIFF: { v: Difficulty; l: string }[] = [
  { v: 'facil', l: 'Fácil' },
  { v: 'moderado', l: 'Moderado' },
  { v: 'dificil', l: 'Difícil' },
  { v: 'muito_dificil', l: 'Muito difícil' },
];

export { prescription };

function setLine(s: SetEntry, perSide: boolean): string {
  const w = s.weight ? `${fmtNum(s.weight, 2)}${perSide ? '/lado' : ''} kg` : '';
  const r = s.reps ? `${s.reps}` : s.durationSec ? `${s.durationSec}s` : '';
  return [w, r].filter(Boolean).join(' × ') || '✓';
}

function isTimeMode(ex: SessionExercise) {
  return !!ex.durationSec && !ex.repsMin;
}

export function ExerciseCard({
  ex,
  sessionId,
  sessionDate,
  expanded,
  onToggle,
  onChange,
  onCompleted,
  onRemove,
  onShowHistory,
  settings,
}: {
  ex: SessionExercise;
  sessionId: string;
  sessionDate: string;
  expanded: boolean;
  onToggle: () => void;
  onChange: (ex: SessionExercise) => void;
  onCompleted: () => void;
  onRemove: () => void;
  onShowHistory: (name: string) => void;
  settings: Settings;
}) {
  const history = useLiveQuery(() => exerciseHistory(ex.name, { excludeSessionId: sessionId, beforeDate: sessionDate }), [ex.name, sessionId, sessionDate]) ?? [];
  const last = history[0]?.ex ?? null;
  const best = bestOf(history);
  const hint = progressionHint(ex, last);
  const perSide = ex.loadMode === 'per_side';
  const timeMode = isTimeMode(ex);
  const lastTop = last?.sets_log.filter((s) => s.done).reduce<SetEntry | null>((a, b) => ((b.weight ?? 0) >= (a?.weight ?? 0) ? b : a), null);

  const update = (next: SessionExercise) => {
    const r = recomputeExercise(next);
    onChange(r);
    if (r.done && !ex.done) onCompleted();
  };

  /** Editar carga/reps/tempo ou marcar a série confirma os valores: deixam de ser "sugeridos". */
  const setSet = (i: number, patch: Partial<SetEntry>) => {
    const sets_log = ex.sets_log.map((s, j) => (j === i ? { ...s, ...patch, prefilled: false } : s));
    update({ ...ex, sets_log });
  };

  const toggleSet = (i: number, v: boolean) => {
    setSet(i, { done: v, doneAt: v ? Date.now() : undefined });
    if (v && settings.autoStartTimer) restTimer.start(ex.restSec ?? settings.defaultRestSec, ex.name);
  };

  const toggleExercise = (v: boolean) => {
    if (v) {
      onChange({ ...ex, manualDone: true, done: true });
      onCompleted();
    } else {
      onChange({ ...ex, manualDone: false, done: false, sets_log: ex.sets_log.map((s) => ({ ...s, done: false, doneAt: undefined })) });
    }
  };

  const doneCount = ex.sets_log.filter((s) => s.done).length;
  const rx = prescription(ex);
  const sug = suggestionText(ex);
  const rest = restText(ex);
  const repsPlaceholder = suggestedReps(ex);
  const anySuggested = ex.sets_log.some((s) => s.prefilled && !s.done);

  return (
    <div className={cn('rounded-2xl border transition-colors', ex.done ? 'bg-brand/[0.07] border-brand/30' : 'bg-ink-900 border-ink-700/60')} data-testid="exercise-card">
      <div className="flex items-center gap-3 p-3 cursor-pointer select-none" onClick={onToggle}>
        <CheckBox checked={ex.done} onChange={toggleExercise} label={`Concluir ${ex.name}`} />
        <div className="flex-1 min-w-0">
          <div className={cn('font-semibold leading-tight', ex.done && 'text-ink-400 line-through decoration-ink-400/50')}>{ex.name}</div>
          <div className="mt-0.5 text-[13px] font-medium leading-snug text-ink-100/80" data-testid="exercise-prescription">
            {rx}
            {sug && <span className="font-normal text-ink-400"> · {sug}</span>}
          </div>
          {rest && (
            <div className="text-xs text-ink-400" data-testid="exercise-rest">
              {rest}
            </div>
          )}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-400">
            {ex.kind !== 'cardio' && lastTop?.weight ? (
              <span>
                Última: {fmtNum(lastTop.weight, 2)} kg{perSide ? '/lado' : ''}
                {lastTop.reps ? ` × ${lastTop.reps}` : ''}
              </span>
            ) : ex.kind !== 'cardio' && last ? (
              <span>Última: {setLine(last.sets_log.find((s) => s.done)!, perSide)}</span>
            ) : null}
            {ex.kind === 'cardio' && last?.cardio?.durationMin ? <span>Última: {last.cardio.durationMin} min</span> : null}
            {ex.kind !== 'cardio' && ex.sets_log.length > 0 && (
              <span className={cn(doneCount === ex.sets_log.length ? 'text-brand' : '')}>
                {doneCount}/{ex.sets_log.length} séries
              </span>
            )}
            {ex.manualDone && doneCount < ex.sets_log.length && <span className="text-brand">concluído manualmente</span>}
          </div>
        </div>
        <ChevronDown size={20} className={cn('text-ink-400 transition-transform shrink-0', expanded && 'rotate-180')} />
      </div>

      {expanded && (
        <div className="px-3 pb-3 animate-slideup">
          <div className="flex flex-wrap gap-1.5 mb-3 text-[11px]">
            <span className="rounded-full bg-ink-800 px-2 py-0.5 text-ink-400">{KIND_LABEL[ex.kind]}</span>
            {ex.kind === 'strength' && <span className="rounded-full bg-ink-800 px-2 py-0.5 text-ink-400">{EQUIP_LABEL[ex.equipment]}</span>}
            {ex.unilateral && <span className="rounded-full bg-ink-800 px-2 py-0.5 text-ink-400">{ex.sideUnit ? `Unilateral · por ${ex.sideUnit}` : 'Unilateral'}</span>}
            {perSide && <span className="rounded-full bg-ink-800 px-2 py-0.5 text-ink-400">Carga por lado</span>}
            {ex.muscleGroup && <span className="rounded-full bg-ink-800 px-2 py-0.5 text-ink-400">{ex.muscleGroup}</span>}
          </div>
          {ex.notes && <p className="mb-3 text-xs text-ink-400 italic">{ex.notes}</p>}

          {ex.kind === 'cardio' ? (
            <CardioBlock ex={ex} onChange={update} />
          ) : (
            <>
              <div className={cn('grid gap-2 text-[11px] font-semibold uppercase text-ink-400 px-1 mb-1', gridCols(ex))}>
                <span>Série</span>
                <span className="text-center">{ex.kind === 'strength' ? `Kg${perSide ? '/lado' : ''}` : 'Carga+'}</span>
                <span className="text-center">
                  {timeMode ? 'Seg' : 'Reps'}
                  {ex.sideUnit ? <span className="normal-case font-normal">/{ex.sideUnit}</span> : null}
                </span>
                {ex.kind === 'strength' && <span className="text-center">RIR</span>}
                <span className="text-center">✓</span>
              </div>
              <div className="space-y-2">
                {ex.sets_log.map((s, i) => (
                  <div key={s.id} className={cn('grid gap-2 items-center', gridCols(ex))} data-testid="set-row">
                    <span className={cn('grid place-items-center w-8 h-8 rounded-lg text-sm font-bold', s.done ? 'bg-brand text-black' : 'bg-ink-800 text-ink-400')}>
                      {s.isPR ? <Trophy size={14} /> : i + 1}
                    </span>
                    <NumField label={`Carga série ${i + 1}`} value={s.weight} muted={!!s.prefilled && !s.done} onChange={(v) => setSet(i, { weight: v })} placeholder={ex.equipment === 'bodyweight' || ex.kind !== 'strength' ? 'PC' : 'kg'} />
                    {timeMode ? (
                      <TimedField value={s.durationSec} muted={!!s.prefilled && !s.done} target={ex.durationSec ?? 30} onChange={(v) => setSet(i, { durationSec: v })} onFinish={(sec) => {
                        setSet(i, { durationSec: sec, done: true, doneAt: Date.now() });
                        if (settings.autoStartTimer) restTimer.start(ex.restSec ?? settings.defaultRestSec, ex.name);
                      }} />
                    ) : (
                      <NumField label={`Repetições série ${i + 1}`} value={s.reps} onChange={(v) => setSet(i, { reps: v === null ? null : Math.round(v) })} decimal={false} muted={!!s.prefilled && !s.done} placeholder={repsPlaceholder ? String(repsPlaceholder) : 'reps'} />
                    )}
                    {ex.kind === 'strength' && <NumField label={`RIR série ${i + 1}`} value={s.rir} onChange={(v) => setSet(i, { rir: v === null ? null : Math.round(v) })} decimal={false} placeholder="–" />}
                    <div className="grid place-items-center">
                      <CheckBox size="md" checked={s.done} onChange={(v) => toggleSet(i, v)} label={`Concluir série ${i + 1}`} />
                    </div>
                  </div>
                ))}
              </div>
              {anySuggested && (
                <p className="mt-1.5 px-1 text-[11px] text-ink-400" data-testid="suggested-hint">
                  Valores em cinza são sugestões{ex.sets_log.some((s) => s.prefilled && s.weight !== null) ? ' (última sessão / ficha)' : ' da ficha'}. Ajuste se precisar e marque ✓ ao concluir — só séries marcadas contam como realizadas.
                </p>
              )}
              <div className="mt-2 flex gap-2">
                <button
                  className="flex-1 flex items-center justify-center gap-1 rounded-xl bg-ink-800 border border-ink-700 py-2 text-xs font-semibold text-ink-400"
                  onClick={() => update({ ...ex, sets_log: [...ex.sets_log, newSet(ex.sets_log[ex.sets_log.length - 1])] })}
                >
                  <Plus size={14} /> Série
                </button>
                <button
                  className="flex-1 flex items-center justify-center gap-1 rounded-xl bg-ink-800 border border-ink-700 py-2 text-xs font-semibold text-ink-400 disabled:opacity-40"
                  disabled={ex.sets_log.length <= 1}
                  onClick={() => update({ ...ex, sets_log: ex.sets_log.slice(0, -1) })}
                >
                  <Minus size={14} /> Série
                </button>
              </div>
            </>
          )}

          {hint && (
            <div className="mt-3 flex gap-2 rounded-xl bg-brand/10 border border-brand/20 p-2.5 text-xs">
              <Sparkles size={16} className="text-brand shrink-0" />
              <span>{hint}</span>
            </div>
          )}

          <div className="mt-3">
            <div className="label">Dificuldade percebida</div>
            <div className="flex flex-wrap gap-1.5">
              {DIFF.map((d) => (
                <button
                  key={d.v}
                  onClick={() => onChange({ ...ex, difficulty: ex.difficulty === d.v ? null : d.v })}
                  className={cn('rounded-full px-3 py-1.5 text-xs font-semibold border', ex.difficulty === d.v ? 'bg-brand text-black border-brand' : 'bg-ink-800 border-ink-700 text-ink-400')}
                >
                  {d.l}
                </button>
              ))}
            </div>
          </div>
          <textarea
            className="field mt-3 text-sm min-h-[44px]"
            rows={1}
            placeholder="Observações"
            value={ex.logNotes}
            onChange={(e) => onChange({ ...ex, logNotes: e.target.value })}
          />

          {(last || best.maxWeight || best.maxReps) && (
            <div className="mt-3 rounded-xl bg-ink-800/60 p-2.5 text-xs space-y-1">
              {last && (
                <div className="flex justify-between gap-2">
                  <span className="text-ink-400">Anterior ({formatShort(history[0].date)})</span>
                  <span className="text-right">{ex.kind === 'cardio' ? `${last.cardio?.durationMin ?? '—'} min` : last.sets_log.filter((s) => s.done).map((s) => setLine(s, perSide)).join(' · ')}</span>
                </div>
              )}
              {best.maxWeight !== null && (
                <div className="flex justify-between">
                  <span className="text-ink-400">Melhor carga</span>
                  <span>
                    {fmtNum(best.maxWeight, 2)} kg{perSide ? '/lado' : ''} × {best.maxWeightReps ?? '—'}
                  </span>
                </div>
              )}
              {best.maxWeight === null && best.maxReps !== null && (
                <div className="flex justify-between">
                  <span className="text-ink-400">Mais repetições</span>
                  <span>{best.maxReps}</span>
                </div>
              )}
            </div>
          )}

          <div className="mt-3 flex justify-between">
            <button className="flex items-center gap-1.5 text-xs font-semibold text-ink-400 py-2" onClick={() => onShowHistory(ex.name)}>
              <History size={14} /> Histórico do exercício
            </button>
            <button className="flex items-center gap-1.5 text-xs font-semibold text-red-500/80 py-2" onClick={onRemove}>
              <Trash2 size={14} /> Remover hoje
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function gridCols(ex: SessionExercise) {
  return ex.kind === 'strength' ? 'grid-cols-[2rem_1fr_1fr_0.7fr_2.5rem]' : 'grid-cols-[2rem_1fr_1fr_2.5rem]';
}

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
        className="rounded-xl bg-brand text-black py-2.5 font-bold tabular-nums flex items-center justify-center gap-1"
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
    <div className="flex gap-1">
      <NumField className="flex-1" label="Segundos" value={value} muted={muted} onChange={onChange} decimal={false} placeholder={String(target)} />
      <button
        className="grid place-items-center w-9 rounded-xl bg-ink-800 border border-ink-700 text-brand"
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
    <div className="space-y-2">
      <div>
        <label className="label">Modalidade</label>
        <input className="field" value={c.modality} onChange={(e) => set({ modality: e.target.value })} placeholder="Esteira, bike, caminhada…" />
      </div>
      <div className="grid grid-cols-3 gap-2">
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
        <div className="col-span-2">
          <label className="label">Intensidade (1–10)</label>
          <NumField label="Intensidade" value={c.rpe} onChange={(v) => set({ rpe: v === null ? null : Math.min(10, Math.max(1, Math.round(v))) })} decimal={false} />
        </div>
      </div>
      <button
        className={cn('w-full flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold', sw.running ? 'bg-brand text-black' : 'bg-ink-800 border border-ink-700 text-brand')}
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
            <Pause size={16} /> {formatDuration(sw.elapsedSec)} — parar e registrar
          </>
        ) : (
          <>
            <Play size={16} /> Cronômetro
          </>
        )}
      </button>
    </div>
  );
}
