import { useSyncExternalStore } from 'react';

// Estado de interface compartilhado (não persistido): indica se a tela de execução
// está aberta, para a barra de navegação sair de cena e o cronômetro subir acima
// da ação fixa inferior.
let executing = false;
const subs = new Set<() => void>();

export function setExecuting(v: boolean) {
  if (executing === v) return;
  executing = v;
  subs.forEach((f) => f());
}

export function useExecuting(): boolean {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => executing,
    () => false,
  );
}

/** Vibração curta onde existir suporte (o Safari do iPhone ignora). */
export function haptic(ms = 12) {
  try {
    if ('vibrate' in navigator) navigator.vibrate(ms);
  } catch {
    /* ignora */
  }
}
