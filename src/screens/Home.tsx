import { Check, ChevronLeft, ChevronRight, Clock, Dumbbell, Flag, Flame, Moon, RotateCcw, Trophy, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Stat } from '../components/ExerciseHistorySheet';
import { SessionView } from '../components/SessionView';
import { Button, Card, Empty, NumField, ProgressBar, Sheet, confirmDialog, toast } from '../components/ui';
import { put, softDelete } from '../lib/db';
import { WEEKDAYS_SHORT, addDays, formatDuration, formatLong, formatWeekRange, todayISO, weekDates, weekStart } from '../lib/dates';
import { useActiveProgram, useAllSessions, useProfile } from '../lib/hooks';
import {
  buildSession,
  completedDates,
  dayStatus,
  doneSets,
  estimateMinutes,
  finishSession,
  sessionProgress,
  sessionVolume,
  weekCompletedCount,
  weekStreak,
  workoutForDate,
  type DayStatus,
  type PR,
} from '../lib/repo';
import type { Session, Workout } from '../lib/types';
import { useSessionEditor } from '../lib/useSessionEditor';
import { cn, fmtNum } from '../lib/util';

export function Home({ goTo }: { goTo: (tab: string) => void }) {
  const profile = useProfile();
  const active = useActiveProgram();
  const all = useAllSessions();
  const [today, setToday] = useState(todayISO());
  const [date, setDate] = useState(today);
  const [wStart, setWStart] = useState(weekStart(today));

  // Atualiza o "hoje" ao virar o dia / ao voltar ao app
  useEffect(() => {
    const upd = () => {
      const t = todayISO();
      setToday((old) => {
        if (old !== t) {
          setDate(t);
          setWStart(weekStart(t));
        }
        return t;
      });
    };
    const i = setInterval(upd, 30_000);
    document.addEventListener('visibilitychange', upd);
    return () => {
      clearInterval(i);
      document.removeEventListener('visibilitychange', upd);
    };
  }, []);

  const workouts = active?.workouts ?? [];
  const sessions = all ?? [];
  const done = useMemo(() => completedDates(sessions), [sessions]);
  const goal = profile.weeklyGoal || 5;
  const count = weekCompletedCount(wStart, done);
  const pct = Math.min(100, Math.round((count / goal) * 100));
  const streak = weekStreak(done, goal, today);
  const isCurrentWeek = wStart === weekStart(today);

  if (active === undefined || all === undefined) return <div className="p-6 text-ink-400">Carregando…</div>;

  return (
    <div className="px-4 pb-6">
      <header className="pt-safe flex items-end justify-between pb-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-brand">RepLog</div>
          <h1 className="font-display text-2xl font-bold">{profile.name ? `Olá, ${profile.name}` : 'Olá!'}</h1>
        </div>
        <div className="flex items-center gap-1.5 rounded-full bg-ink-900 border border-ink-700/60 px-3 py-1.5 text-sm font-semibold" title="Semanas seguidas com a meta atingida">
          <Flame size={16} className="text-brand" /> {streak} {streak === 1 ? 'semana' : 'semanas'}
        </div>
      </header>

      {!profile.name && <ProfileSetupCard />}

      {/* Acompanhamento semanal */}
      <Card className="p-3">
        <div className="flex items-center justify-between mb-2">
          <button className="grid place-items-center w-9 h-9 rounded-full active:bg-ink-800" aria-label="Semana anterior" onClick={() => setWStart(addDays(wStart, -7))}>
            <ChevronLeft size={20} />
          </button>
          <button className="text-sm font-semibold" onClick={() => { setWStart(weekStart(today)); setDate(today); }}>
            {isCurrentWeek ? 'Esta semana' : formatWeekRange(wStart)}
          </button>
          <button className="grid place-items-center w-9 h-9 rounded-full active:bg-ink-800" aria-label="Próxima semana" onClick={() => setWStart(addDays(wStart, 7))}>
            <ChevronRight size={20} />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {weekDates(wStart).map((d, i) => (
            <DayDot key={d} label={WEEKDAYS_SHORT[i]} day={Number(d.slice(8))} status={dayStatus(d, sessions, workouts)} selected={d === date} isToday={d === today} onClick={() => setDate(d)} />
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <ProgressBar pct={pct} className="flex-1" />
          <span className="text-sm font-bold tabular-nums" data-testid="week-count">
            {count}/{goal}
          </span>
          <span className="text-xs text-ink-400 tabular-nums w-9 text-right">{pct}%</span>
        </div>
      </Card>

      {!active?.program ? (
        <div className="mt-5">
          <Empty icon={<Upload size={22} />} title="Nenhuma ficha cadastrada" text="Importe sua ficha (PDF, TXT, CSV, JSON ou texto colado) ou monte os treinos manualmente.">
            <Button variant="primary" onClick={() => goTo('treinos')}>
              Importar ficha
            </Button>
          </Empty>
        </div>
      ) : (
        <DayPanel key={date} date={date} today={today} workouts={workouts} sessions={sessions.filter((s) => s.date === date)} />
      )}
    </div>
  );
}

function DayDot({ label, day, status, selected, isToday, onClick }: { label: string; day: number; status: DayStatus; selected: boolean; isToday: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={cn('flex flex-col items-center gap-1 rounded-xl py-1.5 transition', selected ? 'bg-ink-800' : '')} aria-label={`${label} ${day}`} data-status={status}>
      <span className={cn('text-[10px] font-bold', isToday ? 'text-brand' : 'text-ink-400')}>{label}</span>
      <span
        className={cn(
          'grid place-items-center w-9 h-9 rounded-full text-sm font-bold tabular-nums',
          status === 'done' && 'bg-brand text-black',
          status === 'progress' && 'border-2 border-brand text-brand',
          status === 'pending' && 'bg-ink-800 text-ink-400',
          status === 'rest' && 'bg-ink-800/50 text-ink-400',
        )}
      >
        {status === 'done' ? <Check size={18} strokeWidth={3} /> : status === 'rest' ? <Moon size={15} /> : day}
      </span>
    </button>
  );
}

function DayPanel({ date, today, workouts, sessions }: { date: string; today: string; workouts: Workout[]; sessions: Session[] }) {
  const profile = useProfile();
  const scheduled = workoutForDate(date, workouts);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [summary, setSummary] = useState<{ s: Session; prs: PR[] } | null>(null);
  const sorted = [...sessions].sort((a, b) => b.startedAt - a.startedAt);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const real = sorted.find((s) => s.id === sessionId) ?? sorted[0] ?? null;
  const planned = pickedId ? workouts.find((w) => w.id === pickedId) ?? null : scheduled;

  // Rascunho (ainda não gravado) do treino planejado; é gravado na primeira interação.
  const [draft, setDraft] = useState<Session | null>(null);
  useEffect(() => {
    let alive = true;
    if (real || !planned) {
      setDraft(null);
      return;
    }
    void buildSession(date, planned).then((d) => alive && setDraft(d));
    return () => {
      alive = false;
    };
  }, [real?.id, planned?.id, planned?.updatedAt, date]); // eslint-disable-line react-hooks/exhaustive-deps

  const [session, update] = useSessionEditor(real ?? draft);
  const isDraft = !!session && !real;
  const isRest = !scheduled && !real && !pickedId;
  const prog = session ? sessionProgress(session) : { done: 0, total: 0, pct: 0 };
  const allDone = prog.total > 0 && prog.done === prog.total;
  const completed = real?.status === 'completed';
  const estMin = session && planned ? estimateMinutes(planned, profile.settings.defaultRestSec) : session ? estimateMinutes({ estimatedMin: null, exercises: session.exercises }, profile.settings.defaultRestSec) : 0;
  const hasData = !!real && real.exercises.some((e) => e.done || e.sets_log.some((x) => x.done));

  const markDone = async () => {
    if (!session) return;
    if (completed) {
      if (await confirmDialog({ title: 'Desmarcar este dia?', message: 'O treino volta a ficar em andamento. Nenhum registro é apagado.', confirmLabel: 'Desmarcar' })) {
        if (session.manual && !hasData) {
          await softDelete('sessions', session.id);
          setDraft(null);
        } else await update({ ...session, status: 'in_progress', finishedAt: null });
        toast('Dia desmarcado');
      }
      return;
    }
    if (prog.total && !allDone) {
      const ok = await confirmDialog({
        title: 'Marcar dia como concluído?',
        message: `Ainda há ${prog.total - prog.done} exercício(s) pendente(s). Eles continuarão sem registro (nada será inventado).`,
        confirmLabel: 'Marcar concluído',
      });
      if (!ok) return;
    }
    await update({ ...session, status: 'completed', finishedAt: Date.now(), manual: real ? session.manual || !allDone : true });
    toast('Dia marcado como concluído');
  };

  const finish = async () => {
    if (!session) return;
    await update(session);
    const r = await finishSession(session);
    setSummary({ s: r.session, prs: r.prs });
  };

  const switchWorkout = async (w: Workout) => {
    setPicking(false);
    if (real && !hasData) await softDelete('sessions', real.id);
    setPickedId(w.id);
    setSessionId(null);
  };

  return (
    <div className="mt-5">
      <div className="flex items-baseline justify-between px-1">
        <div className="text-sm text-ink-400">
          {date === today ? 'Hoje · ' : ''}
          {formatLong(date)}
        </div>
        {(!real || !hasData) && workouts.length > 0 && (
          <button className="text-xs font-semibold text-brand py-1" onClick={() => setPicking(true)}>
            {isRest ? 'Treinar mesmo assim' : 'Trocar treino'}
          </button>
        )}
      </div>

      {sorted.length > 1 && (
        <div className="mt-2 flex gap-1.5 overflow-x-auto no-scrollbar">
          {sorted.map((s) => (
            <button key={s.id} onClick={() => setSessionId(s.id)} className={cn('rounded-full px-3 py-1.5 text-xs font-semibold border whitespace-nowrap', real?.id === s.id ? 'bg-brand text-black border-brand' : 'bg-ink-800 border-ink-700 text-ink-400')}>
              {s.workoutName}
            </button>
          ))}
        </div>
      )}

      {isRest ? (
        <Card className="mt-2 p-5 text-center">
          <div className="mx-auto grid place-items-center w-12 h-12 rounded-full bg-ink-800 text-ink-400">
            <Moon size={22} />
          </div>
          <div className="mt-3 font-display text-xl font-bold">Dia de descanso</div>
          <p className="mt-1 text-sm text-ink-400">Recuperação também é treino. Se quiser, inicie outro treino abaixo.</p>
          <div className="mt-4 grid gap-2">
            {workouts.map((w) => (
              <Button key={w.id} onClick={() => switchWorkout(w)} className="justify-between">
                <span>{w.name}</span>
                <span className="text-xs text-ink-400">{w.exercises.length} exercícios</span>
              </Button>
            ))}
          </div>
        </Card>
      ) : session ? (
        <>
          <Card className="mt-2 p-4" data-testid="today-card">
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <h2 className="font-display text-xl font-bold leading-tight" data-testid="workout-name">
                  {session.workoutName}
                </h2>
                {session.muscleGroups.length > 0 && <div className="mt-0.5 text-sm text-ink-400">{session.muscleGroups.join(' · ')}</div>}
              </div>
              {completed && (
                <span className="flex items-center gap-1 rounded-full bg-brand text-black px-2.5 py-1 text-xs font-bold">
                  <Check size={14} strokeWidth={3} /> Concluído
                </span>
              )}
              {!completed && real && <span className="rounded-full border border-brand text-brand px-2.5 py-1 text-xs font-bold">Em andamento</span>}
            </div>
            <div className="mt-3 flex gap-4 text-xs text-ink-400">
              <span className="flex items-center gap-1">
                <Clock size={14} /> ~{estMin} min
              </span>
              <span className="flex items-center gap-1">
                <Dumbbell size={14} /> {prog.total} exercícios
              </span>
              <span className="flex items-center gap-1 font-semibold text-ink-100" data-testid="done-count">
                <Check size={14} /> {prog.done}/{prog.total}
              </span>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <ProgressBar pct={prog.pct} className="flex-1" />
              <span className="text-sm font-bold tabular-nums" data-testid="day-pct">
                {prog.pct}%
              </span>
            </div>
            {isDraft && <p className="mt-3 text-xs text-ink-400">Marque uma série ou exercício para começar — tudo é salvo automaticamente.</p>}
          </Card>

          <div className="mt-3">
            <SessionView key={session.id} session={session} onChange={(s) => void update(s)} settings={profile.settings} />
          </div>

          <div className="mt-4 grid gap-2">
            {allDone && !completed && (
              <Button variant="primary" className="py-4 text-base" onClick={finish} data-testid="finish">
                <Flag size={18} /> Finalizar treino
              </Button>
            )}
            {completed && real && (
              <Button onClick={async () => { await update({ ...session, status: 'in_progress', finishedAt: null }); toast('Treino retomado'); }}>
                <RotateCcw size={16} /> Retomar / editar treino
              </Button>
            )}
            <Button variant="ghost" onClick={markDone} data-testid="mark-day">
              {completed ? 'Desmarcar dia como concluído' : 'Marcar dia como concluído'}
            </Button>
          </div>
        </>
      ) : (
        <Card className="mt-2 p-5 text-sm text-ink-400">Preparando treino…</Card>
      )}

      <Sheet open={picking} onClose={() => setPicking(false)} title="Escolher treino">
        <div className="grid gap-2">
          {workouts.map((w) => (
            <Button key={w.id} onClick={() => switchWorkout(w)} className="justify-between">
              <span>{w.name}</span>
              <span className="text-xs text-ink-400">{w.exercises.length} exercícios</span>
            </Button>
          ))}
        </div>
      </Sheet>
      <SummarySheet data={summary} onClose={() => setSummary(null)} />
    </div>
  );
}

function SummarySheet({ data, onClose }: { data: { s: Session; prs: PR[] } | null; onClose: () => void }) {
  if (!data) return null;
  const { s, prs } = data;
  const dur = s.finishedAt ? (s.finishedAt - s.startedAt) / 1000 : 0;
  const sets = s.exercises.reduce((a, e) => a + doneSets(e).length, 0);
  const vol = sessionVolume(s);
  const cardio = s.exercises.reduce((a, e) => a + (e.kind === 'cardio' && e.done ? e.cardio?.durationMin ?? 0 : 0), 0);
  return (
    <Sheet open onClose={onClose} title="Treino concluído 🎉" footer={<Button variant="primary" className="w-full" onClick={onClose}>Fechar</Button>}>
      <div data-testid="summary">
        <div className="font-display text-xl font-bold">{s.workoutName}</div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Stat label="Duração" value={dur > 0 && dur < 6 * 3600 ? formatDuration(dur) : '—'} />
          <Stat label="Exercícios" value={`${s.exercises.filter((e) => e.done).length}/${s.exercises.length}`} />
          <Stat label="Séries" value={String(sets)} />
          <Stat label="Volume" value={`${fmtNum(vol, 0)} kg`} />
          {cardio > 0 && <Stat label="Aeróbico" value={`${cardio} min`} />}
        </div>
        <div className="mt-4">
          <div className="text-xs font-bold uppercase tracking-wider text-ink-400 mb-2">Recordes pessoais</div>
          {prs.length === 0 ? (
            <p className="text-sm text-ink-400">Nenhum recorde novo desta vez. Consistência é o que constrói resultado.</p>
          ) : (
            <div className="space-y-2">
              {prs.map((p) => (
                <div key={p.setId} className="flex items-center gap-3 rounded-xl bg-brand/10 border border-brand/30 p-3">
                  <Trophy size={20} className="text-brand" />
                  <div className="flex-1">
                    <div className="font-semibold text-sm">{p.exercise}</div>
                    <div className="text-xs text-ink-400">
                      {p.type}: {fmtNum(p.value, 1)}
                      {p.type === 'repetições' ? '' : ' kg'} {p.previous !== null && `(antes ${fmtNum(p.previous, 1)})`}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function ProfileSetupCard() {
  const profile = useProfile();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [height, setHeight] = useState<number | null>(null);
  const [weight, setWeight] = useState<number | null>(null);
  const [goal, setGoal] = useState('Hipertrofia muscular');
  const [groups, setGroups] = useState('');
  const [freq, setFreq] = useState<number | null>(5);
  return (
    <>
      <Card className="mb-3 p-4 border-brand/40 bg-brand/5" data-testid="profile-setup">
        <div className="font-semibold">Complete seu perfil</div>
        <p className="mt-1 text-sm text-ink-400">Nome, medidas, objetivo e meta semanal. Leva 30 segundos.</p>
        <Button variant="primary" className="mt-3 w-full" onClick={() => setOpen(true)}>
          Preencher perfil
        </Button>
      </Card>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Seu perfil"
        footer={
          <Button
            variant="primary"
            className="w-full"
            disabled={!name.trim()}
            onClick={async () => {
              await put('profile', {
                ...profile,
                name: name.trim(),
                heightCm: height ?? 0,
                startWeightKg: weight ?? 0,
                goal: goal.trim(),
                priorityGroups: groups.split(',').map((g) => g.trim()).filter(Boolean),
                weeklyGoal: Math.min(7, Math.max(1, Math.round(freq ?? 5))),
              });
              setOpen(false);
              toast('Perfil salvo');
            }}
          >
            Salvar
          </Button>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="label">Nome</label>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="label">Altura (cm)</label>
              <NumField label="Altura" value={height} onChange={setHeight} />
            </div>
            <div>
              <label className="label">Peso (kg)</label>
              <NumField label="Peso" value={weight} onChange={setWeight} />
            </div>
            <div>
              <label className="label">Treinos/sem.</label>
              <NumField label="Treinos por semana" value={freq} onChange={setFreq} decimal={false} />
            </div>
          </div>
          <div>
            <label className="label">Objetivo</label>
            <input className="field" value={goal} onChange={(e) => setGoal(e.target.value)} />
          </div>
          <div>
            <label className="label">Grupos musculares prioritários</label>
            <input className="field" value={groups} onChange={(e) => setGroups(e.target.value)} placeholder="Ex.: Peito, Glúteos" />
          </div>
          <p className="text-xs text-ink-400">Tudo pode ser alterado depois em Ajustes.</p>
        </div>
      </Sheet>
    </>
  );
}
