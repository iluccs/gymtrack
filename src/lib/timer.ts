import { alertsOn, hasAlert, scheduleAlert } from './restAlerts';
// Cronômetro de descanso baseado em timestamps.
// O tempo restante é sempre calculado como (endAt - agora), então continua correto
// depois de bloquear o iPhone ou trocar de app (o Safari pausa o JavaScript em
// segundo plano; ao voltar, o valor é recalculado e o alerta é disparado se já terminou).

import { useEffect, useState } from 'react';

export interface TimerState {
  endAt: number | null; // quando termina (rodando)
  pausedLeft: number | null; // ms restantes (pausado)
  totalMs: number;
  label: string;
  finishedAt: number | null;
  alerted: boolean;
  nextSet?: string;
}

const KEY = 'gymtrack-timer';
const empty: TimerState = { endAt: null, pausedLeft: null, totalMs: 0, label: '', finishedAt: null, alerted: false };

function load(): TimerState {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty, ...JSON.parse(raw) } : empty;
  } catch {
    return empty;
  }
}
let state: TimerState = typeof localStorage !== 'undefined' ? load() : empty;
const subs = new Set<() => void>();
function set(s: TimerState) {
  if (alertsOn() && s.endAt !== state.endAt && !s.finishedAt) {
    const body = s.label + (s.nextSet ? ' · ' + s.nextSet : ' · Hora de continuar!');
    void scheduleAlert(s.endAt, body).catch(() => {
      window.dispatchEvent(new Event('rest-alert-error'));
    });
  }
  state = s;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignora */
  }
  subs.forEach((f) => f());
}

export const timerPrefs = { sound: true, vibration: true };

export const restTimer = {
  start(sec: number, label = 'Descanso', nextSet = '') {
    set({ ...empty, endAt: Date.now() + sec * 1000, totalMs: sec * 1000, label, nextSet });
  },
  add(sec: number) {
    if (state.endAt) {
      const left = Math.max(0, state.endAt - Date.now()) + sec * 1000;
      set({ ...state, endAt: Date.now() + left, totalMs: Math.max(state.totalMs + sec * 1000, left) });
    } else if (state.pausedLeft !== null) {
      set({ ...state, pausedLeft: Math.max(0, state.pausedLeft + sec * 1000), totalMs: Math.max(1000, state.totalMs + sec * 1000) });
    }
  },
  pause() {
    if (!state.endAt) return;
    set({ ...state, pausedLeft: Math.max(0, state.endAt - Date.now()), endAt: null });
  },
  resume() {
    if (state.pausedLeft === null) return;
    set({ ...state, endAt: Date.now() + state.pausedLeft, pausedLeft: null });
  },
  cancel() {
    set(empty);
  },
  get: () => state,
};

// ---------- Alerta sonoro / vibração ----------
let ctx: AudioContext | null = null;
/** Deve ser chamado num gesto do usuário (iOS exige para liberar o áudio). */
export function unlockAudio() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* ignora */
  }
}

export function beep() {
  if (timerPrefs.sound && ctx) {
    try {
      const t0 = ctx.currentTime;
      [0, 0.25, 0.5].forEach((d, i) => {
        const o = ctx!.createOscillator();
        const g = ctx!.createGain();
        o.type = 'sine';
        o.frequency.value = i === 2 ? 1320 : 880;
        g.gain.setValueAtTime(0.0001, t0 + d);
        g.gain.exponentialRampToValueAtTime(0.4, t0 + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.2);
        o.connect(g).connect(ctx!.destination);
        o.start(t0 + d);
        o.stop(t0 + d + 0.22);
      });
    } catch {
      /* ignora */
    }
  }
  if (timerPrefs.vibration && 'vibrate' in navigator) {
    try {
      navigator.vibrate([200, 100, 200]);
    } catch {
      /* ignora */
    }
  }
}

function check() {
  if (state.endAt && Date.now() >= state.endAt) {
    const late = Date.now() - state.endAt > 5000; // terminou enquanto o app estava em segundo plano
    if (!late && !hasAlert(state.endAt)) beep();
    set({ ...state, endAt: null, pausedLeft: null, finishedAt: Date.now(), alerted: true });
  } else if (state.finishedAt && Date.now() - state.finishedAt > 6000) {
    set(empty);
  }
}

let loop: ReturnType<typeof setInterval> | null = null;
function ensureLoop() {
  if (loop) return;
  loop = setInterval(() => {
    check();
    subs.forEach((f) => f());
  }, 250);
}

export function useRestTimer() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    subs.add(f);
    ensureLoop();
    const vis = () => check();
    document.addEventListener('visibilitychange', vis);
    return () => {
      subs.delete(f);
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);
  const s = state;
  const leftMs = s.endAt ? Math.max(0, s.endAt - Date.now()) : s.pausedLeft ?? 0;
  return { ...s, leftMs, running: !!s.endAt, paused: s.pausedLeft !== null, active: !!s.endAt || s.pausedLeft !== null || !!s.finishedAt };
}

/** Cronômetro para exercícios por tempo (prancha, caminhada). Contagem regressiva ou progressiva. */
export function useStopwatch() {
  const [startAt, setStartAt] = useState<number | null>(null);
  const [acc, setAcc] = useState(0);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!startAt) return;
    const i = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(i);
  }, [startAt]);
  const elapsedMs = acc + (startAt ? Date.now() - startAt : 0);
  return {
    running: !!startAt,
    elapsedSec: Math.floor(elapsedMs / 1000),
    start: () => setStartAt(Date.now()),
    pause: () => {
      if (startAt) setAcc((a) => a + Date.now() - startAt);
      setStartAt(null);
    },
    reset: () => {
      setStartAt(null);
      setAcc(0);
    },
  };
}
