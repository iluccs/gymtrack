import { Plus } from 'lucide-react';
import { useState } from 'react';
import { guessEquipment, guessKind, guessMuscle, guessUnilateral } from '../import/classify';
import { blankTemplate, exerciseHistory, templateToSessionExercise } from '../lib/repo';
import type { ExerciseKind, Session, SessionExercise, Settings } from '../lib/types';
import { ExerciseBody, ExerciseRow, KIND_LABEL, useExerciseLog } from './ExerciseCard';
import { ExerciseHistorySheet } from './ExerciseHistorySheet';
import { ExerciseScreen } from './ExerciseScreen';
import { Button, NumField, Segmented, Sheet, confirmDialog } from './ui';
import { cn } from '../lib/util';

/**
 * Lista numerada dos exercícios de uma sessão. Cada alteração é gravada na hora.
 * mode="screen": tocar abre a tela de execução (Hoje).
 * mode="inline": tocar expande o exercício na própria lista (edição no Histórico).
 */
export function SessionView({
  session,
  onChange,
  settings,
  mode = 'inline',
  openIndex,
  onOpenIndex,
  onFinish,
  title,
}: {
  title?: string;
  session: Session;
  onChange: (s: Session) => void;
  settings: Settings;
  mode?: 'screen' | 'inline';
  openIndex?: number | null;
  onOpenIndex?: (i: number | null) => void;
  onFinish?: () => void;
}) {
  const [localOpen, setLocalOpen] = useState<number | null>(null);
  const open = openIndex !== undefined ? openIndex : localOpen;
  const setOpen = onOpenIndex ?? setLocalOpen;
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [hideDone, setHideDone] = useState(false);
  const nextIdx = session.exercises.findIndex((e) => !e.done);
  const doneCount = session.exercises.filter((e) => e.done).length;

  const setEx = (i: number, ex: SessionExercise) => onChange({ ...session, exercises: session.exercises.map((e, j) => (j === i ? ex : e)) });

  /** No modo em linha, ao concluir abre o próximo pendente (preferência "Recolher ao concluir"). */
  const onCompletedInline = (i: number) => {
    if (!settings.collapseOnComplete) return;
    const n = session.exercises.findIndex((e, j) => j > i && !e.done);
    const t = n >= 0 ? n : session.exercises.findIndex((e, j) => j !== i && !e.done);
    setOpen(t >= 0 ? t : null);
  };

  const remove = async (i: number) => {
    const ex = session.exercises[i];
    if (!(await confirmDialog({ title: `Remover "${ex.name}" desta sessão?`, message: 'A ficha não é alterada; só o registro desta sessão.', confirmLabel: 'Remover', danger: true }))) return;
    const exercises = session.exercises.filter((_, j) => j !== i);
    onChange({ ...session, exercises });
    if (open !== null) setOpen(exercises.length ? Math.min(open, exercises.length - 1) : null);
  };

  return (
    <div>
      {(title || (doneCount > 0 && doneCount < session.exercises.length)) && (
        <div className={cn('flex items-center justify-between gap-2 px-1 pb-1', title && 'mt-7')}>
          {title ? <h2 className="font-display text-[17px] font-semibold">{title}</h2> : <span />}
          {doneCount > 0 && doneCount < session.exercises.length && (
            <button type="button" className="min-h-[44px] text-footnote font-medium text-muted" onClick={() => setHideDone(!hideDone)} aria-pressed={hideDone}>
              {hideDone ? `Mostrar concluídos (${doneCount})` : 'Ocultar concluídos'}
            </button>
          )}
        </div>
      )}
      {session.exercises.length > 0 ? (
        <div className="group-list">
          {session.exercises.map((ex, i) =>
            hideDone && ex.done ? null : mode === 'inline' ? (
              <InlineExercise
                key={ex.id}
                ex={ex}
                index={i}
                next={i === nextIdx}
                session={session}
                settings={settings}
                expanded={open === i}
                onToggle={() => setOpen(open === i ? null : i)}
                onChange={(e) => setEx(i, e)}
                onCompleted={() => onCompletedInline(i)}
                onRemove={() => remove(i)}
                onShowHistory={setHistoryOf}
              />
            ) : (
              <ExerciseRow
                key={ex.id}
                ex={ex}
                index={i}
                next={i === nextIdx && session.status !== 'completed'}
                sessionId={session.id}
                sessionDate={session.date}
                settings={settings}
                onOpen={() => setOpen(i)}
                onChange={(e) => setEx(i, e)}
              />
            ),
          )}
        </div>
      ) : (
        <p className="text-[15px] text-muted text-center py-6">Nenhum exercício nesta sessão.</p>
      )}
      <button type="button" className="mt-1 flex w-full min-h-[48px] items-center justify-center gap-2 text-[15px] font-semibold text-brand-text" onClick={() => setAdding(true)}>
        <Plus size={18} /> Adicionar exercício
      </button>

      {mode === 'screen' && open !== null && session.exercises.length > 0 && (
        <ExerciseScreen
          session={session}
          index={Math.min(open, session.exercises.length - 1)}
          onIndex={(i) => setOpen(i)}
          onClose={() => setOpen(null)}
          onChange={onChange}
          onFinish={onFinish}
          onRemove={remove}
          onShowHistory={setHistoryOf}
          settings={settings}
        />
      )}

      <AddExerciseSheet
        open={adding}
        onClose={() => setAdding(false)}
        onAdd={(ex) => {
          onChange({ ...session, exercises: [...session.exercises, ex] });
          setOpen(session.exercises.length);
          setAdding(false);
        }}
      />
      <ExerciseHistorySheet name={historyOf} onClose={() => setHistoryOf(null)} />
    </div>
  );
}

