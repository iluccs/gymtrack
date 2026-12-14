import { Check, ChevronLeft, ChevronRight, Settings as SettingsIcon, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Stat } from '../components/ExerciseHistorySheet';
import { Logo } from '../components/Logo';
import { SessionView } from '../components/SessionView';
import { SyncStatus } from '../components/SyncStatus';
import { Button, Card, Empty, IconButton, ListRow, NumField, SegmentBar, Sheet, Skeleton, confirmDialog, toast, type SegState } from '../components/ui';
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
  const isCurrentWeek = wStart === weekStart(today);
  const goalStates: SegState[] = Array.from({ length: goal }, (_, i) => (i < count ? 'done' : 'pending'));

  return (
    <div className="px-4 pb-6">
      <header className="pt-safe flex items-center justify-between pb-1">
        <Logo size={30} />
        <div className="flex items-center">
          <SyncStatus />
          <IconButton label="Abrir ajustes" onClick={() => goTo('ajustes')} className="-mr-2">
            <SettingsIcon size={22} />
          </IconButton>
        </div>
      </header>

      <div className="mt-4 px-1">
        <div className="text-[15px] text-muted">{formatLong(today)}</div>
        <h1 className="mt-0.5 font-display text-title1 font-bold">{profile.name ? `Olá, ${profile.name}.` : 'Olá!'}</h1>
      </div>

      {!profile.name && <ProfileSetupCard />}

      {/* Semana */}
      <section className="mt-5" aria-label="Semana">
        <div className="flex items-center justify-between">
          <IconButton label="Semana anterior" onClick={() => setWStart(addDays(wStart, -7))}>
            <ChevronLeft size={22} />
          </IconButton>
          <button
            type="button"
            className="min-h-[44px] px-3 text-[15px] font-semibold"
            onClick={() => {
              setWStart(weekStart(today));
              setDate(today);
            }}
            aria-label={isCurrentWeek ? 'Esta semana' : `Semana ${formatWeekRange(wStart)}, voltar para hoje`}
          >
            {isCurrentWeek ? 'Esta semana' : formatWeekRange(wStart)}
          </button>
          <IconButton label="Próxima semana" onClick={() => setWStart(addDays(wStart, 7))}>
            <ChevronRight size={22} />
          </IconButton>
        </div>
        <div className="mt-1 grid grid-cols-7 gap-0.5">
          {weekDates(wStart).map((d, i) => (
            <DayDot key={d} label={WEEKDAYS_SHORT[i]} day={Number(d.slice(8))} status={dayStatus(d, sessions, workouts)} selected={d === date} isToday={d === today} onClick={() => setDate(d)} />
          ))}
        </div>
        <div className="mt-4 px-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[15px]">
              <span className="font-semibold tnum" data-testid="week-count">
                {count} de {goal}
              </span>{' '}
              <span className="text-muted">treinos concluídos{isCurrentWeek ? ' nesta semana' : ''}</span>
            </p>
            {count >= goal && <span className="text-footnote font-semibold text-success">Meta atingida</span>}
          </div>
          <SegmentBar className="mt-2" states={goalStates} label={`${count} de ${goal} treinos da meta semanal`} />
        </div>
      </section>

      {active === undefined || all === undefined ? (
        <div className="mt-6 space-y-3" aria-busy="true" aria-label="Carregando treino">
          <Skeleton className="h-36 rounded-card" />
          <Skeleton className="h-16 rounded-card" />
          <Skeleton className="h-16 rounded-card" />
        </div>
      ) : !active?.program ? (
        <div className="mt-6">
          <Empty title="Nenhuma ficha cadastrada" text="Importe sua ficha (PDF, TXT, CSV, JSON ou texto colado) ou monte os treinos manualmente.">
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

/**
 * Dia da semana. Estados combináveis (seleção nunca esconde a conclusão):
 * concluído = verde com check; em andamento = número laranja + ponto; pendente = neutro;
 * descanso = discreto; selecionado = anel laranja; hoje = rótulo laranja.
 */
function DayDot({ label, day, status, selected, isToday, onClick }: { label: string; day: number; status: DayStatus; selected: boolean; isToday: boolean; onClick: () => void }) {
  const stateText = { done: 'concluído', progress: 'em andamento', pending: 'pendente', rest: 'descanso' }[status];
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 py-1 min-h-[44px] rounded-btn"
      aria-label={`${label} ${day}`}
      aria-description={`${stateText}${isToday ? ', hoje' : ''}`}
      aria-pressed={selected}
      data-status={status}
    >
      <span className={cn('text-[11px] font-semibold tracking-wide', isToday ? 'text-brand-text' : 'text-subtle')}>{label}</span>
      <span
        className={cn(
          'relative grid place-items-center w-10 h-10 rounded-full text-[15px] font-semibold tnum transition-colors duration-fast',
          status === 'done' && 'bg-success text-canvas',
          status === 'progress' && 'bg-brand/15 text-brand-text',
          status === 'pending' && 'bg-elevated text-fg',
          status === 'rest' && 'text-subtle',
          selected && 'ring-2 ring-brand ring-offset-2 ring-offset-canvas',
        )}
      >
        {status === 'done' ? <Check size={18} strokeWidth={3} aria-hidden="true" /> : day}
        {status === 'progress' && <span className="absolute -bottom-0.5 w-1.5 h-1.5 rounded-full bg-brand" aria-hidden="true" />}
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
  const [openIdx, setOpenIdx] = useState<number | null>(null);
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
  const isRest = !scheduled && !real && !pickedId;
  const prog = session ? sessionProgress(session) : { done: 0, total: 0, pct: 0 };
  const allDone = prog.total > 0 && prog.done === prog.total;
  const completed = real?.status === 'completed';
  const estMin = session && planned ? estimateMinutes(planned, profile.settings.defaultRestSec) : session ? estimateMinutes({ estimatedMin: null, exercises: session.exercises }, profile.settings.defaultRestSec) : 0;
  const hasData = !!real && real.exercises.some((e) => e.done || e.sets_log.some((x) => x.done));
  const nextIdx = session ? session.exercises.findIndex((e) => !e.done) : -1;
  const segStates: SegState[] = session ? session.exercises.map((e, i) => (e.done ? 'done' : i === nextIdx && hasData && !completed ? 'current' : 'pending')) : [];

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
    setOpenIdx(null);
    setSummary({ s: r.session, prs: r.prs });
  };

  const switchWorkout = async (w: Workout) => {
    setPicking(false);
    if (real && !hasData) await softDelete('sessions', real.id);
    setPickedId(w.id);
    setSessionId(null);
  };

  const canSwitch = (!real || !hasData) && workouts.length > 0;

  return (
    <div className="mt-6">
      {date !== today && <div className="px-1 pb-2 text-[15px] font-semibold">{formatLong(date)}</div>}

      {sorted.length > 1 && (
        <div className="mb-2 flex gap-1.5 overflow-x-auto no-scrollbar" role="tablist" aria-label="Sessões do dia">
          {sorted.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={real?.id === s.id}
              onClick={() => setSessionId(s.id)}
              className={cn('shrink-0 min-h-[36px] rounded-[10px] px-3 text-[13px] font-semibold whitespace-nowrap', real?.id === s.id ? 'bg-brand/15 text-brand-text' : 'bg-elevated text-muted')}
            >
              {s.workoutName}
            </button>
          ))}
        </div>
      )}

      {isRest ? (
        <Card className="p-5">
          <div className="text-footnote font-medium text-muted">{date === today ? 'Hoje' : formatLong(date)}</div>
          <h2 className="mt-1 font-display text-title3 font-semibold">Dia de descanso</h2>
          <p className="mt-1 text-[15px] text-muted">Nenhum treino programado. Se quiser treinar, escolha um treino.</p>
          <div className="mt-4 -mx-5 border-t border-line">
            {workouts.map((w) => (
              <ListRow key={w.id} label={w.name} value={`${w.exercises.length} exercícios`} onClick={() => switchWorkout(w)} className="border-b border-line last:border-b-0" />
            ))}
          </div>
        </Card>
      ) : session ? (
        <>
          <Card className="p-4" data-testid="today-card">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 truncate text-footnote font-medium text-muted">
                {date === today ? 'Treino de hoje' : 'Treino do dia'}
                {session.muscleGroups.length > 0 && ` · ${session.muscleGroups.join(', ')}`}
              </div>
              {completed ? (
                <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-footnote font-semibold text-success">
                  <Check size={15} strokeWidth={3} aria-hidden="true" /> Concluído
                </span>
              ) : real ? (
                <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-footnote font-semibold text-brand-text">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand" aria-hidden="true" /> Em andamento
                </span>
              ) : null}
            </div>
            <h2 className="mt-1 font-display text-title2 font-semibold leading-tight" data-testid="workout-name">
              {session.workoutName}
            </h2>
            <div className="mt-1 text-[14px] text-muted tnum">
              ~{estMin} min · {prog.total} exercícios
            </div>
            <SegmentBar className="mt-4" states={segStates} label={`${prog.done} de ${prog.total} exercícios concluídos`} />
            <div className="mt-2 flex items-baseline justify-between text-[14px] tnum">
              <span className="text-muted">
                <span className="font-semibold text-fg" data-testid="done-count">
                  {prog.done}/{prog.total}
                </span>{' '}
                exercícios
              </span>
              <span className="font-semibold" data-testid="day-pct">
                {prog.pct}%
              </span>
            </div>
            {!completed && nextIdx >= 0 && (
              <Button variant="primary" className="mt-4 w-full min-h-[50px] text-[16px]" onClick={() => setOpenIdx(nextIdx)} data-testid="start-workout">
                {hasData ? 'Continuar treino' : 'Iniciar treino'}
              </Button>
            )}
            {canSwitch && (
              <button type="button" className="mt-2 w-full min-h-[44px] text-[15px] font-semibold text-muted" onClick={() => setPicking(true)}>
                Trocar treino
              </button>
            )}
          </Card>

          <SessionView key={session.id} title="Exercícios" mode="screen" session={session} onChange={(s) => void update(s)} settings={profile.settings} openIndex={openIdx} onOpenIndex={setOpenIdx} onFinish={finish} />

          <div className="mt-5 grid gap-2">
            {allDone && !completed && (
              <Button variant="success" className="min-h-[52px] text-[16px]" onClick={finish} data-testid="finish">
                Finalizar treino
              </Button>
            )}
            {completed && real && (
              <Button
                onClick={async () => {
                  await update({ ...session, status: 'in_progress', finishedAt: null });
                  toast('Treino retomado');
                }}
              >
                Retomar ou editar treino
              </Button>
            )}
            <Button variant="ghost" onClick={markDone} data-testid="mark-day">
              {completed ? 'Desmarcar dia como concluído' : 'Marcar dia como concluído'}
            </Button>
          </div>
        </>
      ) : (
        <div className="space-y-3" aria-busy="true" aria-label="Preparando treino">
          <Skeleton className="h-40 rounded-card" />
          <Skeleton className="h-48 rounded-card" />
        </div>
      )}

      <Sheet open={picking} onClose={() => setPicking(false)} title="Escolher treino">
        <div className="group-list">
          {workouts.map((w) => (
            <ListRow key={w.id} label={w.name} value={`${w.exercises.length} exercícios`} onClick={() => switchWorkout(w)} />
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
    <Sheet
      open
      onClose={onClose}
      title="Treino concluído"
      footer={
        <Button variant="primary" className="w-full" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      <div data-testid="summary">
        <div className="flex items-center gap-3">
          <span className="grid place-items-center w-10 h-10 rounded-full bg-success text-canvas shrink-0" aria-hidden="true">
            <Check size={22} strokeWidth={3} />
          </span>
          <div className="min-w-0">
            <div className="font-display text-title3 font-semibold truncate">{s.workoutName}</div>
            <div className="text-[14px] text-muted">{formatLong(s.date)}</div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Stat label="Duração" value={dur > 0 && dur < 6 * 3600 ? formatDuration(dur) : '—'} />
          <Stat label="Exercícios" value={`${s.exercises.filter((e) => e.done).length}/${s.exercises.length}`} />
          <Stat label="Séries" value={String(sets)} />
          <Stat label="Volume" value={`${fmtNum(vol, 0)} kg`} />
          {cardio > 0 && <Stat label="Aeróbico" value={`${cardio} min`} />}
        </div>
        <h3 className="mt-6 mb-2 font-display text-[17px] font-semibold">Recordes pessoais</h3>
        {prs.length === 0 ? (
          <p className="text-[15px] text-muted">Nenhum recorde novo nesta sessão.</p>
        ) : (
          <div className="group-list">
            {prs.map((p) => (
              <div key={p.setId} className="flex items-center gap-3 px-4 py-3">
                <Trophy size={18} className="text-success shrink-0" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[15px] truncate">{p.exercise}</div>
                  <div className="text-[13px] text-muted tnum">
                    {p.type}: {fmtNum(p.value, 1)}
                    {p.type === 'repetições' ? '' : ' kg'} {p.previous !== null && `(antes ${fmtNum(p.previous, 1)})`}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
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
      <Card className="mt-4 p-4" data-testid="profile-setup">
        <div className="font-semibold text-[16px]">Complete seu perfil</div>
        <p className="mt-1 text-[15px] text-muted">Nome, medidas, objetivo e meta semanal.</p>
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
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="ps-name">
              Nome
            </label>
            <input id="ps-name" className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="given-name" />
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
            <label className="label" htmlFor="ps-goal">
              Objetivo
            </label>
            <input id="ps-goal" className="field" value={goal} onChange={(e) => setGoal(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="ps-groups">
              Grupos musculares prioritários
            </label>
            <input id="ps-groups" className="field" value={groups} onChange={(e) => setGroups(e.target.value)} placeholder="Ex.: Peito, Glúteos" />
          </div>
          <p className="text-[13px] text-muted">Tudo pode ser alterado depois em Ajustes.</p>
        </div>
      </Sheet>
    </>
  );
}
