import { Trash2, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Stat } from '../components/ExerciseHistorySheet';
import { Button, Card, Chip, NumField, Section, Segmented, Sheet, Skeleton, confirmDialog, toast } from '../components/ui';
import { put, softDelete } from '../lib/db';
import { MONTHS, addDays, formatShort, todayISO, weekStart } from '../lib/dates';
import { useActiveProgram, useAllSessions, useMeasurements, useProfile } from '../lib/hooks';
import { bestOf, completedDates, doneSets, e1rm, exerciseVolume, weekStreak, type ExercisePerf } from '../lib/repo';
import type { BodyMeasurement, Session } from '../lib/types';
import { cn, fmtNum, normalizeName, uid } from '../lib/util';

type Range = 7 | 30 | 90 | 0;

function useChartColors() {
  const dark = useProfile().settings.theme !== 'light';
  return dark
    ? { brand: '#FF7825', success: '#34D399', grid: '#292C32', tick: '#A1A1AA', tipBg: '#1B1D21', tipBorder: '#292C32', text: '#F5F5F5', muted: '#777B84' }
    : { brand: '#E8661A', success: '#047857', grid: '#E2E4E8', tick: '#61656D', tipBg: '#FFFFFF', tipBorder: '#E2E4E8', text: '#17181B', muted: '#8A8E96' };
}