function InlineExercise({
  ex,
  index,
  next,
  session,
  settings,
  expanded,
  onToggle,
  onChange,
  onCompleted,
  onRemove,
  onShowHistory,
}: {
  ex: SessionExercise;
  index: number;
  next: boolean;
  session: Session;
  settings: Settings;
  expanded: boolean;
  onToggle: () => void;
  onChange: (ex: SessionExercise) => void;
  onCompleted: () => void;
  onRemove: () => void;
  onShowHistory: (n: string) => void;
}) {
  const inlineSettings = { ...settings };
  const log = useExerciseLog({ ex, sessionId: session.id, sessionDate: session.date, settings: inlineSettings, onChange, onCompleted });
  return (
    <ExerciseRow
      ex={ex}
      index={index}
      next={next && session.status !== 'completed'}
      sessionId={session.id}
      sessionDate={session.date}
      settings={settings}
      onOpen={onToggle}
      onChange={onChange}
      onCompleted={onCompleted}
      expanded={expanded}
    >
      {expanded && (
        <div className="px-4 pb-4 animate-fade">
          <ExerciseBody ex={ex} log={log} />
          <div className="mt-2 flex justify-between">
            <button type="button" className="min-h-[44px] text-[14px] font-semibold text-muted" onClick={() => onShowHistory(ex.name)}>
              Histórico do exercício
            </button>
            <button type="button" className="min-h-[44px] text-[14px] font-semibold text-danger" onClick={onRemove}>
              Remover da sessão
            </button>
          </div>
        </div>
      )}
    </ExerciseRow>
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
      <label className="label" htmlFor="add-ex-name">
        Nome
      </label>
      <input id="add-ex-name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Supino inclinado" autoFocus />
      <div className="label mt-4">Tipo</div>
      <Segmented label="Tipo de exercício" value={k} onChange={setKind} options={(['strength', 'abs', 'core', 'cardio'] as ExerciseKind[]).map((x) => ({ value: x, label: KIND_LABEL[x] }))} />
      {k !== 'cardio' && (
        <div className="grid grid-cols-2 gap-2 mt-4">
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
      <p className="mt-4 text-[13px] text-muted">Vale só para esta sessão. Para mudar a ficha, use a aba Treinos.</p>
    </Sheet>
  );
}
