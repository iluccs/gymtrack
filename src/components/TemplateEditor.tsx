import { ArrowDown, ArrowUp, ChevronDown, Copy, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { exerciseMissing } from '../import/parser';
import { guessEquipment, guessKind, guessMuscle, guessUnilateral } from '../import/classify';
import { WEEKDAYS_SHORT } from '../lib/dates';
import { blankTemplate } from '../lib/repo';
import type { Equipment, ExerciseKind, ExerciseTemplate, SideUnit } from '../lib/types';
import { cn, uid } from '../lib/util';
import { EQUIP_LABEL, KIND_LABEL, prescription } from './ExerciseCard';
import { Chip, NumField, Toggle } from './ui';

export interface WorkoutDraft {
  name: string;
  weekdays: number[];
  muscleGroups: string[];
  estimatedMin: number | null;
  notes: string;
  exercises: ExerciseTemplate[];
}

export function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="grid grid-cols-7 gap-1">
      {WEEKDAYS_SHORT.map((d, i) => {
        const on = value.includes(i);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== i) : [...value, i].sort())}
            className={cn('min-h-[40px] rounded-[10px] text-[12px] font-semibold', on ? 'bg-brand/15 text-brand-text' : 'bg-elevated text-muted')}
          >
            {d}
          </button>
        );
      })}
    </div>
  );
}

/** Editor dos dados de um treino (nome, dias, grupos, exercícios). */
export function WorkoutFields({ w, onChange }: { w: WorkoutDraft; onChange: (w: WorkoutDraft) => void }) {
  const [groupsText, setGroupsText] = useState(w.muscleGroups.join(', '));
  return (
    <div className="space-y-3">
      <div>
        <label className="label">Nome do treino</label>
        <input className="field" value={w.name} onChange={(e) => onChange({ ...w, name: e.target.value })} placeholder="Ex.: Treino A — Peito e tríceps" />
      </div>
      <div>
        <label className="label">Dias da semana</label>
        <WeekdayPicker value={w.weekdays} onChange={(weekdays) => onChange({ ...w, weekdays })} />
        {!w.weekdays.length && <p className="mt-1 text-[13px] text-amber-500">Sem dia definido: o treino não aparecerá automaticamente na dashboard.</p>}
      </div>
      <div className="grid grid-cols-[1fr_7rem] gap-2">
        <div>
          <label className="label">Grupos musculares</label>
          <input
            className="field"
            value={groupsText}
            onChange={(e) => {
              setGroupsText(e.target.value);
              onChange({ ...w, muscleGroups: e.target.value.split(/[,;/]/).map((s) => s.trim()).filter(Boolean) });
            }}
            placeholder="Peito, Tríceps"
          />
        </div>
        <div>
          <label className="label">Tempo (min)</label>
          <NumField label="Tempo estimado" value={w.estimatedMin} onChange={(v) => onChange({ ...w, estimatedMin: v })} decimal={false} placeholder="auto" />
        </div>
      </div>
      <div>
        <label className="label">Observações</label>
        <textarea className="field text-[15px]" rows={2} value={w.notes} onChange={(e) => onChange({ ...w, notes: e.target.value })} />
      </div>
      <ExerciseListEditor list={w.exercises} onChange={(exercises) => onChange({ ...w, exercises })} groups={w.muscleGroups} />
    </div>
  );
}

