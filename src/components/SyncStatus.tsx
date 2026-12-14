import { CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { subscribeSync, syncNow, type SyncState } from '../lib/sync';
import { cn } from '../lib/util';

type Status = { state: SyncState; lastSync: number | null; pending: number; error: string | null };

/**
 * Indicador discreto de sincronização. Só aparece quando há algo a saber
 * (offline, pendente, erro, sincronizando). Sincronizado/local = nada na tela.
 */
export function SyncStatus({ className }: { className?: string }) {
  const [s, setS] = useState<Status>({ state: 'local', lastSync: null, pending: 0, error: null });
  useEffect(() => subscribeSync(setS), []);
  let content: { icon: React.ReactNode; text: string; tone: string } | null = null;
  if (s.state === 'offline') content = { icon: <CloudOff size={15} />, text: s.pending ? 'Offline · salvo no aparelho' : 'Offline', tone: 'text-muted' };
  else if (s.state === 'error') content = { icon: <TriangleAlert size={15} />, text: 'Erro ao sincronizar', tone: 'text-danger' };
  else if (s.state === 'syncing') content = { icon: <RefreshCw size={15} className="animate-spin [animation-duration:1.6s]" />, text: 'Sincronizando', tone: 'text-muted' };
  else if (s.state === 'idle' && s.pending > 0) content = { icon: <RefreshCw size={15} />, text: 'Alterações pendentes', tone: 'text-muted' };
  if (!content) return null;
  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      className={cn('flex min-h-[44px] items-center gap-1.5 px-2 text-[13px] font-medium', content.tone, className)}
      aria-label={`${content.text}. Tocar para sincronizar agora`}
      data-testid="sync-status"
    >
      {content.icon}
      <span className="hidden min-[360px]:inline">{content.text}</span>
    </button>
  );
}