function ChartBox({ children, h = 180 }: { children: React.ReactElement; h?: number }) {
  return (
    <div style={{ height: h }} className="-ml-3">
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

function axes(c: ReturnType<typeof useChartColors>, unit = '') {
  return [
    <CartesianGrid key="g" stroke={c.grid} vertical={false} />,
    <XAxis key="x" dataKey="label" tick={{ fill: c.tick, fontSize: 11 }} tickLine={false} axisLine={{ stroke: c.grid }} minTickGap={12} />,
    <YAxis key="y" tick={{ fill: c.tick, fontSize: 11 }} tickLine={false} axisLine={false} width={44} allowDecimals={false} unit={unit} />,
    <Tooltip
      key="t"
      cursor={{ fill: c.grid, opacity: 0.4, stroke: c.tick, strokeDasharray: '3 3' }}
      contentStyle={{ background: c.tipBg, border: `1px solid ${c.tipBorder}`, borderRadius: 12, fontSize: 12, color: c.text }}
      labelStyle={{ color: c.tick, marginBottom: 2 }}
      formatter={(v: unknown) => [typeof v === 'number' ? fmtNum(v, 1) + (unit ? ` ${unit.trim()}` : '') : String(v), '']}
      separator=""
    />,
  ];
}

interface WeekAgg {
  start: string;
  label: string;
  workouts: number;
  volume: number;
  sets: number;
  cardioMin: number;
}

function aggregateWeeks(sessions: Session[], from: string, to: string): WeekAgg[] {
  const out: WeekAgg[] = [];
  for (let ws = weekStart(from); ws <= to; ws = addDays(ws, 7)) {
    const we = addDays(ws, 6);
    const ss = sessions.filter((s) => s.date >= ws && s.date <= we);
    out.push({
      start: ws,
      label: formatShort(ws),
      workouts: new Set(ss.filter((s) => s.status === 'completed').map((s) => s.date)).size,
      volume: Math.round(ss.reduce((a, s) => a + s.exercises.reduce((b, e) => b + (e.kind === 'cardio' ? 0 : exerciseVolume(e)), 0), 0)),
      sets: ss.reduce((a, s) => a + s.exercises.reduce((b, e) => b + doneSets(e).length, 0), 0),
      cardioMin: ss.reduce((a, s) => a + s.exercises.reduce((b, e) => b + (e.kind === 'cardio' && e.done ? e.cardio?.durationMin ?? 0 : 0), 0), 0),
    });
  }
  return out;
}

function perfByExercise(sessions: Session[]): Map<string, { name: string; group: string; perfs: ExercisePerf[] }> {
  const m = new Map<string, { name: string; group: string; perfs: ExercisePerf[] }>();
  for (const s of sessions)
    for (const ex of s.exercises) {
      if (ex.kind === 'cardio' || !doneSets(ex).length) continue;
      const k = normalizeName(ex.name);
      const cur = m.get(k) ?? { name: ex.name, group: ex.muscleGroup, perfs: [] };
      cur.perfs.push({ date: s.date, sessionId: s.id, ex });
      if (!cur.group && ex.muscleGroup) cur.group = ex.muscleGroup;
      m.set(k, cur);
    }
  for (const v of m.values()) v.perfs.sort((a, b) => (a.date < b.date ? -1 : 1));
  return m;
}

function topWeight(p: ExercisePerf): number | null {
  const w = doneSets(p.ex).map((s) => s.weight ?? 0);
  const max = Math.max(0, ...w);
  return max > 0 ? max : null;
}
function topE1rm(p: ExercisePerf): number | null {
  const v = doneSets(p.ex).filter((s) => s.weight && s.reps).map((s) => e1rm(s.weight!, s.reps!));
  return v.length ? Math.round(Math.max(...v) * 10) / 10 : null;
}
function topReps(p: ExercisePerf): number | null {
  const r = doneSets(p.ex).map((s) => s.reps ?? 0);
  const max = Math.max(0, ...r);
  return max || null;
}

export default function Progress() {
  const all = useAllSessions();
  const profile = useProfile();
  const measures = useMeasurements() ?? [];
  const c = useChartColors();
  const active = useActiveProgram();
  const [range, setRange] = useState<Range>(30);
  const [exKey, setExKey] = useState<string | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [metric, setMetric] = useState<keyof typeof METRICS>('weightKg');
  const today = todayISO();
  const sessions = all ?? [];
  const firstDate = sessions.reduce((a, s) => (s.date < a ? s.date : a), today);
  const from = range ? addDays(today, -(range - 1)) : firstDate;
  const inRange = useMemo(() => sessions.filter((s) => s.date >= from && s.date <= today), [sessions, from, today]);
  const weeks = useMemo(() => aggregateWeeks(sessions, from, today), [sessions, from, today]);
  const byEx = useMemo(() => perfByExercise(inRange), [inRange]);
  const byExAll = useMemo(() => perfByExercise(sessions), [sessions]);
  const priority = profile.priorityGroups.map((g) => normalizeName(g));
  const isPriority = (g: string) => priority.includes(normalizeName(g));

  const exList = [...byEx.entries()].sort((a, b) => Number(isPriority(b[1].group)) - Number(isPriority(a[1].group)) || b[1].perfs.length - a[1].perfs.length);
  const selKey = exKey && byEx.has(exKey) ? exKey : exList[0]?.[0] ?? null;
  const sel = selKey ? byEx.get(selKey)! : null;
  const selData = sel ? sel.perfs.map((p) => ({ label: formatShort(p.date), carga: topWeight(p), e1rm: topE1rm(p), reps: topReps(p) })) : [];
  const selHasWeight = selData.some((d) => d.carga);

  const months = useMemo(() => {
    const m = new Map<string, number>();
    const done = new Set(inRange.filter((s) => s.status === 'completed').map((s) => s.date));
    for (const d of done) m.set(d.slice(0, 7), (m.get(d.slice(0, 7)) ?? 0) + 1);
    return [...m.entries()].sort().map(([k, v]) => ({ label: `${MONTHS[Number(k.slice(5)) - 1].slice(0, 3)}/${k.slice(2, 4)}`, treinos: v }));
  }, [inRange]);

  const setsByGroup = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of inRange) for (const e of s.exercises) {
      const n = e.kind === 'cardio' ? 0 : doneSets(e).length;
      if (n) m.set(e.muscleGroup || 'Outros', (m.get(e.muscleGroup || 'Outros') ?? 0) + n);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([label, series]) => ({ label, series }));
  }, [inRange]);

  const prs = [...byExAll.values()]
    .map((v) => ({ name: v.name, group: v.group, best: bestOf(v.perfs) }))
    .filter((x) => x.best.maxWeight !== null || x.best.maxReps !== null)
    .sort((a, b) => Number(isPriority(b.group)) - Number(isPriority(a.group)) || ((a.best.date ?? '') < (b.best.date ?? '') ? 1 : -1));

  const thisW = aggregateWeeks(sessions, weekStart(today), today)[0];
  const lastW = aggregateWeeks(sessions, addDays(weekStart(today), -7), addDays(weekStart(today), -1))[0];
  const totalCompleted = new Set(inRange.filter((s) => s.status === 'completed').map((s) => s.date)).size;
  const totalCardio = weeks.reduce((a, w) => a + w.cardioMin, 0);
  const days = range || Math.max(1, Math.round((Date.parse(today) - Date.parse(firstDate)) / 86400000) + 1);

  const mData = measures.filter((m) => m[metric] !== null && (!range || m.date >= from)).map((m) => ({ label: formatShort(m.date), v: m[metric] as number }));

  if (all === undefined)
    return (
      <div className="px-4 pt-safe space-y-3" aria-busy="true" aria-label="Carregando evolução">
        <Skeleton className="mt-3 h-8 w-40" />
        <Skeleton className="h-10" />
        <Skeleton className="h-24 rounded-card" />
        <Skeleton className="h-52 rounded-card" />
      </div>
    );

  // Consistência: treinos concluídos ÷ meta semanal no período (dados reais, sem projeção).
  const goal = profile.weeklyGoal || 5;
  const weeksInRange = Math.max(1, days / 7);
  const consistency = Math.min(100, Math.round((totalCompleted / (goal * weeksInRange)) * 100));
  const streak = weekStreak(completedDates(sessions), goal, today);
  const totalVolume = weeks.reduce((a, w) => a + w.volume, 0);
  // Séries planejadas por grupo (ficha ativa) × semanas do período
  const plannedPerWeek = (g: string) =>
    (active?.workouts ?? []).reduce((a, w) => a + w.exercises.filter((e) => normalizeName(e.muscleGroup) === normalizeName(g)).reduce((b, e) => b + (e.kind === 'cardio' ? 0 : e.sets ?? 0), 0), 0);
  const doneByGroup = (g: string) => setsByGroup.find((x) => normalizeName(x.label) === normalizeName(g))?.series ?? 0;

  return (
    <div className="px-4 pb-6">
      <header className="pt-safe pb-3">
        <h1 className="mt-3 font-display text-title1 font-bold">Evolução</h1>
      </header>
      <div className="mt-1">
        <Segmented<Range>
          label="Período"
          value={range}
          onChange={setRange}
          options={([7, 30, 90, 0] as Range[]).map((r) => ({ value: r, label: r ? `${r} dias` : 'Tudo' }))}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label="Treinos concluídos" value={String(totalCompleted)} />
        <Stat label="Consistência" value={`${consistency}%`} tone={consistency >= 100 ? 'success' : undefined} />
        <Stat label="Volume" value={`${fmtNum(totalVolume / 1000, 1)} t`} />
        <Stat label="Sequência" value={`${streak} ${streak === 1 ? 'semana' : 'semanas'}`} tone={streak > 0 ? 'success' : undefined} />
      </div>
      <p className="mt-2 px-1 text-[13px] text-subtle">
        Consistência: treinos concluídos em relação à meta de {goal} por semana. Sequência: semanas seguidas com a meta atingida.
        {totalCardio > 0 ? ` Aeróbico no período: ${totalCardio} min.` : ''}
      </p>

      {profile.priorityGroups.length > 0 && (
      <Section title="Grupos prioritários">
        {profile.priorityGroups.map((g) => {
          const exs = [...byEx.values()].filter((v) => normalizeName(v.group) === normalizeName(g));
          return (
            <Card key={g} className="p-4 mb-2">
              <GroupBar group={g} done={doneByGroup(g)} planned={Math.round(plannedPerWeek(g) * weeksInRange)} />
              {exs.length === 0 ? (
                <p className="mt-3 text-[14px] text-muted">Sem registros no período.</p>
              ) : (
                <div className="mt-3 space-y-1">
                  {exs.map((v) => {
                    const ws = v.perfs.map(topWeight).filter((x): x is number => x !== null);
                    const rs = v.perfs.map(topReps).filter((x): x is number => x !== null);
                    const useW = ws.length > 0;
                    const first = useW ? ws[0] : rs[0];
                    const last = useW ? ws[ws.length - 1] : rs[rs.length - 1];
                    const delta = last - first;
                    return (
                      <button key={v.name} className="w-full flex min-h-[40px] items-center gap-2 text-left" onClick={() => setExKey(normalizeName(v.name))}>
                        <span className="flex-1 text-[14px] truncate">{v.name}</span>
                        <span className="text-[13px] text-muted tnum">
                          {fmtNum(first, 1)} → <b className="text-fg font-semibold">{fmtNum(last, 1)}</b> {useW ? 'kg' : 'reps'}
                        </span>
                        <span className={cn('w-12 text-right text-[13px] font-semibold tnum', delta > 0 ? 'text-success' : 'text-subtle')}>
                          {delta > 0 ? '+' : ''}
                          {delta === 0 ? '=' : fmtNum(delta, 1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          );
        })}
      </Section>
      )}

      <Section title="Carga por exercício">
        {!sel ? (
          <Card className="p-4 text-[15px] text-muted">Registre séries com carga para ver a evolução.</Card>
        ) : (
          <Card className="p-3">
            <select className="field mb-3 text-[15px]" value={selKey ?? ''} onChange={(e) => setExKey(e.target.value)} aria-label="Exercício">
              {exList.map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name}
                </option>
              ))}
            </select>
            <ChartBox>
              <LineChart data={selData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                {axes(c, selHasWeight ? ' kg' : '')}
                {selHasWeight ? (
                  <>
                    <Line type="monotone" dataKey="e1rm" name="1RM estimado" stroke={c.muted} strokeWidth={2} strokeDasharray="4 3" dot={false} connectNulls />
                    <Line type="monotone" dataKey="carga" name="Carga máxima" stroke={c.brand} strokeWidth={2} dot={{ r: 4, fill: c.brand, strokeWidth: 2, stroke: c.tipBg }} activeDot={{ r: 6 }} connectNulls />
                  </>
                ) : (
                  <Line type="monotone" dataKey="reps" name="Repetições" stroke={c.brand} strokeWidth={2} dot={{ r: 4, fill: c.brand }} connectNulls />
                )}
              </LineChart>
            </ChartBox>
            {selHasWeight && (
              <div className="mt-2 flex gap-4 text-[11px] text-muted">
                <span className="flex items-center gap-1.5"><span className="w-4 h-0.5" style={{ background: c.brand }} /> Carga máxima</span>
                <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed" style={{ borderColor: c.muted }} /> 1RM estimado</span>
              </div>
            )}
          </Card>
        )}
      </Section>

      <Section title="Volume semanal (kg × reps)">
        <Card className="p-3">
          <ChartBox>
            <BarChart data={weeks} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              {axes(c)}
              <Bar dataKey="volume" name="Volume" fill={c.brand} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ChartBox>
        </Card>
      </Section>

      <Section title="Treinos concluídos por semana">
        <Card className="p-3">
          <ChartBox h={160}>
            <BarChart data={weeks} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              {axes(c)}
              <ReferenceLine y={profile.weeklyGoal} stroke={c.tick} strokeDasharray="4 4" label={{ value: `meta ${profile.weeklyGoal}`, fill: c.tick, fontSize: 10, position: 'insideTopRight' }} />
              <Bar dataKey="workouts" name="Treinos" fill={c.success} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ChartBox>
        </Card>
      </Section>

      {months.length > 0 && (
        <Section title="Treinos por mês">
          <Card className="p-3">
            <ChartBox h={150}>
              <BarChart data={months} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                {axes(c)}
                <Bar dataKey="treinos" name="Treinos" fill={c.success} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ChartBox>
          </Card>
        </Section>
      )}

      <Section title="Séries por grupo muscular">
        <Card className="p-3">
          {setsByGroup.length === 0 ? (
            <p className="text-[15px] text-muted">Sem séries no período.</p>
          ) : (
            <ChartBox h={Math.max(120, setsByGroup.length * 30)}>
              <BarChart data={setsByGroup} layout="vertical" margin={{ top: 0, right: 24, bottom: 0, left: 8 }}>
                <CartesianGrid stroke={c.grid} horizontal={false} />
                <XAxis type="number" tick={{ fill: c.tick, fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="label" tick={{ fill: c.tick, fontSize: 11 }} tickLine={false} axisLine={false} width={86} />
                <Tooltip cursor={{ fill: c.grid, opacity: 0.4 }} contentStyle={{ background: c.tipBg, border: `1px solid ${c.tipBorder}`, borderRadius: 12, fontSize: 12, color: c.text }} formatter={(v: unknown) => [`${v} séries`, '']} separator="" />
                <Bar dataKey="series" name="Séries" fill={c.brand} radius={[0, 4, 4, 0]} maxBarSize={18} />
              </BarChart>
            </ChartBox>
          )}
        </Card>
      </Section>

      <Section title="Tempo de aeróbico por semana">
        <Card className="p-3">
          <ChartBox h={150}>
            <BarChart data={weeks} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              {axes(c, ' min')}
              <Bar dataKey="cardioMin" name="Aeróbico" fill={c.brand} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ChartBox>
        </Card>
      </Section>

      <Section title="Esta semana × semana passada">
        <Card className="divide-y divide-line">
          {([
            ['Treinos', thisW.workouts, lastW.workouts, ''],
            ['Séries', thisW.sets, lastW.sets, ''],
            ['Volume', thisW.volume, lastW.volume, ' kg'],
            ['Aeróbico', thisW.cardioMin, lastW.cardioMin, ' min'],
          ] as const).map(([l, a, b, u]) => (
            <div key={l} className="flex items-center p-3 text-[15px]">
              <span className="flex-1 text-muted">{l}</span>
              <span className="w-24 text-right tnum text-muted">{fmtNum(b, 0)}{u}</span>
              <span className="w-24 text-right tnum font-bold">{fmtNum(a, 0)}{u}</span>
              <span className={cn('w-12 text-right text-[13px] font-semibold tnum', a > b ? 'text-success' : 'text-subtle')} aria-label={a === b ? 'igual' : a > b ? 'maior' : 'menor'}>{a === b ? '=' : a > b ? '+' + fmtNum(a - b, 0) : '−' + fmtNum(b - a, 0)}</span>
            </div>
          ))}
          <div className="flex px-3 py-2 text-[12px] text-subtle">
            <span className="flex-1" />
            <span className="w-24 text-right">passada</span>
            <span className="w-24 text-right">atual</span>
            <span className="w-12" />
          </div>
        </Card>
      </Section>

      <Section title="Recordes pessoais">
        {prs.length === 0 ? (
          <Card className="p-4 text-[15px] text-muted">Seus recordes aparecem aqui conforme você registra cargas.</Card>
        ) : (
          <Card className="divide-y divide-line">
            {prs.slice(0, 30).map((p) => (
              <div key={p.name} className="flex items-center gap-2 p-3">
                <Trophy size={15} className="text-success shrink-0" aria-hidden="true" />
                <span className="flex-1 text-[15px] truncate">{p.name}</span>
                <span className="text-[15px] font-bold tnum">
                  {p.best.maxWeight !== null ? `${fmtNum(p.best.maxWeight, 2)} kg × ${p.best.maxWeightReps ?? '—'}` : `${p.best.maxReps} reps`}
                </span>
                {p.best.date && <span className="text-[11px] text-muted w-11 text-right">{formatShort(p.best.date)}</span>}
              </div>
            ))}
          </Card>
        )}
      </Section>

      <Section
        title="Peso e medidas corporais"
        action={
          <button type="button" className="min-h-[44px] text-[15px] font-semibold text-brand-text" onClick={() => setMeasuring(true)}>
            Registrar
          </button>
        }
      >
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar mb-2">
          {(Object.keys(METRICS) as (keyof typeof METRICS)[]).map((k) => (
            <Chip key={k} active={metric === k} onClick={() => setMetric(k)}>
              {METRICS[k]}
            </Chip>
          ))}
        </div>
        <Card className="p-3">
          {mData.length === 0 ? (
            <p className="text-[15px] text-muted">
              Nenhum registro de {METRICS[metric].toLowerCase()}{range ? ' no período' : ''}. {metric === 'weightKg' && profile.startWeightKg > 0 && `Peso inicial no perfil: ${fmtNum(profile.startWeightKg)} kg.`}
            </p>
          ) : (
            <ChartBox h={170}>
              <LineChart data={mData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                {axes(c, metric === 'weightKg' ? ' kg' : ' cm')}
                <Line type="monotone" dataKey="v" name={METRICS[metric]} stroke={c.brand} strokeWidth={2} dot={{ r: 4, fill: c.brand }} />
              </LineChart>
            </ChartBox>
          )}
        </Card>
        {measures.length > 0 && (
          <Card className="mt-2 divide-y divide-line">
            {[...measures].reverse().slice(0, 12).map((m) => (
              <div key={m.id} className="flex items-center gap-2 p-3 text-[13px]">
                <span className="font-semibold w-12">{formatShort(m.date)}</span>
                <span className="flex-1 text-muted truncate">
                  {(Object.keys(METRICS) as (keyof typeof METRICS)[]).filter((k) => m[k] !== null).map((k) => `${METRICS[k]} ${fmtNum(m[k] as number)}`).join(' · ')}
                </span>
                <button
                  className="p-1 text-muted"
                  aria-label="Excluir medida"
                  onClick={async () => {
                    if (await confirmDialog({ title: 'Excluir este registro de medidas?', confirmLabel: 'Excluir', danger: true })) await softDelete('measurements', m.id);
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </Card>
        )}
      </Section>
      <MeasureSheet open={measuring} onClose={() => setMeasuring(false)} />
    </div>
  );
}

const METRICS = { weightKg: 'Peso', chest: 'Peitoral', waist: 'Cintura', hips: 'Quadril', glutes: 'Glúteos', arms: 'Braços', thighs: 'Coxas' } as const;

function MeasureSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const blank = (): BodyMeasurement => ({ id: uid(), updatedAt: 0, date: todayISO(), weightKg: null, chest: null, waist: null, hips: null, glutes: null, arms: null, thighs: null });
  const [m, setM] = useState<BodyMeasurement>(blank);
  const any = (Object.keys(METRICS) as (keyof typeof METRICS)[]).some((k) => m[k] !== null);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Registrar medidas"
      footer={
        <Button
          variant="primary"
          className="w-full"
          disabled={!any}
          onClick={async () => {
            await put('measurements', m);
            toast('Medidas salvas');
            setM(blank());
            onClose();
          }}
        >
          Salvar
        </Button>
      }
    >
      <label className="label">Data</label>
      <input type="date" className="field" value={m.date} max={todayISO()} onChange={(e) => setM({ ...m, date: e.target.value || todayISO() })} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(Object.keys(METRICS) as (keyof typeof METRICS)[]).map((k) => (
          <div key={k}>
            <label className="label">
              {METRICS[k]} ({k === 'weightKg' ? 'kg' : 'cm'})
            </label>
            <NumField label={METRICS[k]} value={m[k]} onChange={(v) => setM({ ...m, [k]: v })} />
          </div>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-muted">Todos os campos são opcionais.</p>
    </Sheet>
  );
}

/** Séries registradas × planejadas para um grupo prioritário. */
function GroupBar({ group, done, planned }: { group: string; done: number; planned: number }) {
  const pct = planned > 0 ? Math.min(100, (done / planned) * 100) : done > 0 ? 100 : 0;
  const reached = planned > 0 && done >= planned;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold text-[16px]">{group}</span>
        <span className="text-[14px] text-muted tnum">
          <b className={cn('font-semibold', reached ? 'text-success' : 'text-fg')}>{done}</b>
          {planned > 0 ? ` de ${planned} séries planejadas` : ' séries'}
        </span>
      </div>
      <div className="mt-2 h-2 rounded-full bg-elevated overflow-hidden" role="img" aria-label={`${group}: ${done} de ${planned} séries`}>
        <div className={cn('h-full rounded-full', reached ? 'bg-success' : 'bg-brand')} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
