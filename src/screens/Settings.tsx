import { Cloud, CloudOff, Download, FileJson, FileSpreadsheet, LogOut, RefreshCw, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Card, NumField, Section, Toggle, confirmDialog, toast } from '../components/ui';
import { buildBackup, downloadText, historyCSV, isBackup, restoreBackup } from '../lib/backup';
import { put, requestPersistentStorage } from '../lib/db';
import { todayISO } from '../lib/dates';
import { useProfile } from '../lib/hooks';
import { cloudEnabled, supabase } from '../lib/supabase';
import { countPending, signOutAndWipe, subscribeSync, syncNow, type SyncState } from '../lib/sync';
import type { Profile } from '../lib/types';

const STATE_LABEL: Record<SyncState, string> = {
  local: 'Modo local (sem nuvem configurada)',
  signed_out: 'Não conectado',
  idle: 'Sincronizado',
  syncing: 'Sincronizando…',
  offline: 'Offline — sincroniza ao reconectar',
  error: 'Erro na sincronização',
};

export function SettingsScreen() {
  const profile = useProfile();
  const save = (p: Partial<Profile>) => put('profile', { ...profile, ...p });
  const setS = (p: Partial<Profile['settings']>) => save({ settings: { ...profile.settings, ...p } });
  const [sync, setSync] = useState<{ state: SyncState; lastSync: number | null; pending: number; error: string | null }>({ state: 'local', lastSync: null, pending: 0, error: null });
  const [email, setEmail] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [groups, setGroups] = useState(profile.priorityGroups.join(', '));
  const [comp, setComp] = useState(profile.complementary.join(', '));
  const [loadedAt, setLoadedAt] = useState(0);
  if (profile.updatedAt !== loadedAt && document.activeElement?.tagName !== 'INPUT') {
    setLoadedAt(profile.updatedAt);
    setGroups(profile.priorityGroups.join(', '));
    setComp(profile.complementary.join(', '));
  }

  useEffect(() => subscribeSync(setSync), []);
  useEffect(() => {
    void supabase?.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  return (
    <div className="px-4 pb-6">
      <header className="pt-safe pb-3">
        <h1 className="font-display text-2xl font-bold">Ajustes</h1>
      </header>

      <Section title="Perfil">
        <Card className="p-3 space-y-3">
          <div>
            <label className="label">Nome</label>
            <input className="field" value={profile.name} onChange={(e) => save({ name: e.target.value })} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="label">Altura (cm)</label>
              <NumField label="Altura" value={profile.heightCm} onChange={(v) => save({ heightCm: v ?? 0 })} />
            </div>
            <div>
              <label className="label">Peso inicial</label>
              <NumField label="Peso inicial" value={profile.startWeightKg} onChange={(v) => save({ startWeightKg: v ?? 0 })} suffix="kg" />
            </div>
            <div>
              <label className="label">Meta/semana</label>
              <NumField label="Meta semanal" value={profile.weeklyGoal} onChange={(v) => save({ weeklyGoal: Math.min(7, Math.max(1, Math.round(v ?? 5))) })} decimal={false} />
            </div>
          </div>
          <div>
            <label className="label">Objetivo</label>
            <input className="field" value={profile.goal} onChange={(e) => save({ goal: e.target.value })} />
          </div>
          <div>
            <label className="label">Grupos prioritários (separados por vírgula)</label>
            <input
              className="field"
              value={groups}
              onChange={(e) => {
                setGroups(e.target.value);
                save({ priorityGroups: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) });
              }}
            />
          </div>
          <div>
            <label className="label">Atividades complementares</label>
            <input
              className="field"
              value={comp}
              onChange={(e) => {
                setComp(e.target.value);
                save({ complementary: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) });
              }}
            />
          </div>
        </Card>
      </Section>

      <Section title="Treino">
        <Card className="px-3">
          <div className="flex items-center gap-3 py-3">
            <div className="flex-1">
              <div className="text-sm font-medium">Descanso padrão</div>
              <div className="text-xs text-ink-400">Usado quando o exercício não define descanso</div>
            </div>
            <NumField className="w-24" label="Descanso padrão" value={profile.settings.defaultRestSec} onChange={(v) => setS({ defaultRestSec: Math.max(0, Math.round(v ?? 90)) })} decimal={false} suffix="s" />
          </div>
          <div className="border-t border-ink-700/60" />
          <Toggle checked={profile.settings.autoStartTimer} onChange={(v) => setS({ autoStartTimer: v })} label="Iniciar cronômetro ao concluir série" />
          <div className="border-t border-ink-700/60" />
          <Toggle checked={profile.settings.collapseOnComplete} onChange={(v) => setS({ collapseOnComplete: v })} label="Recolher exercício ao concluir" hint="E abrir o próximo pendente" />
          <div className="border-t border-ink-700/60" />
          <Toggle checked={profile.settings.sound} onChange={(v) => setS({ sound: v })} label="Aviso sonoro" />
          <div className="border-t border-ink-700/60" />
          <Toggle checked={profile.settings.vibration} onChange={(v) => setS({ vibration: v })} label="Vibração" hint="Não suportada pelo Safari no iPhone" />
          <div className="border-t border-ink-700/60" />
          <Toggle checked={profile.settings.theme === 'light'} onChange={(v) => setS({ theme: v ? 'light' : 'dark' })} label="Tema claro" />
        </Card>
      </Section>

      <Section title="Nuvem e sincronização">
        <Card className="p-3">
          <div className="flex items-center gap-3">
            {sync.state === 'idle' || sync.state === 'syncing' ? <Cloud size={20} className="text-brand" /> : <CloudOff size={20} className="text-ink-400" />}
            <div className="flex-1">
              <div className="text-sm font-semibold" data-testid="sync-state">
                {STATE_LABEL[sync.state]}
              </div>
              <div className="text-xs text-ink-400">
                {email ? `${email} · ` : ''}
                {sync.lastSync ? `última: ${new Date(sync.lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}
                {sync.pending ? ` · ${sync.pending} pendente(s)` : ''}
              </div>
              {sync.error && <div className="text-xs text-red-500 mt-1">{sync.error}</div>}
            </div>
          </div>
          {cloudEnabled ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button onClick={() => syncNow().then(() => toast('Sincronização concluída'))}>
                <RefreshCw size={16} /> Sincronizar
              </Button>
              <Button
                onClick={async () => {
                  await syncNow();
                  const pending = await countPending();
                  const ok = await confirmDialog(
                    pending
                      ? { title: 'Há alterações não enviadas', message: `${pending} alteração(ões) ainda não chegaram à nuvem (sem conexão?). Ao sair, elas serão perdidas.\nConecte-se e sincronize antes, ou exporte um backup.`, confirmLabel: 'Sair mesmo assim', danger: true }
                      : { title: 'Sair da conta?', message: 'Seus dados estão salvos na nuvem. Eles serão removidos deste aparelho e voltam quando você entrar de novo.', confirmLabel: 'Sair' },
                  );
                  if (!ok) return;
                  await signOutAndWipe();
                  location.reload();
                }}
              >
                <LogOut size={16} /> Sair
              </Button>
            </div>
          ) : (
            <p className="mt-2 text-xs text-ink-400">Configure VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY (veja o README) para ativar backup em nuvem e uso em vários aparelhos.</p>
          )}
          <div className="mt-3 text-xs text-ink-400">
            Armazenamento persistente do navegador: {persisted === null ? '—' : persisted ? 'ativo' : 'não concedido'}
            {!persisted && (
              <button className="ml-2 text-brand font-semibold" onClick={() => requestPersistentStorage().then(setPersisted)}>
                Solicitar
              </button>
            )}
          </div>
        </Card>
      </Section>

      <Section title="Backup">
        <Card className="p-3 grid gap-2">
          <Button
            onClick={async () => {
              downloadText(`replog-backup-${todayISO()}.json`, JSON.stringify(await buildBackup(), null, 2));
            }}
            data-testid="export-backup"
          >
            <FileJson size={16} /> Exportar backup (JSON)
          </Button>
          <Button onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Restaurar backup
          </Button>
          <Button onClick={async () => downloadText(`replog-historico-${todayISO()}.csv`, '﻿' + (await historyCSV()), 'text/csv')}>
            <FileSpreadsheet size={16} /> Exportar histórico (CSV)
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            data-testid="restore-file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const data = JSON.parse(await f.text());
                if (!isBackup(data)) throw new Error('Arquivo não é um backup do RepLog.');
                const total = Object.values(data.data).reduce((a, l) => a + (l?.length ?? 0), 0);
                if (!(await confirmDialog({ title: 'Restaurar backup?', message: `${total} registros de ${new Date(data.exportedAt).toLocaleString('pt-BR')}.\nRegistros com o mesmo identificador serão substituídos; os demais são mantidos.`, confirmLabel: 'Restaurar' }))) return;
                await restoreBackup(data);
                toast('Backup restaurado');
              } catch (err) {
                toast(err instanceof Error ? err.message : 'Falha ao restaurar');
              }
            }}
          />
        </Card>
      </Section>

      <Section title="Instalar no iPhone">
        <Card className="p-3 text-sm text-ink-400 space-y-1">
          <p>1. Abra o RepLog no Safari.</p>
          <p>
            2. Toque em Compartilhar <Download size={12} className="inline" /> e depois em “Adicionar à Tela de Início”.
          </p>
          <p>3. Abra pelo ícone: o app roda em tela cheia e funciona offline.</p>
        </Card>
        <p className="mt-4 text-center text-[11px] text-ink-400">RepLog 1.0 · dados salvos neste aparelho{cloudEnabled ? ' e na sua nuvem' : ''}</p>
      </Section>
    </div>
  );
}
