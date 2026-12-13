import { Pause, Play, Timer, X } from 'lucide-react';
import { formatDuration } from '../lib/dates';
import { restTimer, useRestTimer } from '../lib/timer';

/** Barra flutuante do cronômetro de descanso, visível em todas as telas. */
export function RestTimerBar() {
  const t = useRestTimer();
  if (!t.active) return null;
  const done = !!t.finishedAt && !t.running && !t.paused;
  const pct = t.totalMs ? Math.max(0, Math.min(100, (t.leftMs / t.totalMs) * 100)) : 0;
  return (
    <div className="fixed inset-x-3 bottom-safe z-40 mb-2 animate-slideup" role="timer" aria-live="polite" data-testid="rest-timer">
      <div className={`relative overflow-hidden rounded-2xl border shadow-2xl ${done ? 'bg-brand text-black border-brand' : 'bg-ink-900 border-ink-700'}`}>
        {!done && <div className="absolute inset-y-0 left-0 bg-brand/15 transition-[width] duration-200" style={{ width: `${pct}%` }} />}
        <div className="relative flex items-center gap-2 p-2 pl-3">
          <Timer size={18} className={done ? '' : 'text-brand'} />
          <div className="flex-1 min-w-0">
            <div className="font-display text-xl font-bold tabular-nums leading-none">{done ? 'Descanso concluído' : formatDuration(t.leftMs / 1000)}</div>
            {!done && <div className="text-[11px] text-ink-400 truncate">{t.paused ? 'Pausado · ' : ''}{t.label}</div>}
          </div>
          {!done && (
            <>
              <button className="h-10 px-2.5 rounded-xl bg-ink-800 text-sm font-bold" onClick={() => restTimer.add(-15)} aria-label="Menos 15 segundos">
                −15
              </button>
              <button className="h-10 px-2.5 rounded-xl bg-ink-800 text-sm font-bold" onClick={() => restTimer.add(15)} aria-label="Mais 15 segundos">
                +15
              </button>
              <button className="grid place-items-center h-10 w-10 rounded-xl bg-brand text-black" onClick={() => (t.paused ? restTimer.resume() : restTimer.pause())} aria-label={t.paused ? 'Retomar' : 'Pausar'}>
                {t.paused ? <Play size={18} /> : <Pause size={18} />}
              </button>
            </>
          )}
          <button className="grid place-items-center h-10 w-10 rounded-xl" onClick={() => restTimer.cancel()} aria-label="Fechar cronômetro">
            <X size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
