import { Check, ChevronLeft, ChevronRight, Pencil, Search, Trash2, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ExerciseHistorySheet } from '../components/ExerciseHistorySheet';
import { SessionView } from '../components/SessionView';
import { Button, Card, Section, Sheet, confirmDialog, toast } from '../components/ui';
import { softDelete } from '../lib/db';
import { MONTHS, WEEKDAYS_SHORT, formatLong, formatTime, monthGrid, todayISO } from '../lib/dates';
import { useActiveProgram, useAllSessions, useProfile } from '../lib/hooks';
import { doneSets, sessionProgress, sessionVolume, workoutForDate } from '../lib/repo';
import type { Session } from '../lib/types';
import { useSessionEditor } from '../lib/useSessionEditor';
import { cn, fmtNum, normalizeName } from '../lib/util';

export function History() {
  const today = todayISO();
  const [ym, setYm] = useState(() => [Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1] as [number, number]);
  const [date, setDate] = useState<string>(today);
  const sessions = useAllSessions() ?? [];
  const active = useActiveProgram();
  const [editId, setEditId] = useState<string | null>(null);
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const byDate = useMemo(() => {
    const m = new Map<string, Session[]>();
    for (const s of sessions) m.set(s.date, [...(m.get(s.date) ?? []), s]);
    return m;
  }, [sessions]);

  const exerciseNames = useMemo(() => {
    const m = new Map<string, { name: string; count: number; last: string }>();
    for (const s of sessions)
      for (const e of s.exercises) {
        if (!e.done && !e.sets_log.some((x) => x.done)) continue;
        const k = normalizeName(e.name);
        const cur = m.get(k);
        m.set(k, { name: cur?.name ?? e.name, count: (cur?.count ?? 0) + 1, last: cur && cur.last > s.date ? cur.last : s.date });
      }
    return [...m.values()].sort((a, b) => (a.last < b.last ? 1 : -1));
  }, [sessions]);

  const [y, m0] = ym;
  const cells = monthGrid(y, m0);
  const shift = (d: number) => {
    let nm = m0 + d;
    let ny = y;
    if (nm < 0) { nm = 11; ny--; }
    if (nm > 11) { nm = 0; ny++; }
    setYm([ny, nm]);
  };
  const daySessions = (byDate.get(date) ?? []).sort((a, b) => a.startedAt - b.startedAt);
  const workouts = active?.workouts ?? [];
  const filtered = exerciseNames.filter((e) => !query || normalizeName(e.name).includes(normalizeName(query)));

  return (
    <div className="px-4 pb-6">
      <header className="pt-safe pb-3">
        <h1 className="mt-3 font-display text-title1 font-bold">Histórico</h1>
      </header>
      <Card className="p-4">
        <div className="flex items-center justify-between mb-2">
          <button className="grid place-items-center w-11 h-11 rounded-full active:bg-elevated" aria-label="Mês anterior" onClick={() => shift(-1)}>
            <ChevronLeft size={20} />
          </button>
          <div className="font-semibold text-[16px] capitalize">
            {MONTHS[m0]} {y}
          </div>
          <button className="grid place-items-center w-11 h-11 rounded-full active:bg-elevated" aria-label="Próximo mês" onClick={() => shift(1)}>
            <ChevronRight size={20} />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-subtle mb-1">
          {WEEKDAYS_SHORT.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <span key={i} />;
            const ss = byDate.get(d) ?? [];
            const status = ss.some((s) => s.status === 'completed') ? 'done' : ss.length ? 'partial' : d > today ? 'future' : workoutForDate(d, workouts) ? 'missed' : 'rest';
            return (
              <button
                key={d}
                onClick={() => setDate(d)}
                aria-label={`${Number(d.slice(8))} de ${MONTHS[m0]}, ${STATUS_TXT[status]}`}
                aria-pressed={d === date}
                data-status={status}
                className={cn(
                  'relative aspect-square min-h-[40px] rounded-full text-[15px] font-semibold tnum grid place-items-center transition-colors duration-fast',
                  status === 'done' && 'bg-success text-canvas',
                  status === 'partial' && 'bg-brand/15 text-brand-text',
                  status === 'missed' && 'bg-elevated text-muted',
                  status === 'rest' && 'text-subtle',
                  status === 'future' && 'text-subtle/70',
                  d === date && 'ring-2 ring-brand ring-offset-2 ring-offset-surface',
                )}
              >
                {Number(d.slice(8))}
                {status === 'partial' && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-brand" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
          <Legend cls="bg-success" t="Concluído" />
          <Legend cls="bg-brand/40" t="Incompleto" />
          <Legend cls="bg-elevated" t="Sem registro" />
          <Legend cls="border border-subtle/50" t="Descanso" />
        </div>
      </Card>

      <Section title={formatLong(date)}>
        {daySessions.length === 0 ? (
          <Card className="p-4 text-[15px] text-muted">{date > today ? 'Data futura.' : workoutForDate(date, workouts) ? 'Nenhum treino registrado neste dia.' : 'Dia de descanso, sem registros.'}</Card>
        ) : (
          <div className="space-y-2">
            {daySessions.map((s) => (
              <SessionSummaryCard key={s.id} s={s} onEdit={() => setEditId(s.id)} onExercise={setHistoryOf} />
            ))}
          </div>
        )}
      </Section>

      <Section title="Histórico por exercício">
        <div className="relative mb-2">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="field pl-9" placeholder="Buscar exercício" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {filtered.length === 0 ? (
          <p className="text-[15px] text-muted px-1">Nenhum exercício registrado ainda.</p>
        ) : (
          <Card className="divide-y divide-line">
            {filtered.slice(0, 60).map((e) => (
              <button key={e.name} className="w-full flex min-h-[48px] items-center justify-between px-4 py-2.5 text-left active:bg-elevated" onClick={() => setHistoryOf(e.name)}>
                <span className="text-[15px]">{e.name}</span>
                <span className="shrink-0 whitespace-nowrap pl-3 text-[13px] text-muted tnum">{e.count} {e.count === 1 ? 'sessão' : 'sessões'}</span>
              </button>
            ))}
          </Card>
        )}
      </Section>

      <EditSessionSheet session={sessions.find((s) => s.id === editId) ?? null} onClose={() => setEditId(null)} />
      <ExerciseHistorySheet name={historyOf} onClose={() => setHistoryOf(null)} />
    </div>
  );
}

const STATUS_TXT: Record<string, string> = { done: 'concluído', partial: 'incompleto', missed: 'sem registro', rest: 'descanso', future: 'futuro' };

function Legend({ cls, t }: { cls: string; t: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn('w-2.5 h-2.5 rounded-full', cls)} aria-hidden="true" /> {t}
    </span>
  );
}

function SessionSummaryCard({ s, onEdit, onExercise }: { s: Session; onEdit: () => void; onExercise: (n: string) => void }) {
  const p = sessionProgress(s);
  const vol = sessionVolume(s);
  return (
    <Card className="p-4">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-[16px]">{s.workoutName}</div>
          <div className="text-[13px] text-muted tnum">
            {s.status === 'completed' ? 'Concluído' : 'Incompleto'} · {p.done}/{p.total} exercícios
            {vol > 0 ? ` · ${fmtNum(vol, 0)} kg` : ''}
            {s.finishedAt ? ` · ${formatTime(s.startedAt)}–${formatTime(s.finishedAt)}` : ''}
          </div>
        </div>
        <button className="grid place-items-center w-11 h-11 -my-2 text-muted" aria-label="Editar sessão" onClick={onEdit}>
          <Pencil size={16} />
        </button>
        <button
          className="grid place-items-center w-11 h-11 -my-2 text-danger"
          aria-label="Excluir sessão"
          onClick={async () => {
            if (await confirmDialog({ title: 'Excluir esta sessão?', message: `${s.workoutName} — ${formatLong(s.date)}.\nEssa ação não pode ser desfeita (exceto por um backup).`, confirmLabel: 'Excluir', danger: true })) {
              await softDelete('sessions', s.id);
              toast('Sessão excluída');
            }
          }}
        >
          <Trash2 size={16} />
        </button>
      </div>
      <div className="mt-2 space-y-1.5">
        {s.exercises.map((e) => {
          const ds = doneSets(e);
          return (
            <button key={e.id} className="w-full flex gap-2 py-1 text-left text-[13px] leading-snug" onClick={() => onExercise(e.name)}>
              <span className={cn('mt-0.5 grid place-items-center w-4 h-4 rounded-[5px] shrink-0', e.done ? 'bg-success text-canvas' : 'border border-subtle/60')} aria-hidden="true">{e.done && <Check size={11} strokeWidth={3} />}</span>
              <span className="flex-1">
                <span className="font-medium">{e.name}</span>
                <span className="text-muted">
                  {' '}
                  {e.kind === 'cardio'
                    ? e.cardio?.durationMin
                      ? `${e.cardio.durationMin} min${e.cardio.speed ? ` · ${fmtNum(e.cardio.speed)} km/h` : ''}`
                      : ''
                    : ds.map((x) => `${x.weight ? fmtNum(x.weight, 2) + '×' : ''}${x.reps ?? (x.durationSec ? x.durationSec + 's' : '')}`).join('  ')}
                </span>
                {ds.some((x) => x.isPR) && <Trophy size={12} className="inline ml-1 text-success" aria-label="recorde pessoal" />}
              </span>
            </button>
          );
        })}
      </div>
      {s.notes && <p className="mt-2 text-[13px] text-muted italic">{s.notes}</p>}
    </Card>
  );
}

function EditSessionSheet({ session, onClose }: { session: Session | null; onClose: () => void }) {
  const profile = useProfile();
  const [local, update] = useSessionEditor(session);
  if (!session || !local) return null;
  return (
    <Sheet
      open
      onClose={onClose}
      full
      title={`${local.workoutName} · ${formatLong(local.date).split(',')[1]}`}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => update({ ...local, status: local.status === 'completed' ? 'in_progress' : 'completed', finishedAt: local.status === 'completed' ? null : local.finishedAt ?? Date.now() })}>
            {local.status === 'completed' ? 'Marcar incompleto' : 'Marcar concluído'}
          </Button>
          <Button variant="primary" onClick={onClose}>
            Pronto
          </Button>
        </div>
      }
    >
      <input className="field mb-3" value={local.workoutName} onChange={(e) => update({ ...local, workoutName: e.target.value })} aria-label="Nome do treino" />
      <SessionView session={local} onChange={update} settings={{ ...profile.settings, autoStartTimer: false }} />
      <textarea className="field mt-3 text-[15px]" rows={2} placeholder="Observações da sessão" value={local.notes} onChange={(e) => update({ ...local, notes: e.target.value })} />
      <p className="mt-2 text-[13px] text-muted">Alterações são salvas automaticamente.</p>
    </Sheet>
  );
}
