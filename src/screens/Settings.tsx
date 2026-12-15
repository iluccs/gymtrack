import { RestNotifications } from '../components/RestNotifications';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LogoMark } from '../components/Logo';
import { PasswordForm } from '../components/PasswordForm';
import { ListRow, NumField, Segmented, Sheet, Toggle, confirmDialog, toast } from '../components/ui';
import { buildBackup, downloadText, historyCSV, isBackup, restoreBackup } from '../lib/backup';
import { put, requestPersistentStorage } from '../lib/db';
import { todayISO } from '../lib/dates';
import { useProfile } from '../lib/hooks';
import { cloudEnabled, supabase } from '../lib/supabase';
import { countPending, signOutAndWipe, subscribeSync, syncNow, type SyncState } from '../lib/sync';
import type { Profile } from '../lib/types';
import { cn } from '../lib/util';

const STATE_LABEL: Record<SyncState, string> = {
  local: 'Modo local (sem nuvem configurada)',
  signed_out: 'Não conectado',
  idle: 'Sincronizado',
  syncing: 'Sincronizando…',
  offline: 'Offline — sincroniza ao reconectar',
  error: 'Erro na sincronização',
};

/** Grupo de lista estilo iOS: título discreto, linhas com divisores, nota opcional. */
function Group({ title, note, children }: { title?: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-7">
      {title && <h2 className="px-4 pb-1.5 text-footnote font-medium text-muted">{title}</h2>}
      <div className="group-list">{children}</div>
      {note && <p className="px-4 pt-1.5 text-[13px] text-subtle">{note}</p>}
    </section>
  );
}

