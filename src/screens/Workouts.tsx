import { Archive, ChevronRight, Copy, FilePlus2, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ImportSheet, saveProgram } from '../components/ImportSheet';
import { WorkoutFields, type WorkoutDraft } from '../components/TemplateEditor';
import { ActionMenu, Button, Empty, IconButton, Section, Sheet, Skeleton, confirmDialog, toast } from '../components/ui';
import { put, putMany, softDelete } from '../lib/db';
import { WEEKDAYS_SHORT } from '../lib/dates';
import { useActiveProgram, useProfile, usePrograms, useWorkoutsOf } from '../lib/hooks';
import { estimateMinutes, refreshOpenSessions } from '../lib/repo';
import type { Program, Workout } from '../lib/types';
import { clone, cn, uid } from '../lib/util';

export function Workouts() {
  const active = useActiveProgram();
  const programs = usePrograms() ?? [];
  const profile = useProfile();
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<{ w: Workout | null; programId: string } | null>(null);
  const [renaming, setRenaming] = useState<Program | null>(null);
  const [viewing, setViewing] = useState<Program | null>(null);
  const [menu, setMenu] = useState(false);
  const others = programs.filter((p) => p.id !== active?.program?.id);

  const activate = async (p: Program) => {
    const cur = active?.program;
    if (cur) await put('programs', { ...cur, active: 0 as const, archived: 1 as const });
    await put('programs', { ...p, active: 1 as const, archived: 0 as const });
    toast(`"${p.name}" é a ficha atual`);
  };

  return (
    <div className="px-4 pb-6">
      <header className="pt-safe flex items-end justify-between gap-2">
        <h1 className="mt-3 font-display text-title1 font-bold">Treinos</h1>
        <Button variant="secondary" className="min-h-[40px] px-3.5 text-brand-text" onClick={() => setImporting(true)} data-testid="open-import">
          Importar
        </Button>
      </header>

      {active === undefined ? (
        <div className="mt-5 space-y-3" aria-busy="true" aria-label="Carregando treinos">
          <Skeleton className="h-24 rounded-card" />
          <Skeleton className="h-48 rounded-card" />
        </div>
      ) : !active.program ? (
        <div className="mt-5">
        <Empty title="Nenhuma ficha ativa" text="Importe sua ficha ou crie uma em branco.">
          <div className="grid gap-2">
            <Button variant="primary" onClick={() => setImporting(true)}>
              Importar ficha
            </Button>
            <Button
              onClick={async () => {
                await saveProgram({ name: 'Minha ficha', notes: '', workouts: [], warnings: [] }, 'replace', 'Manual');
              }}
            >
              <FilePlus2 size={16} /> Criar ficha em branco
            </Button>
          </div>
        </Empty>
        </div>
      ) : (
        <>
          <div className="mt-5 flex items-start gap-2 px-1">
            <div className="flex-1 min-w-0">
              <div className="text-footnote font-medium text-muted">Ficha atual</div>
              <div className="mt-0.5 font-display text-title3 font-semibold truncate">{active.program.name}</div>
              {active.program.source && <div className="text-[13px] text-subtle truncate">{active.program.source}</div>}
            </div>
            <IconButton label="Ações da ficha" onClick={() => setMenu(true)} className="-mr-2 text-fg">
              <MoreHorizontal size={22} />
            </IconButton>
          </div>
          {active.program.notes && <p className="mt-2 px-1 text-[14px] text-muted whitespace-pre-line">{active.program.notes}</p>}

          <div className="mt-3 group-list">
            {active.workouts.map((w, i) => (
              <WorkoutRow key={w.id} w={w} letter={String.fromCharCode(65 + (i % 26))} onClick={() => setEditing({ w, programId: w.programId })} est={estimateMinutes(w, profile.settings.defaultRestSec)} />
            ))}
            {active.workouts.length === 0 && <p className="px-4 py-5 text-[15px] text-muted">Nenhum treino nesta ficha.</p>}
          </div>
          <button type="button" className="mt-1 flex w-full min-h-[48px] items-center justify-center gap-2 text-[15px] font-semibold text-brand-text" onClick={() => setEditing({ w: null, programId: active.program!.id })}>
            <Plus size={18} /> Novo treino
          </button>
          <ActionMenu
            open={menu}
            onClose={() => setMenu(false)}
            title={active.program.name}
            actions={[
              { label: 'Renomear ficha', onSelect: () => setRenaming(active.program) },
              { label: 'Importar e atualizar', onSelect: () => setImporting(true) },
              {
                label: 'Arquivar ficha atual',
                icon: <Archive size={20} />,
                hint: 'Fica em "Outras fichas"; o histórico não muda',
                onSelect: async () => {
                  if (await confirmDialog({ title: 'Arquivar a ficha atual?', message: 'Ela continua disponível em "Outras fichas". O histórico não é afetado.', confirmLabel: 'Arquivar' })) {
                    await put('programs', { ...active.program!, active: 0 as const, archived: 1 as const });
                  }
                },
              },
            ]}
          />
        </>
      )}

      {others.length > 0 && (
        <Section title="Outras fichas">
          <div className="group-list">
            {others.map((p) => (
              <div key={p.id} className="flex items-center gap-1 pl-4 pr-2">
                <button type="button" className="flex-1 min-w-0 min-h-[56px] py-2 text-left" onClick={() => setViewing(p)}>
                  <div className="text-[16px] truncate">{p.name}</div>
                  <div className="text-[13px] text-muted">
                    {p.archived ? 'Arquivada' : 'Inativa'} · {new Date(p.createdAt).toLocaleDateString('pt-BR')}
                  </div>
                </button>
                <button type="button" className="min-h-[44px] px-3 text-[15px] font-semibold text-brand-text" onClick={() => activate(p)}>
                  Usar
                </button>
                {!p.archived && (
                  <IconButton label="Arquivar" onClick={() => put('programs', { ...p, archived: 1 as const })}>
                    <Archive size={18} />
                  </IconButton>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}


      <ImportSheet open={importing} onClose={() => setImporting(false)} hasActive={!!active?.program} />
      {editing && <WorkoutEditor key={editing.w?.id ?? 'new'} initial={editing.w} programId={editing.programId} onClose={() => setEditing(null)} />}
      <RenameSheet program={renaming} onClose={() => setRenaming(null)} />
      <ProgramViewer program={viewing} onClose={() => setViewing(null)} onEdit={(w) => { setViewing(null); setEditing({ w, programId: w.programId }); }} />
    </div>
  );
}

/** Linha da biblioteca: "A — Nome", dias, exercícios, duração e grupos. */
function WorkoutRow({ w, letter, onClick, est }: { w: Workout; letter: string; onClick: () => void; est: number }) {
  const days = w.weekdays.map((d) => WEEKDAYS_SHORT[d].charAt(0) + WEEKDAYS_SHORT[d].slice(1).toLowerCase()).join(', ');
  return (
    <button type="button" className="flex w-full items-start gap-3 px-4 py-3.5 text-left active:bg-elevated" onClick={onClick}>
      <span className="mt-[1px] w-5 shrink-0 font-display text-[16px] font-semibold text-brand-text" aria-hidden="true">
        {letter}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[16px] font-semibold leading-snug">{w.name}</span>
        <span className="block text-[14px] text-muted tnum">
          {w.exercises.length} exercícios · ~{est} min{w.muscleGroups.length ? ` · ${w.muscleGroups.join(', ')}` : ''}
        </span>
        <span className={cn('block text-[13px]', w.weekdays.length ? 'text-subtle' : 'text-warning')}>{w.weekdays.length ? days : 'Sem dia definido'}</span>
      </span>
      <ChevronRight size={18} className="mt-1 shrink-0 text-subtle" aria-hidden="true" />
    </button>
  );
}

function WorkoutEditor({ initial, programId, onClose }: { initial: Workout | null; programId: string; onClose: () => void }) {
  const siblings = useWorkoutsOf(programId);
  const [d, setD] = useState<WorkoutDraft>(
    initial ? clone({ name: initial.name, weekdays: initial.weekdays, muscleGroups: initial.muscleGroups, estimatedMin: initial.estimatedMin, notes: initial.notes, exercises: initial.exercises }) : { name: '', weekdays: [], muscleGroups: [], estimatedMin: null, notes: '', exercises: [] },
  );
  const clash = siblings.filter((s) => s.id !== initial?.id && s.weekdays.some((x) => d.weekdays.includes(x)));

  const save = async () => {
    const base: Workout = initial ?? { id: uid(), updatedAt: 0, programId, name: '', weekdays: [], muscleGroups: [], order: siblings.length, estimatedMin: null, notes: '', exercises: [] };
    const saved = await put('workouts', { ...base, ...d, name: d.name.trim() || 'Treino' });
    // a prescrição corrigida também aparece no treino em andamento (sem tocar no que já foi registrado)
    await refreshOpenSessions([saved]);
    toast('Treino salvo');
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      full
      title={initial ? 'Editar treino' : 'Novo treino'}
      footer={
        <Button variant="primary" className="w-full" onClick={save} data-testid="save-workout">
          Salvar treino
        </Button>
      }
    >
      <WorkoutFields w={d} onChange={setD} />
      {clash.length > 0 && <p className="mt-2 text-[13px] text-warning">Atenção: {clash.map((c) => c.name).join(', ')} também está neste(s) dia(s). A dashboard mostra o primeiro da lista.</p>}
      {initial && (
        <div className="mt-6 grid grid-cols-2 gap-2">
          <Button
            onClick={async () => {
              await put('workouts', { ...initial, ...clone(d), id: uid(), name: `${d.name} (cópia)`, weekdays: [], order: siblings.length, exercises: d.exercises.map((e) => ({ ...e, id: uid() })) });
              toast('Treino duplicado');
              onClose();
            }}
          >
            <Copy size={16} /> Duplicar
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (await confirmDialog({ title: `Excluir "${initial.name}"?`, message: 'Os treinos já registrados no histórico são preservados.', confirmLabel: 'Excluir', danger: true })) {
                await softDelete('workouts', initial.id);
                const rest = siblings.filter((s) => s.id !== initial.id).map((s, i) => ({ ...s, order: i }));
                if (rest.length) await putMany('workouts', rest);
                onClose();
              }
            }}
          >
            <Trash2 size={16} /> Excluir
          </Button>
          <Button
            className="col-span-2"
            disabled={siblings.findIndex((s) => s.id === initial.id) <= 0}
            onClick={async () => {
              const i = siblings.findIndex((s) => s.id === initial.id);
              const l = [...siblings];
              [l[i - 1], l[i]] = [l[i], l[i - 1]];
              await putMany('workouts', l.map((s, k) => ({ ...s, order: k })));
              toast('Ordem atualizada');
            }}
          >
            Mover para cima na lista
          </Button>
        </div>
      )}
    </Sheet>
  );
}

function RenameSheet({ program, onClose }: { program: Program | null; onClose: () => void }) {
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [loadedId, setLoadedId] = useState<string | null>(null);
  if (program && loadedId !== program.id) {
    setLoadedId(program.id);
    setName(program.name);
    setNotes(program.notes);
  }
  return (
    <Sheet
      open={!!program}
      onClose={onClose}
      title="Ficha"
      footer={
        <Button
          variant="primary"
          className="w-full"
          onClick={async () => {
            if (program) await put('programs', { ...program, name: name.trim() || program.name, notes });
            onClose();
          }}
        >
          Salvar
        </Button>
      }
    >
      <label className="label">Nome</label>
      <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
      <label className="label mt-3">Observações</label>
      <textarea className="field text-[15px]" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
    </Sheet>
  );
}

function ProgramViewer({ program, onClose, onEdit }: { program: Program | null; onClose: () => void; onEdit: (w: Workout) => void }) {
  const ws = useWorkoutsOf(program?.id ?? null);
  const profile = useProfile();
  return (
    <Sheet open={!!program} onClose={onClose} title={program?.name} full>
      <div className="group-list">
        {ws.map((w, i) => (
          <WorkoutRow key={w.id} w={w} letter={String.fromCharCode(65 + (i % 26))} onClick={() => onEdit(w)} est={estimateMinutes(w, profile.settings.defaultRestSec)} />
        ))}
        {!ws.length && <p className="px-4 py-5 text-[15px] text-muted">Sem treinos.</p>}
      </div>
      {program && (
        <Button
          variant="danger"
          className="mt-6 w-full"
          onClick={async () => {
            if (await confirmDialog({ title: `Excluir a ficha "${program.name}"?`, message: 'Os treinos já realizados continuam no histórico.', confirmLabel: 'Excluir', danger: true })) {
              for (const w of ws) await softDelete('workouts', w.id);
              await softDelete('programs', program.id);
              onClose();
            }
          }}
        >
          <Trash2 size={16} /> Excluir ficha
        </Button>
      )}
    </Sheet>
  );
}