export function ExerciseListEditor({ list, onChange, groups }: { list: ExerciseTemplate[]; onChange: (l: ExerciseTemplate[]) => void; groups: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const l = [...list];
    [l[i], l[j]] = [l[j], l[i]];
    onChange(l);
  };
  return (
    <div>
      <div className="label">Exercícios ({list.length})</div>
      <div className="space-y-2">
        {list.map((e, i) => {
          const missing = exerciseMissing(e);
          return (
            <div key={e.id} className={cn('rounded-btn border bg-surface', missing.length ? 'border-amber-500/50' : 'border-line')}>
              <div className="flex items-center gap-2 p-2.5" onClick={() => setOpen(open === e.id ? null : e.id)}>
                <div className="flex flex-col">
                  <button className="p-1 text-muted disabled:opacity-20" disabled={i === 0} aria-label="Subir" onClick={(ev) => { ev.stopPropagation(); move(i, -1); }}>
                    <ArrowUp size={14} />
                  </button>
                  <button className="p-1 text-muted disabled:opacity-20" disabled={i === list.length - 1} aria-label="Descer" onClick={(ev) => { ev.stopPropagation(); move(i, 1); }}>
                    <ArrowDown size={14} />
                  </button>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] font-semibold truncate">{e.name || <span className="text-amber-500">Sem nome</span>}</div>
                  <div className="text-[13px] text-muted">
                    {prescription(e)}
                    {e.repsSuggested && !e.durationSec ? ` (sug. ${e.repsSuggested})` : ''} · {KIND_LABEL[e.kind]}
                    {e.restSec ? ` · descanso ${e.restSec}s` : ''}
                  </div>
                  {missing.length > 0 && (
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-500">
                      <TriangleAlert size={12} /> Preencher: {missing.join(', ')}
                    </div>
                  )}
                </div>
                <ChevronDown size={18} className={cn('text-muted transition-transform', open === e.id && 'rotate-180')} />
              </div>
              {open === e.id && (
                <div className="border-t border-line p-2.5">
                  <ExerciseFields e={e} onChange={(x) => onChange(list.map((y, j) => (j === i ? x : y)))} />
                  <div className="mt-2 flex justify-between">
                    <button className="flex items-center gap-1 text-[13px] font-semibold text-muted py-2" onClick={() => onChange([...list.slice(0, i + 1), { ...e, id: uid() }, ...list.slice(i + 1)])}>
                      <Copy size={13} /> Duplicar
                    </button>
                    <button className="flex items-center gap-1 text-[13px] font-semibold text-danger py-2" onClick={() => onChange(list.filter((_, j) => j !== i))}>
                      <Trash2 size={13} /> Remover
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button
        className="mt-2 w-full flex items-center justify-center gap-2 rounded-btn border border-dashed border-line py-2.5 text-[15px] font-semibold text-muted"
        onClick={() => {
          const t = blankTemplate({ muscleGroup: groups[0] ?? '' });
          onChange([...list, t]);
          setOpen(t.id);
        }}
      >
        <Plus size={15} /> Adicionar exercício
      </button>
    </div>
  );
}

export function ExerciseFields({ e, onChange }: { e: ExerciseTemplate; onChange: (e: ExerciseTemplate) => void }) {
  const set = (p: Partial<ExerciseTemplate>) => onChange({ ...e, ...p });
  return (
    <div className="space-y-2.5">
      <div>
        <label className="label">Nome</label>
        <input
          className="field"
          aria-label="Nome do exercício"
          value={e.name}
          onChange={(ev) => set({ name: ev.target.value })}
          onBlur={() => {
            if (!e.name) return;
            // sugere classificação apenas se ainda estiver no padrão
            if (e.equipment === 'other') {
              const eq = guessEquipment(e.name);
              const kind = e.kind === 'strength' ? guessKind(e.name) : e.kind;
              set({ equipment: eq, kind, unilateral: e.unilateral || guessUnilateral(e.name), loadMode: eq === 'dumbbell' ? 'per_side' : e.loadMode, muscleGroup: e.muscleGroup || guessMuscle(e.name, kind) });
            }
          }}
        />
      </div>
      <div>
        <div className="label">Tipo</div>
        <div className="flex flex-wrap gap-1.5">
          {(['strength', 'abs', 'core', 'cardio'] as ExerciseKind[]).map((k) => (
            <Chip key={k} active={e.kind === k} onClick={() => set({ kind: k })}>
              {KIND_LABEL[k]}
            </Chip>
          ))}
        </div>
      </div>
      {e.kind !== 'cardio' && (
        <div>
          <div className="label">Equipamento</div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(EQUIP_LABEL) as Equipment[]).map((k) => (
              <Chip key={k} active={e.equipment === k} onClick={() => set({ equipment: k, loadMode: k === 'dumbbell' ? 'per_side' : e.loadMode })}>
                {EQUIP_LABEL[k]}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {e.kind !== 'cardio' && (
        <div className="grid grid-cols-4 gap-2">
          <div>
            <label className="label">Séries</label>
            <NumField label="Séries" value={e.sets} onChange={(v) => set({ sets: v === null ? null : Math.round(v) })} decimal={false} />
          </div>
          <div>
            <label className="label">Reps mín.</label>
            <NumField label="Reps mínimas" value={e.repsMin} onChange={(v) => set({ repsMin: v === null ? null : Math.round(v), repsMax: e.repsMax === null || (v !== null && e.repsMax < v) ? (v === null ? null : Math.round(v)) : e.repsMax })} decimal={false} />
          </div>
          <div>
            <label className="label">Reps máx.</label>
            <NumField label="Reps máximas" value={e.repsMax} onChange={(v) => set({ repsMax: v === null ? null : Math.round(v) })} decimal={false} />
          </div>
          <div>
            <label className="label">Sugeridas</label>
            <NumField label="Reps sugeridas" value={e.repsSuggested ?? null} onChange={(v) => set({ repsSuggested: v === null ? null : Math.round(v) })} decimal={false} placeholder={e.repsMax ? String(e.repsMax) : '—'} />
          </div>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="label">{e.kind === 'cardio' ? 'Duração (min)' : 'Tempo (s)'}</label>
          {e.kind === 'cardio' ? (
            <NumField label="Duração em minutos" value={e.durationSec ? Math.round(e.durationSec / 60) : null} onChange={(v) => set({ durationSec: v === null ? null : Math.round(v * 60) })} decimal={false} />
          ) : (
            <NumField label="Tempo por série" value={e.durationSec} onChange={(v) => set({ durationSec: v === null ? null : Math.round(v) })} decimal={false} placeholder="—" />
          )}
        </div>
        <div>
          <label className="label">{e.kind === 'cardio' ? 'Até (min)' : 'Tempo máx. (s)'}</label>
          {e.kind === 'cardio' ? (
            <NumField label="Duração máxima em minutos" value={e.durationMaxSec ? Math.round(e.durationMaxSec / 60) : null} onChange={(v) => set({ durationMaxSec: v === null ? null : Math.round(v * 60) })} decimal={false} placeholder="—" />
          ) : (
            <NumField label="Tempo máximo por série" value={e.durationMaxSec ?? null} onChange={(v) => set({ durationMaxSec: v === null ? null : Math.round(v) })} decimal={false} placeholder="—" />
          )}
        </div>
        <div>
          <label className="label">Descanso (s)</label>
          <NumField label="Descanso" value={e.restSec} onChange={(v) => set({ restSec: v === null ? null : Math.round(v) })} decimal={false} placeholder="padrão" />
        </div>
      </div>
      <div>
        <label className="label">Grupo</label>
        <input className="field px-2" value={e.muscleGroup} onChange={(ev) => set({ muscleGroup: ev.target.value })} />
      </div>
      {e.kind !== 'cardio' && (
        <>
          <Toggle checked={e.unilateral} onChange={(v) => set({ unilateral: v, sideUnit: v ? e.sideUnit ?? null : null })} label="Exercício unilateral" />
          {e.unilateral && (
            <div>
              <div className="label">Repetições/tempo contados</div>
              <div className="flex flex-wrap gap-1.5">
                {([null, 'lado', 'perna', 'braço'] as (SideUnit | null)[]).map((u) => (
                  <Chip key={u ?? 'total'} active={(e.sideUnit ?? null) === u} onClick={() => set({ sideUnit: u })}>
                    {u ? `Por ${u}` : 'No total'}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          <Toggle
            checked={e.loadMode === 'per_side'}
            onChange={(v) => set({ loadMode: v ? 'per_side' : 'total' })}
            label="Carga por lado / por halter"
            hint={e.loadMode === 'per_side' ? 'Registre o peso de cada halter (ou de cada lado).' : 'Registre o peso total.'}
          />
        </>
      )}
      <div>
        <label className="label">Observações</label>
        <input className="field text-[15px]" value={e.notes} onChange={(ev) => set({ notes: ev.target.value })} />
      </div>
    </div>
  );
}
