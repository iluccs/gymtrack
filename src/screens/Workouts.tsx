import { Archive, ArchiveRestore, ChevronRight, Copy, FilePlus2, FileUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ImportSheet, saveProgram } from '../components/ImportSheet';
import { WorkoutFields, type WorkoutDraft } from '../components/TemplateEditor';
import { Button, Card, Empty, Section, Sheet, confirmDialog, toast } from '../components/ui';
import { put, putMany, softDelete } from '../lib/db';
import { WEEKDAYS_SHORT } from '../lib/dates';
import { useActiveProgram, useProfile, usePrograms, useWorkoutsOf } from '../lib/hooks';
import { estimateMinutes, refreshOpenSessions } from '../lib/repo';
import type { Program, Workout } from '../lib/types';
import { clone, uid } from '../lib/util';

export function Workouts() {
  const active = useActiveProgram();
  const programs = usePrograms() ?? [];
  const profile = useProfile();
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<{ w: Workout | null; programId: string } | null>(null);
  const [renaming, setRenaming] = useState<Program | null>(null);
  const [viewing, setViewing] = useState<Program | null>(null);
  const others = programs.filter((p) => p.id !== active?.program?.id);

  const activate = async (p: Program) => {
    const cur = active?.program;
    if (cur) await put('programs', { ...cur, active: 0 as const, archived: 1 as const });
    await put('programs', { ...p, active: 1 as const, archived: 0 as const });
    toast(`"${p.name}" é a ficha atual`);
  };

  return (
    <div className="px-4 pb-6">
      <header className="pt-safe pb-3 flex items-end justify-between">
        <h1 className="font-display text-2xl font-bold">Treinos</h1>
        <Button variant="primary" className="py-2" onClick={() => setImporting(true)} data-testid="open-import">
          <FileUp size={16} /> Importar
        </Button>
      </header>

      {active === undefined ? null : !active.program ? (
        <Empty icon={<FileUp size={22} />} title="Nenhuma ficha ativa" text="Importe sua ficha ou crie uma em branco.">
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
      ) : (
        <>
          <Card className="p-4">
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold uppercase tracking-wider text-brand">Ficha atual</div>
                <div className="font-display text-xl font-bold truncate">{active.program.name}</div>
                <div className="text-xs text-ink-400">{active.program.source}</div>
              </div>
              <button className="p-2 text-ink-400" aria-label="Renomear ficha" onClick={() => setRenaming(active.program)}>
                <Pencil size={16} />
              </button>
            </div>
            {active.program.notes && <p className="mt-2 text-xs text-ink-400 whitespace-pre-line">{active.program.notes}</p>}
          </Card>

          <div className="mt-3 space-y-2">
            {active.workouts.map((w) => (
              <WorkoutRow key={w.id} w={w} onClick={() => setEditing({ w, programId: w.programId })} est={estimateMinutes(w, profile.settings.defaultRestSec)} />
            ))}
          </div>
          <Button className="mt-3 w-full" onClick={() => setEditing({ w: null, programId: active.program!.id })}>
            <Plus size={16} /> Novo treino
          </Button>
        </>
      )}

      {others.length > 0 && (
        <Section title="Outras fichas">
          <div className="space-y-2">
            {others.map((p) => (
              <Card key={p.id} className="p-3 flex items-center gap-2">
                <button className="flex-1 min-w-0 text-left" onClick={() => setViewing(p)}>
                  <div className="font-semibold truncate">{p.name}</div>
                  <div className="text-xs text-ink-400">
                    {p.archived ? 'Arquivada' : 'Inativa'} · {new Date(p.createdAt).toLocaleDateString('pt-BR')}
                  </div>
                </button>
                <Button className="py-2 px-3 text-xs" onClick={() => activate(p)}>
                  <ArchiveRestore size={14} /> Usar
                </Button>
                {!p.archived && (
                  <button className="p-2 text-ink-400" aria-label="Arquivar" onClick={() => put('programs', { ...p, archived: 1 as const })}>
                    <Archive size={16} />
                  </button>
                )}
              </Card>
            ))}
          </div>
        </Section>
      )}

      {active?.program && (
        <Section title="Ficha atual">
          <Button
            variant="ghost"
            className="w-full"
            onClick={async () => {
              if (await confirmDialog({ title: 'Arquivar a ficha atual?', message: 'Ela continua disponível em "Outras fichas". O histórico não é afetado.', confirmLabel: 'Arquivar' })) {
                await put('programs', { ...active.program!, active: 0 as const, archived: 1 as const });
              }
            }}
          >
            <Archive size={16} /> Arquivar ficha atual
          </Button>
        </Section>
      )}

      <ImportSheet open={importing} onClose={() => setImporting(false)} hasActive={!!active?.program} />
      {editing && <WorkoutEditor key={editing.w?.id ?? 'new'} initial={editing.w} programId={editing.programId} onClose={() => setEditing(null)} />}
      <RenameSheet program={renaming} onClose={() => setRenaming(null)} />
      <ProgramViewer program={viewing} onClose={() => setViewing(null)} onEdit={(w) => { setViewing(null); setEditing({ w, programId: w.programId }); }} />
    </div>
  );
}

function WorkoutRow({ w, onClick, est }: { w: Workout; onClick: () => void; est: number }) {
  return (
    <Card className="p-3 flex items-center gap-3 active:bg-ink-800 cursor-pointer" onClick={onClick}>
      <div className="flex-1 min-w-0">
        <div className="font-semibold truncate">{w.name}</div>
        <div className="mt-0.5 flex flex-wrap gap-1">
          {w.weekdays.length ? (
            w.weekdays.map((d) => (
              <span key={d} className="rounded-md bg-brand/15 text-brand px-1.5 py-0.5 text-[10px] font-bold">
                {WEEKDAYS_SHORT[d]}
              </span>
            ))
          ) : (
            <span className="text-[11px] text-amber-500">sem dia definido</span>
          )}
        </div>
        <div className="mt-1 text-xs text-ink-400">
          {w.exercises.length} exercícios · ~{est} min{w.muscleGroups.length ? ` · ${w.muscleGroups.join(', ')}` : ''}
        </div>
      </div>
      <ChevronRight size={18} className="text-ink-400" />
    </Card>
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
      {clash.length > 0 && <p className="mt-2 text-xs text-amber-500">Atenção: {clash.map((c) => c.name).join(', ')} também está neste(s) dia(s). A dashboard mostra o primeiro da lista.</p>}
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
      <textarea className="field text-sm" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
    </Sheet>
  );
}

function ProgramViewer({ program, onClose, onEdit }: { program: Program | null; onClose: () => void; onEdit: (w: Workout) => void }) {
  const ws = useWorkoutsOf(program?.id ?? null);
  const profile = useProfile();
  return (
    <Sheet open={!!program} onClose={onClose} title={program?.name} full>
      <div className="space-y-2">
        {ws.map((w) => (
          <WorkoutRow key={w.id} w={w} onClick={() => onEdit(w)} est={estimateMinutes(w, profile.settings.defaultRestSec)} />
        ))}
        {!ws.length && <p className="text-sm text-ink-400">Sem treinos.</p>}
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
