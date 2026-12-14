import { ChevronLeft, ChevronRight, History, Minus, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { restText, suggestionText } from '../lib/prescription';
import { useRestTimer } from '../lib/timer';
import type { Session, SessionExercise, Settings } from '../lib/types';
import { setExecuting } from '../lib/uiState';
import { cn } from '../lib/util';
import { EQUIP_LABEL, ExerciseBody, KIND_LABEL, pad2, prescription, useExerciseLog } from './ExerciseCard';
import { ActionMenu, Button, IconButton, SegmentBar, confirmDialog, type SegState } from './ui';

/**
 * Tela de execução de um exercício (quase tela cheia, sobre a navegação).
 * O estado vive na sessão (IndexedDB); fechar e reabrir não perde nada.
 */
export function ExerciseScreen({
  session,
  index,
  onIndex,
  onClose,
  onChange,
  onFinish,
  onRemove,
  onShowHistory,
  settings,
}: {
  session: Session;
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onChange: (s: Session) => void;
  onFinish?: () => void;
  onRemove: (i: number) => void;
  onShowHistory: (name: string) => void;
  settings: Settings;
}) {
  const ex = session.exercises[Math.max(0, Math.min(index, session.exercises.length - 1))];
  const total = session.exercises.length;
  const timer = useRestTimer();
  const [menu, setMenu] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setExecuting(true);
    return () => setExecuting(false);
  }, []);
  // Ao trocar de exercício: volta ao topo e move o foco para o título (leitores de tela).
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
    titleRef.current?.focus({ preventScroll: true });
  }, [index]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[role="dialog"],[role="alertdialog"]') && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const setEx = (next: SessionExercise) => onChange({ ...session, exercises: session.exercises.map((e, j) => (j === index ? next : e)) });

  const log = useExerciseLog({
    ex,
    sessionId: session.id,
    sessionDate: session.date,
    settings,
    onChange: setEx,
    onCompleted: () => {
      if (!settings.collapseOnComplete) return;
      const n = session.exercises.findIndex((e, j) => j > index && !e.done);
      const target = n >= 0 ? n : session.exercises.findIndex((e, j) => j !== index && !e.done);
      if (target >= 0) onIndex(target);
    },
  });

  if (!ex) return null;

  const states: SegState[] = session.exercises.map((e, j) => (e.done ? 'done' : j === index ? 'current' : 'pending'));
  const meta = [ex.muscleGroup, ex.kind === 'strength' ? EQUIP_LABEL[ex.equipment] : KIND_LABEL[ex.kind]].filter(Boolean).join(' · ');
  const rest = restText(ex);
  const sug = suggestionText(ex);
  const currentSet = ex.sets_log.findIndex((s) => !s.done);
  const following = (() => {
    const n = session.exercises.findIndex((e, j) => j > index && !e.done);
    return n >= 0 ? n : session.exercises.findIndex((e, j) => j !== index && !e.done);
  })();
  const allDone = session.exercises.every((e) => e.done);

  // Ação principal contextual
  let primary: { label: string; onClick: () => void; testId: string; tone: 'primary' | 'success' } | null = null;
  if (ex.kind !== 'cardio' && currentSet >= 0) {
    primary = { label: `Concluir série ${currentSet + 1} de ${ex.sets_log.length}`, onClick: () => log.toggleSet(currentSet, true), testId: 'exec-complete-set', tone: 'primary' };
  } else if (!ex.done) {
    primary = { label: 'Concluir exercício', onClick: () => log.toggleExercise(true), testId: 'exec-complete-exercise', tone: 'primary' };
  } else if (following >= 0) {
    primary = { label: 'Próximo exercício', onClick: () => onIndex(following), testId: 'exec-next', tone: 'primary' };
  } else if (allDone && session.status !== 'completed' && onFinish) {
    primary = { label: 'Finalizar treino', onClick: onFinish, testId: 'finish-exec', tone: 'success' };
  } else {
    primary = { label: 'Voltar ao treino', onClick: onClose, testId: 'exec-back', tone: 'primary' };
  }

  return createPortal(
    <div className="fixed inset-0 z-40 flex flex-col bg-canvas animate-fade" role="dialog" aria-modal="true" aria-label={`Execução: ${ex.name}`}>
      <header className="pt-safe bg-canvas">
        <div className="mx-auto flex max-w-xl items-center gap-1 px-2">
          <IconButton label="Voltar" onClick={onClose} className="text-fg">
            <ChevronLeft size={26} />
          </IconButton>
          <div className="flex-1 min-w-0 text-center">
            <div className="truncate text-footnote text-muted">{session.workoutName}</div>
            <div className="text-[15px] font-semibold tnum" data-testid="exec-position">
              Exercício {pad2(index + 1)} de {pad2(total)}
            </div>
          </div>
          <IconButton label="Mais ações" onClick={() => setMenu(true)} className="text-fg">
            <MoreHorizontal size={24} />
          </IconButton>
        </div>
        <div className="mx-auto max-w-xl px-4 pb-3 pt-2">
          <SegmentBar states={states} label={`${states.filter((s) => s === 'done').length} de ${total} exercícios concluídos`} />
        </div>
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain">
        <div className={cn('mx-auto max-w-xl px-4 pt-2', timer.active ? 'pb-[calc(env(safe-area-inset-bottom)+176px)]' : 'pb-[calc(env(safe-area-inset-bottom)+104px)]')}>
          {meta && <div className="text-footnote font-medium text-muted">{meta}</div>}
          <h1 ref={titleRef} tabIndex={-1} className="mt-1 font-display text-title2 font-semibold outline-none" data-testid="exec-name">
            {ex.name}
          </h1>
          <div className="mt-1.5 space-y-0.5 text-[15px] text-muted">
            <p className="text-fg/90">{prescription(ex)}</p>
            {sug && <p>{sug}</p>}
            {rest && <p>{rest}</p>}
            {ex.unilateral && <p>Unilateral{ex.sideUnit ? `, registre por ${ex.sideUnit}` : ''}</p>}
          </div>
          <div className="mt-5">
            <ExerciseBody ex={ex} log={log} />
          </div>
        </div>
      </div>

      {/* Ação fixa inferior, acima da área segura */}
      <div className="absolute inset-x-0 bottom-0 border-t border-line bg-canvas/95 backdrop-blur-xl pb-[max(env(safe-area-inset-bottom),12px)]">
        <div className="mx-auto flex max-w-xl items-center gap-2 px-3 pt-3">
          <IconButton label="Exercício anterior" disabled={index === 0} onClick={() => onIndex(index - 1)} className="shrink-0 bg-elevated text-fg disabled:opacity-30">
            <ChevronLeft size={22} />
          </IconButton>
          <Button variant={primary.tone} className="flex-1 min-h-[52px] text-[16px]" onClick={primary.onClick} data-testid={primary.testId}>
            {primary.label}
          </Button>
          <IconButton label="Exercício seguinte" disabled={index >= total - 1} onClick={() => onIndex(index + 1)} className="shrink-0 bg-elevated text-fg disabled:opacity-30">
            <ChevronRight size={22} />
          </IconButton>
        </div>
      </div>

      <ActionMenu
        open={menu}
        onClose={() => setMenu(false)}
        title={ex.name}
        actions={[
          { label: 'Histórico completo', icon: <History size={20} />, onSelect: () => onShowHistory(ex.name) },
          ...(ex.kind !== 'cardio'
            ? [
                { label: 'Adicionar série', icon: <Plus size={20} />, onSelect: log.addSet },
                {
                  label: 'Remover última série',
                  icon: <Minus size={20} />,
                  disabled: ex.sets_log.length <= 1,
                  onSelect: async () => {
                    const lastSet = ex.sets_log[ex.sets_log.length - 1];
                    if (lastSet?.done && !(await confirmDialog({ title: 'Remover a última série?', message: 'Ela já foi marcada como feita; o registro dela será apagado desta sessão.', confirmLabel: 'Remover', danger: true }))) return;
                    log.removeSet();
                  },
                },
              ]
            : []),
          { label: 'Remover exercício desta sessão', icon: <Trash2 size={20} />, danger: true, hint: 'A ficha não é alterada', onSelect: () => onRemove(index) },
        ]}
      />
    </div>,
    document.body,
  );
}