/** Campo em linha (rótulo à esquerda, valor à direita). */
function FieldRow({ label, children, htmlFor }: { label: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex min-h-[52px] items-center gap-3 px-4 py-1.5">
      <label htmlFor={htmlFor} className="w-[42%] shrink-0 text-[16px]">
        {label}
      </label>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

const inlineInput = 'w-full min-h-[40px] bg-transparent text-right text-[16px] text-muted outline-none focus:text-fg placeholder:text-subtle';

export function SettingsScreen() {
  const profile = useProfile();
  const save = (p: Partial<Profile>) => put('profile', { ...profile, ...p });
  const setS = (p: Partial<Profile['settings']>) => save({ settings: { ...profile.settings, ...p } });
  const [sync, setSync] = useState<{ state: SyncState; lastSync: number | null; pending: number; error: string | null }>({ state: 'local', lastSync: null, pending: 0, error: null });
  const [email, setEmail] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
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

  const signOut = async () => {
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
  };

  const syncTone = sync.state === 'error' ? 'text-danger' : sync.state === 'idle' ? 'text-success' : 'text-fg';

  return (
    <div className="px-4 pb-8">
      <header className="pt-safe pb-1">
        <h1 className="mt-3 font-display text-title1 font-bold">Ajustes</h1>
      </header>

      <Group title="Perfil">
        <FieldRow label="Nome" htmlFor="st-name">
          <input id="st-name" className={inlineInput} value={profile.name} onChange={(e) => save({ name: e.target.value })} placeholder="Seu nome" autoComplete="given-name" />
        </FieldRow>
        <FieldRow label="Altura (cm)">
          <NumField className="ml-auto w-24" label="Altura" value={profile.heightCm} onChange={(v) => save({ heightCm: v ?? 0 })} />
        </FieldRow>
        <FieldRow label="Peso inicial (kg)">
          <NumField className="ml-auto w-24" label="Peso inicial" value={profile.startWeightKg} onChange={(v) => save({ startWeightKg: v ?? 0 })} />
        </FieldRow>
        <FieldRow label="Objetivo" htmlFor="st-goal">
          <input id="st-goal" className={inlineInput} value={profile.goal} onChange={(e) => save({ goal: e.target.value })} placeholder="Ex.: Hipertrofia" />
        </FieldRow>
      </Group>

      <Group title="Preferências de treino" note="Os grupos prioritários aparecem em destaque na Evolução. Separe por vírgula.">
        <FieldRow label="Meta semanal">
          <NumField className="ml-auto w-24" label="Meta semanal" value={profile.weeklyGoal} onChange={(v) => save({ weeklyGoal: Math.min(7, Math.max(1, Math.round(v ?? 5))) })} decimal={false} />
        </FieldRow>
        <FieldRow label="Grupos prioritários" htmlFor="st-groups">
          <input
            id="st-groups"
            className={inlineInput}
            value={groups}
            placeholder="Peito, Glúteos"
            onChange={(e) => {
              setGroups(e.target.value);
              save({ priorityGroups: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) });
            }}
          />
        </FieldRow>
        <FieldRow label="Complementares" htmlFor="st-comp">
          <input
            id="st-comp"
            className={inlineInput}
            value={comp}
            placeholder="Corrida, yoga"
            onChange={(e) => {
              setComp(e.target.value);
              save({ complementary: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) });
            }}
          />
        </FieldRow>
        <Toggle checked={profile.settings.collapseOnComplete} onChange={(v) => setS({ collapseOnComplete: v })} label="Avançar ao concluir exercício" hint="Abre o próximo exercício pendente" />
      </Group>

      <Group title="Aparência">
        <div className="px-4 py-3">
          <Segmented
            label="Tema"
            value={profile.settings.theme === 'light' ? 'light' : 'dark'}
            onChange={(v) => setS({ theme: v })}
            options={[
              { value: 'dark', label: 'Escuro' },
              { value: 'light', label: 'Claro' },
            ]}
          />
        </div>
      </Group>

      <Group title="Cronômetro" note="No iPhone, o som das notificações depende dos ajustes do sistema.">
        <RestNotifications />
        <FieldRow label="Descanso padrão">
          <NumField className="ml-auto w-24" label="Descanso padrão" value={profile.settings.defaultRestSec} onChange={(v) => setS({ defaultRestSec: Math.max(0, Math.round(v ?? 90)) })} decimal={false} suffix="s" />
        </FieldRow>
        <Toggle checked={profile.settings.autoStartTimer} onChange={(v) => setS({ autoStartTimer: v })} label="Iniciar ao concluir série" />
        <Toggle checked={profile.settings.sound} onChange={(v) => setS({ sound: v })} label="Aviso sonoro" />
        <Toggle checked={profile.settings.vibration} onChange={(v) => setS({ vibration: v })} label="Vibração" hint="Somente onde o aparelho suporta" />
      </Group>

      <Group
        title="Dados e sincronização"
        note={!cloudEnabled ? 'Configure VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY (veja o README) para ativar a nuvem e o uso em vários aparelhos.' : undefined}
      >
        <ListRow
          label={
            <span className={cn('font-medium', syncTone)} data-testid="sync-state">
              {STATE_LABEL[sync.state]}
            </span>
          }
          hint={
            email || sync.lastSync || sync.pending || sync.error ? (
              <>
                {[email, sync.lastSync ? `última: ${new Date(sync.lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : null, sync.pending ? `${sync.pending} alteração(ões) ainda não enviada(s)` : null]
                  .filter(Boolean)
                  .join(' · ')}
                {sync.error && <span className="block text-danger">{sync.error}</span>}
              </>
            ) : undefined
          }
        />
        {cloudEnabled && <ListRow label={<span className="text-brand-text">Sincronizar agora</span>} chevron={false} onClick={() => syncNow().then(() => toast('Sincronização concluída'))} />}
        <ListRow
          label="Armazenamento persistente"
          hint="Evita que o navegador apague os dados por falta de espaço"
          value={persisted === null ? '—' : persisted ? 'Ativo' : 'Solicitar'}
          onClick={persisted ? undefined : () => requestPersistentStorage().then(setPersisted)}
          chevron={false}
        />
      </Group>

      <Group title="Backup e restauração" note="O backup inclui fichas, sessões, medidas e perfil. Restaurar substitui apenas registros com o mesmo identificador.">
        <ListRow
          label="Exportar backup (JSON)"
          data-testid="export-backup"
          onClick={async () => {
            downloadText(`gymtrack-backup-${todayISO()}.json`, JSON.stringify(await buildBackup(), null, 2));
          }}
        />
        <ListRow label="Restaurar backup" onClick={() => fileRef.current?.click()} />
        <ListRow label="Exportar histórico (CSV)" onClick={async () => downloadText(`gymtrack-historico-${todayISO()}.csv`, '﻿' + (await historyCSV()), 'text/csv')} />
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
              if (!isBackup(data)) throw new Error('Arquivo não é um backup do GymTrack.');
              const total = Object.values(data.data).reduce((a, l) => a + (l?.length ?? 0), 0);
              if (!(await confirmDialog({ title: 'Restaurar backup?', message: `${total} registros de ${new Date(data.exportedAt).toLocaleString('pt-BR')}.\nRegistros com o mesmo identificador serão substituídos; os demais são mantidos.`, confirmLabel: 'Restaurar' }))) return;
              await restoreBackup(data);
              toast('Backup restaurado');
            } catch (err) {
              toast(err instanceof Error ? err.message : 'Falha ao restaurar');
            }
          }}
        />
      </Group>

      <Group title="Instalar no iPhone">
        <div className="px-4 py-3 text-[15px] text-muted space-y-1">
          <p>1. Abra o GymTrack no Safari.</p>
          <p>2. Toque em Compartilhar e depois em “Adicionar à Tela de Início”.</p>
          <p>3. Abra pelo ícone: o app roda em tela cheia e funciona offline.</p>
        </div>
      </Group>

      {cloudEnabled && (
        <Group title="Conta" note="Ao sair, os dados são removidos deste aparelho e voltam quando você entrar de novo.">
          <ListRow label="Alterar senha" onClick={() => setPwOpen(true)} />
          <ListRow label="Sair da conta" danger chevron={false} onClick={signOut} />
        </Group>
      )}
      <Sheet open={pwOpen} onClose={() => setPwOpen(false)} title="Alterar senha">
        <PasswordForm
          className="pb-2"
          submitLabel="Salvar nova senha"
          onDone={() => {
            setPwOpen(false);
            toast('Senha alterada');
          }}
        />
      </Sheet>

      <div className="mt-10 flex flex-col items-center gap-2 text-center">
        <LogoMark size={28} />
        <p className="text-[12px] text-subtle">GymTrack 1.0 · dados salvos neste aparelho{cloudEnabled ? ' e na sua nuvem' : ''}</p>
      </div>
    </div>
  );
}
