import { toast } from './ui';
import { hasAlert } from '../lib/restAlerts';
import { Pause, Play, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatDuration } from '../lib/dates';
import { restTimer, useRestTimer } from '../lib/timer';
import { useExecuting } from '../lib/uiState';
import { cn } from '../lib/util';

/** Anel de progresso. Laranja contando; verde ao terminar. */
function Ring({ size, stroke, frac, done }: { size: number; stroke: number; frac: number; done: boolean }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90 shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--c-elevated))" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={done ? 'rgb(var(--c-success))' : 'rgb(var(--c-brand))'}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={done ? 0 : c * (1 - frac)}
        style={{ transition: 'stroke-dashoffset 200ms linear' }}
      />
    </svg>
  );
}

/**
 * Cronômetro de descanso: barra compacta flutuante (acima da navegação ou da ação fixa
 * da execução, sem cobrir os campos) e vista expandida com anel e números grandes.
 * A contagem usa timestamps (lib/timer), então segue correta com a tela bloqueada.
 */
export function RestTimerBar() {
  const t = useRestTimer();
  useEffect(() => {
    const warn = () => toast('Não foi possível atualizar o aviso. Mantenha o app aberto. Limite de 4min30.');
    window.addEventListener('rest-alert-error', warn);
    return () => window.removeEventListener('rest-alert-error', warn);
  }, []);
  const executing = useExecuting();
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!t.active) setExpanded(false);
  }, [t.active]);
  if (!t.active) return null;
  const done = !!t.finishedAt && !t.running && !t.paused;
  const frac = t.totalMs ? Math.max(0, Math.min(1, t.leftMs / t.totalMs)) : 0;
  const time = formatDuration(t.leftMs / 1000);

  if (expanded)
    return createPortal(
      <div className="fixed inset-0 z-[55] flex flex-col bg-canvas animate-fade" role="dialog" aria-modal="true" aria-label="Cronômetro de descanso" data-testid="rest-timer">
        <div className="pt-safe flex justify-end px-2">
          <button type="button" className="min-h-[44px] px-3 text-[16px] font-semibold text-brand-text" onClick={() => setExpanded(false)}>
            Minimizar
          </button>
        </div>
        <div className="flex-1 grid place-items-center px-6">
          <div className="relative grid place-items-center" role="timer" aria-live="off">
            <Ring size={264} stroke={10} frac={frac} done={done} />
            <div className="absolute text-center">
              <div className={cn('font-display text-[64px] font-semibold leading-none tnum', done && 'text-success')}>{done ? '0:00' : time}</div>
              <div className="mt-2 text-[15px] text-muted">{done ? 'Descanso concluído' : t.paused ? 'Pausado' : 'Descanso'}</div>
              {t.label && <div className="mt-0.5 max-w-[200px] truncate text-[13px] text-subtle">{t.label}</div>}
            </div>
          </div>
        </div>
        <div className="px-6 pb-[max(env(safe-area-inset-bottom),20px)]">
          {!done && (
            <div className="mx-auto flex max-w-sm items-center justify-between gap-3">
              <button type="button" className="h-14 w-20 rounded-btn bg-elevated text-[17px] font-semibold tnum" onClick={() => restTimer.add(-15)} aria-label="Menos 15 segundos">
                −15
              </button>
              <button
                type="button"
                className="grid place-items-center h-16 w-16 rounded-full bg-brand text-brand-on"
                onClick={() => (t.paused ? restTimer.resume() : restTimer.pause())}
                aria-label={t.paused ? 'Retomar' : 'Pausar'}
              >
                {t.paused ? <Play size={26} /> : <Pause size={26} />}
              </button>
              <button type="button" className="h-14 w-20 rounded-btn bg-elevated text-[17px] font-semibold tnum" onClick={() => restTimer.add(15)} aria-label="Mais 15 segundos">
                +15
              </button>
            </div>
          )}
          <button type="button" className="mx-auto mt-4 block w-full max-w-sm min-h-[50px] rounded-btn bg-surface text-[16px] font-semibold" onClick={() => restTimer.cancel()} aria-label="Fechar cronômetro">
            {done ? 'Fechar' : 'Encerrar descanso'}
          </button>
        </div>
      </div>,
      document.body,
    );

  return createPortal(
    <div
      className={cn('fixed inset-x-0 z-[45] px-3 animate-slideup pointer-events-none', executing ? 'bottom-[calc(max(env(safe-area-inset-bottom),12px)+76px)]' : 'bottom-safe')}
      data-testid="rest-timer"
    >
      <div className={cn('pointer-events-auto mx-auto max-w-xl flex items-center gap-2 rounded-card p-2 pl-2.5 shadow-[0_8px_24px_rgb(0_0_0/0.28)]', done ? 'bg-success text-canvas' : 'bg-surface')}>
        <button type="button" className="flex flex-1 min-w-0 items-center gap-2.5 text-left min-h-[44px]" onClick={() => setExpanded(true)} aria-label={`Descanso ${done ? 'concluído' : time}. Expandir cronômetro`}>
          <span className="hidden min-[360px]:block">{done ? <span className="block w-2" aria-hidden="true" /> : <Ring size={36} stroke={4} frac={frac} done={false} />}</span>
          <span className="min-w-0" role="timer" aria-live="polite">
            <span className="block font-display text-[22px] font-semibold leading-none tnum">{done ? 'Descanso concluído' : time}</span>
            {!done && (
              <span className="mt-0.5 block truncate text-[12px] text-muted">
                {t.paused ? 'Pausado · ' : ''}
                {t.endAt && hasAlert(t.endAt) ? '🔔 ' : ''}{t.label}
              </span>
            )}
          </span>
        </button>
        {!done && (
          <>
            <button type="button" className="h-11 px-2.5 rounded-field bg-elevated text-[15px] font-semibold tnum" onClick={() => restTimer.add(-15)} aria-label="Menos 15 segundos">
              −15
            </button>
            <button type="button" className="h-11 px-2.5 rounded-field bg-elevated text-[15px] font-semibold tnum" onClick={() => restTimer.add(15)} aria-label="Mais 15 segundos">
              +15
            </button>
            <button type="button" className="grid place-items-center h-11 w-11 rounded-field bg-brand text-brand-on" onClick={() => (t.paused ? restTimer.resume() : restTimer.pause())} aria-label={t.paused ? 'Retomar' : 'Pausar'}>
              {t.paused ? <Play size={18} /> : <Pause size={18} />}
            </button>
          </>
        )}
        <button type="button" className="grid place-items-center h-11 w-11 rounded-field" onClick={() => restTimer.cancel()} aria-label="Fechar cronômetro">
          <X size={20} />
        </button>
      </div>
    </div>,
    document.body,
  );
}
