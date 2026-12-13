import { useLiveQuery } from 'dexie-react-hooks';
import { Trophy } from 'lucide-react';
import { formatLong } from '../lib/dates';
import { bestOf, e1rm, exerciseHistory, exerciseVolume } from '../lib/repo';
import { fmtNum } from '../lib/util';
import { Card, Sheet } from './ui';

export function ExerciseHistorySheet({ name, onClose }: { name: string | null; onClose: () => void }) {
  const hist = useLiveQuery(() => (name ? exerciseHistory(name) : Promise.resolve([])), [name]) ?? [];
  const best = bestOf(hist);
  return (
    <Sheet open={!!name} onClose={onClose} title={name ?? ''} full>
      {hist.length === 0 ? (
        <p className="text-sm text-ink-400 py-6 text-center">Nenhum registro deste exercício ainda.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 mb-4">
            <Stat label="Melhor carga" value={best.maxWeight !== null ? `${fmtNum(best.maxWeight, 2)} kg` : '—'} />
            <Stat label="1RM estimado" value={best.maxE1rm !== null ? `${fmtNum(best.maxE1rm, 1)} kg` : '—'} />
            <Stat label="Sessões" value={String(hist.length)} />
          </div>
          <div className="space-y-2">
            {hist.map((h) => {
              const perSide = h.ex.loadMode === 'per_side';
              const vol = exerciseVolume(h.ex);
              return (
                <Card key={h.sessionId + h.ex.id} className="p-3">
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold">{formatLong(h.date)}</span>
                    {vol > 0 && <span className="text-ink-400 text-xs">Volume {fmtNum(vol, 0)} kg</span>}
                  </div>
                  {h.ex.kind === 'cardio' ? (
                    <div className="mt-1 text-sm text-ink-400">
                      {h.ex.cardio?.durationMin ?? '—'} min
                      {h.ex.cardio?.speed ? ` · ${fmtNum(h.ex.cardio.speed)} km/h` : ''}
                      {h.ex.cardio?.incline ? ` · ${fmtNum(h.ex.cardio.incline)}%` : ''}
                      {h.ex.cardio?.distanceKm ? ` · ${fmtNum(h.ex.cardio.distanceKm, 2)} km` : ''}
                    </div>
                  ) : (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {h.ex.sets_log
                        .filter((s) => s.done)
                        .map((s, i) => (
                          <span key={s.id} className="inline-flex items-center gap-1 rounded-lg bg-ink-800 px-2 py-1 text-xs tabular-nums">
                            {s.isPR && <Trophy size={11} className="text-brand" />}
                            {i + 1}: {s.weight ? `${fmtNum(s.weight, 2)}${perSide ? '/l' : ''} kg × ` : ''}
                            {s.reps ?? (s.durationSec ? `${s.durationSec}s` : '—')}
                            {s.rir !== null ? ` @${s.rir}` : ''}
                            {s.weight && s.reps ? <span className="text-ink-400"> ({fmtNum(e1rm(s.weight, s.reps), 0)})</span> : null}
                          </span>
                        ))}
                    </div>
                  )}
                  {h.ex.logNotes && <p className="mt-1.5 text-xs text-ink-400 italic">{h.ex.logNotes}</p>}
                </Card>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-ink-400">Entre parênteses: 1RM estimado (Epley). "/l" = carga por lado.</p>
        </>
      )}
    </Sheet>
  );
}

export function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl bg-ink-900 border border-ink-700/60 p-2.5">
      <div className="text-[11px] text-ink-400">{label}</div>
      <div className={`mt-0.5 font-display text-lg font-bold tabular-nums ${accent ? 'text-brand' : ''}`}>{value}</div>
    </div>
  );
}
