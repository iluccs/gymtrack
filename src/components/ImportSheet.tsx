import { ChevronDown, FileUp, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { collectWarnings, parseByFilename, parseText, type ParsedProgram } from '../import/parser';
import { db, putMany } from '../lib/db';
import { WEEKDAYS_SHORT } from '../lib/dates';
import { alive } from '../lib/db';
import { getActiveProgramId } from '../lib/repo';
import { findProgramByName, updateProgramFromParsed } from '../lib/programUpdate';
import type { Program, Workout } from '../lib/types';
import { cn, uid } from '../lib/util';
import { Button, Card, Sheet, toast } from './ui';
import { WorkoutFields } from './TemplateEditor';

export async function saveProgram(p: ParsedProgram, mode: 'replace' | 'separate', source: string): Promise<string> {
  const now = Date.now();
  const actives = (await db.programs.toArray()).filter((x) => alive(x) && x.active && !x.archived);
  const makeActive = mode === 'replace' || actives.length === 0;
  if (makeActive && actives.length) {
    await putMany('programs', actives.map((a) => ({ ...a, active: 0 as const, archived: 1 as const })));
  }
  const prog: Program = { id: uid(), updatedAt: now, name: p.name.trim() || 'Ficha', active: makeActive ? 1 : 0, archived: 0, createdAt: now, source, notes: p.notes };
  const workouts: Workout[] = p.workouts.map((w, i) => ({
    id: uid(),
    updatedAt: now,
    programId: prog.id,
    name: w.name.trim() || `Treino ${i + 1}`,
    weekdays: w.weekdays,
    muscleGroups: w.muscleGroups,
    order: i,
    estimatedMin: null,
    notes: w.notes,
    exercises: w.exercises,
  }));
  await putMany('programs', [prog]);
  await putMany('workouts', workouts);
  return prog.id;
}

export function ImportSheet({ open, onClose, hasActive }: { open: boolean; onClose: () => void; hasActive: boolean }) {
  const [parsed, setParsed] = useState<ParsedProgram | null>(null);
  const [rawText, setRawText] = useState('');
  const [paste, setPaste] = useState('');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'update' | 'replace' | 'separate'>('replace');
  const [target, setTarget] = useState<Program | null>(null);
  const [openW, setOpenW] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** Mostra a prévia e escolhe a ficha a atualizar: a de mesmo nome, senão a atual. */
  const showParsed = async (p: ParsedProgram) => {
    const same = await findProgramByName(p.name);
    const activeId = await getActiveProgramId();
    const t = same ?? (activeId ? (await db.programs.get(activeId)) ?? null : null);
    setTarget(t);
    setMode(same ? 'update' : 'replace');
    setParsed(p);
  };

  const reset = () => {
    setTarget(null);
    setParsed(null);
    setRawText('');
    setPaste('');
    setError(null);
    setOpenW(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const handleFile = async (f: File) => {
    setBusy(true);
    setError(null);
    try {
      const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
      let text: string;
      let p: ParsedProgram;
      if (isPdf) {
        const { pdfToText } = await import('../import/pdf');
        text = await pdfToText(f);
        if (!text.trim()) throw new Error('Não foi possível extrair texto deste PDF (pode ser uma imagem escaneada). Copie e cole o texto da ficha.');
        p = parseText(text, f.name.replace(/\.pdf$/i, ''));
      } else {
        text = await f.text();
        p = parseByFilename(f.name, text);
      }
      setRawText(text);
      setSource(`${isPdf ? 'PDF' : (f.name.split('.').pop() ?? 'arquivo').toUpperCase()}: ${f.name}`);
      await showParsed(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao ler o arquivo.');
    } finally {
      setBusy(false);
    }
  };

  const setW = (i: number, w: ParsedProgram['workouts'][number]) => {
    if (!parsed) return;
    const workouts = parsed.workouts.map((x, j) => (j === i ? w : x));
    setParsed({ ...parsed, workouts, warnings: collectWarnings({ ...parsed, workouts }) });
  };

  const distribute = () => {
    if (!parsed) return;
    const used = new Set(parsed.workouts.flatMap((w) => w.weekdays));
    const free = [0, 1, 2, 3, 4, 5, 6].filter((d) => !used.has(d));
    const workouts = parsed.workouts.map((w) => (w.weekdays.length ? w : { ...w, weekdays: free.length ? [free.shift() as number] : [] }));
    setParsed({ ...parsed, workouts, warnings: collectWarnings({ ...parsed, workouts }) });
  };

  const confirm = async () => {
    if (!parsed || !parsed.workouts.length) return;
    setBusy(true);
    try {
      if (mode === 'update' && target) {
        const r = await updateProgramFromParsed(target.id, parsed, source || 'Texto colado');
        toast(`Ficha atualizada: ${r.exercisesUpdated} exercício(s) corrigido(s)${r.exercisesAdded ? `, ${r.exercisesAdded} novo(s)` : ''}`);
      } else {
        await saveProgram(parsed, hasActive ? (mode === 'update' ? 'replace' : mode) : 'replace', source || 'Texto colado');
        toast('Ficha importada');
      }
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao salvar a ficha.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      full
      title={parsed ? 'Conferir ficha' : 'Importar ficha'}
      footer={
        parsed ? (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <Button onClick={reset}>Voltar</Button>
            <Button variant="primary" onClick={confirm} disabled={busy || !parsed.workouts.length} data-testid="confirm-import">
              Confirmar importação
            </Button>
          </div>
        ) : undefined
      }
    >
      {!parsed ? (
        <div className="space-y-4">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.csv,.tsv,.json,application/pdf,text/plain,text/csv,application/json"
            className="hidden"
            data-testid="import-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = '';
            }}
          />
          <button onClick={() => fileRef.current?.click()} disabled={busy} className="w-full rounded-card border-2 border-dashed border-subtle/40 bg-surface p-6 text-center active:bg-elevated">
            <FileUp size={26} className="mx-auto text-muted" aria-hidden="true" />
            <div className="mt-2 font-semibold">{busy ? 'Lendo arquivo…' : 'Escolher arquivo'}</div>
            <div className="text-[13px] text-muted">PDF, TXT, CSV ou JSON</div>
          </button>
          <div className="text-center text-[13px] text-muted">ou cole o texto da ficha</div>
          <textarea
            className="field text-[15px] font-mono min-h-[180px]"
            placeholder={'TREINO A - SEGUNDA - PEITO E TRÍCEPS\nSupino reto 3x8-10 descanso 90s\nCrucifixo 3x12\n…'}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            data-testid="import-paste"
          />
          <Button
            variant="primary"
            className="w-full"
            disabled={!paste.trim()}
            onClick={() => {
              setRawText(paste);
              setSource('Texto colado');
              void showParsed(paste.trim().startsWith('{') || paste.trim().startsWith('[') ? parseByFilename('colado.json', paste) : parseText(paste, 'Ficha'));
            }}
            data-testid="parse-paste"
          >
            Interpretar texto
          </Button>
          {error && <p className="text-[15px] text-danger">{error}</p>}
          <p className="text-[13px] text-muted">
            A leitura é feita no próprio aparelho, sem IA. Você confere e corrige tudo antes de salvar. O histórico de treinos nunca é apagado.
          </p>
        </div>
      ) : (
        <div className="space-y-4" data-testid="import-preview">
          <div>
            <label className="label">Nome da ficha</label>
            <input className="field" value={parsed.name} onChange={(e) => setParsed({ ...parsed, name: e.target.value })} />
          </div>
          {parsed.warnings.length > 0 && (
            <Card className="p-3 border-amber-500/40 bg-amber-500/5">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-amber-500">
                <TriangleAlert size={16} /> Conferir
              </div>
              <ul className="mt-1 text-[13px] text-muted list-disc pl-4 space-y-0.5">
                {parsed.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              {parsed.workouts.some((w) => !w.weekdays.length) && (
                <Button className="mt-2 w-full text-[13px] py-2" onClick={distribute}>
                  Distribuir treinos sem dia nos dias livres (seg → dom)
                </Button>
              )}
            </Card>
          )}
          {parsed.workouts.map((w, i) => (
            <Card key={w.key} className="overflow-hidden">
              <button className="w-full flex items-center gap-3 p-3 text-left" onClick={() => setOpenW(openW === w.key ? null : w.key)}>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{w.name}</div>
                  <div className="text-[13px] text-muted">
                    {w.weekdays.length ? w.weekdays.map((d) => WEEKDAYS_SHORT[d]).join(', ') : <span className="text-amber-500">sem dia</span>} · {w.exercises.length} exercícios
                    {w.muscleGroups.length ? ` · ${w.muscleGroups.join(', ')}` : ''}
                  </div>
                </div>
                <ChevronDown size={18} className={cn('text-muted transition-transform', openW === w.key && 'rotate-180')} />
              </button>
              {openW === w.key && (
                <div className="border-t border-line p-3">
                  <WorkoutFields w={{ ...w, estimatedMin: null }} onChange={(x) => setW(i, { ...w, ...x })} />
                  <button
                    className="mt-3 flex items-center gap-1 text-[13px] font-semibold text-danger py-2"
                    onClick={() => setParsed({ ...parsed, workouts: parsed.workouts.filter((_, j) => j !== i), warnings: collectWarnings({ ...parsed, workouts: parsed.workouts.filter((_, j) => j !== i) }) })}
                  >
                    <Trash2 size={13} /> Remover treino
                  </button>
                </div>
              )}
            </Card>
          ))}
          <Button
            className="w-full"
            onClick={() => {
              const key = uid();
              setParsed({ ...parsed, workouts: [...parsed.workouts, { key, name: `Treino ${parsed.workouts.length + 1}`, weekdays: [], muscleGroups: [], notes: '', exercises: [] }] });
              setOpenW(key);
            }}
          >
            <Plus size={16} /> Adicionar treino
          </Button>
          {parsed.notes && (
            <div>
              <label className="label">Observações gerais</label>
              <textarea className="field text-[15px]" rows={3} value={parsed.notes} onChange={(e) => setParsed({ ...parsed, notes: e.target.value })} />
            </div>
          )}
          {(hasActive || target) && (
            <div className="space-y-2">
              <div className="label">Ao salvar</div>
              {(
                [
                  ...(target
                    ? ([['update', `Atualizar "${target.name}"`, 'Corrige séries, repetições, tempos e descansos na ficha existente, sem duplicar. Histórico, cargas e registros são preservados.']] as const)
                    : []),
                  ['replace', 'Usar como ficha atual (nova)', 'A ficha atual é arquivada. O histórico continua intacto.'],
                  ['separate', 'Guardar como ficha separada', 'Fica inativa; você pode ativá-la depois.'],
                ] as const
              ).map(([v, t, d]) => (
                <button key={v} type="button" role="radio" aria-checked={mode === v} data-testid={`import-mode-${v}`} onClick={() => setMode(v)} className={cn('w-full text-left rounded-btn border-2 p-3', mode === v ? 'border-brand bg-brand/[0.06]' : 'border-transparent bg-surface')}>
                  <div className="text-[15px] font-semibold">{t}</div>
                  <div className="text-[13px] text-muted">{d}</div>
                </button>
              ))}
            </div>
          )}
          {error && <p className="text-[15px] text-danger">{error}</p>}
          <details className="text-[13px] text-muted">
            <summary className="cursor-pointer py-2">Ver texto extraído</summary>
            <pre className="whitespace-pre-wrap rounded-btn bg-surface p-3 max-h-72 overflow-auto">{rawText}</pre>
          </details>
        </div>
      )}
    </Sheet>
  );
}
