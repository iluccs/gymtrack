import { Plus } from 'lucide-react';
import { useState } from 'react';
import { exerciseHistory, blankTemplate, templateToSessionExercise } from '../lib/repo';
import type { ExerciseKind, Session, SessionExercise, Settings } from '../lib/types';
import { guessEquipment, guessKind, guessMuscle, guessUnilateral } from '../import/classify';
import { ExerciseCard, KIND_LABEL } from './ExerciseCard';
import { ExerciseHistorySheet } from './ExerciseHistorySheet';
import { Button, Chip, NumField, Sheet, confirmDialog } from './ui';

/** Lista de exercícios de uma sessão (checklist + registro de séries). Cada alteração é gravada na hora. */
export function SessionView({ session, onChange, settings }: { session: Session; onChange: (s: Session) => void; settings: Settings }) {
  const firstPending = session.exercises.find((e) => !e.done)?.id ?? null;
  const [expanded, setExpanded] = useState<string | null>(null);
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const setEx = (i: number, ex: SessionExercise) => {
    const exercises = session.exercises.map((e, j) => (j === i ? ex : e));
    onChange({ ...session, exercises });
  };

  const onCompleted = (i: number) => {
    if (!settings.collapseOnComplete) return;
    const next = session.exercises.find((e, j) => j > i && !e.done) ?? session.exercises.find((e, j) => j !== i && !e.done);
    setExpanded(next ? next.id : null);
  };

  return (
    <div className="space-y-2.5">
      {session.exercises.map((ex, i) => (
        <ExerciseCard
          key={ex.id}
          ex={ex}
          sessionId={session.id}
          sessionDate={session.date}
          expanded={expanded === ex.id}
          onToggle={() => setExpanded(expanded === ex.id ? null : ex.id)}
          onChange={(e) => setEx(i, e)}
          onCompleted={() => onCompleted(i)}
          onShowHistory={setHistoryOf}
          onRemove={async () => {
            if (await confirmDialog({ title: `Remover "${ex.name}" desta sessão?`, message: 'A ficha não é alterada; só o registro de hoje.', confirmLabel: 'Remover', danger: true }))
              onChange({ ...session, exercises: session.exercises.filter((_, j) => j !== i) });
          }}
          settings={settings}
        />
      ))}
      {firstPending === null && session.exercises.length === 0 && <p className="text-sm text-ink-400 text-center py-4">Nenhum exercício nesta sessão.</p>}
      <button className="w-full flex items-center justify-center gap-2 rounded-2xl border border-dashed border-ink-700 py-3 text-sm font-semibold text-ink-400" onClick={() => setAdding(true)}>
        <Plus size={16} /> Adicionar exercício
      </button>
      <AddExerciseSheet
        open={adding}
        onClose={() => setAdding(false)}
        onAdd={async (ex) => {
          onChange({ ...session, exercises: [...session.exercises, ex] });
          setExpanded(ex.id);
          setAdding(false);
        }}
      />
      <ExerciseHistorySheet name={historyOf} onClose={() => setHistoryOf(null)} />
    </div>
  );
}

function AddExerciseSheet({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (ex: SessionExercise) => void }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ExerciseKind | null>(null);
  const [sets, setSets] = useState<number | null>(3);
  const [reps, setReps] = useState<number | null>(10);
  const k = kind ?? guessKind(name);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Adicionar exercício"
      footer={
        <Button
          variant="primary"
          className="w-full"
          disabled={!name.trim()}
          onClick={async () => {
            const t = blankTemplate({
              name: name.trim(),
              kind: k,
              equipment: guessEquipment(name),
              unilateral: guessUnilateral(name),
              loadMode: guessEquipment(name) === 'dumbbell' ? 'per_side' : 'total',
              muscleGroup: guessMuscle(name, k),
              sets: k === 'cardio' ? null : sets,
              repsMin: k === 'cardio' ? null : reps,
              repsMax: k === 'cardio' ? null : reps,
            });
            const hist = await exerciseHistory(t.name);
            onAdd(templateToSessionExercise(t, hist[0]?.ex ?? null));
            setName('');
            setKind(null);
          }}
        >
          Adicionar
        </Button>
      }
    >
      <label className="label">Nome</label>
      <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Supino inclinado" autoFocus />
      <div className="label mt-3">Tipo</div>
      <div className="flex flex-wrap gap-1.5">
        {(['strength', 'abs', 'core', 'cardio'] as ExerciseKind[]).map((x) => (
          <Chip key={x} active={k === x} onClick={() => setKind(x)}>
            {KIND_LABEL[x]}
          </Chip>
        ))}
      </div>
      {k !== 'cardio' && (
        <div className="grid grid-cols-2 gap-2 mt-3">
          <div>
            <label className="label">Séries</label>
            <NumField label="Séries" value={sets} onChange={setSets} decimal={false} />
          </div>
          <div>
            <label className="label">Repetições</label>
            <NumField label="Repetições" value={reps} onChange={setReps} decimal={false} />
          </div>
        </div>
      )}
      <p className="mt-3 text-xs text-ink-400">Vale só para esta sessão. Para mudar a ficha, use a aba Treinos.</p>
    </Sheet>
  );
}
