import { CalendarDays, ChartNoAxesColumn, Dumbbell, House, Settings } from 'lucide-react';
import { Suspense, lazy, useEffect, useState, type FormEvent } from 'react';
import { Logo, LogoMark } from './components/Logo';
import { RestTimerBar } from './components/RestTimerBar';
import { Button, ConfirmHost, Skeleton, ToastHost } from './components/ui';
import { useProfile } from './lib/hooks';
import type { User } from '@supabase/supabase-js';
import { PasswordForm } from './components/PasswordForm';
import { needsPasswordSetup } from './lib/account';
import { cloudEnabled, supabase } from './lib/supabase';
import { ensureOwner, signOutAndWipe, syncNow } from './lib/sync';
import { timerPrefs, useRestTimer } from './lib/timer';
import { useExecuting } from './lib/uiState';
import { cn } from './lib/util';
import { History } from './screens/History';
import { Home } from './screens/Home';
import { SettingsScreen } from './screens/Settings';
import { Workouts } from './screens/Workouts';

const Progress = lazy(() => import('./screens/Progress'));

// Os ids (hash da URL) são mantidos para não quebrar links e atalhos existentes.
const TABS = [
  { id: 'inicio', label: 'Hoje', icon: House },
  { id: 'treinos', label: 'Treinos', icon: Dumbbell },
  { id: 'historico', label: 'Histórico', icon: CalendarDays },
  { id: 'evolucao', label: 'Evolução', icon: ChartNoAxesColumn },
  { id: 'ajustes', label: 'Ajustes', icon: Settings },
] as const;
type TabId = (typeof TABS)[number]['id'];

const THEME_COLOR = { dark: '#101113', light: '#F5F5F7' };

function readHash(): TabId {
  const h = location.hash.replace('#', '');
  return (TABS.find((t) => t.id === h)?.id ?? 'inicio') as TabId;
}

export default function App() {
  const [auth, setAuth] = useState<'checking' | 'in' | 'out' | 'setup'>(cloudEnabled ? 'checking' : 'in');
  useEffect(() => {
    if (!supabase) return;
    // Antes de mostrar o app, confirma que os dados do aparelho são deste usuário.
    // Conta com senha provisória (primeiro acesso) vai antes para a tela de criar senha.
    const apply = async (user: User | undefined) => {
      if (!user) return setAuth('out');
      await ensureOwner(user.id);
      // A sessão salva no aparelho pode ter dados antigos da conta: confirma no servidor
      // antes de pedir a senha. Sem conexão, não bloqueia quem já usava o app.
      if (needsPasswordSetup(user) && supabase) {
        const { data, error } = await supabase.auth.getUser();
        if (!error && data.user && needsPasswordSetup(data.user)) return setAuth('setup');
      }
      setAuth('in');
    };
    void supabase.auth.getSession().then(({ data }) => apply(data.session?.user));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setTimeout(() => void apply(s?.user), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  if (auth === 'checking')
    return (
      <div className="min-h-[100dvh] grid place-items-center" aria-busy="true" aria-label="Abrindo GymTrack">
        <LogoMark size={56} />
      </div>
    );
  if (auth === 'out') return <Login />;
  if (auth === 'setup')
    return (
      <FirstAccess
        onDone={() => {
          setAuth('in');
          void syncNow();
        }}
      />
    );
  return <Shell />;
}

function TabFallback() {
  return (
    <div className="px-4 pt-safe space-y-3" aria-busy="true" aria-label="Carregando">
      <Skeleton className="mt-3 h-8 w-40" />
      <Skeleton className="h-10" />
      <Skeleton className="h-28 rounded-card" />
      <Skeleton className="h-52 rounded-card" />
    </div>
  );
}

function Shell() {
  const [tab, setTab] = useState<TabId>(readHash());
  const profile = useProfile();
  const timer = useRestTimer();
  const executing = useExecuting();
  useEffect(() => {
    const on = () => setTab(readHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    const dark = profile.settings.theme !== 'light';
    document.documentElement.classList.toggle('dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? THEME_COLOR.dark : THEME_COLOR.light);
    // Chave de persistência mantida (identificador interno, não renomear).
    try {
      localStorage.setItem('gymtrack-theme', JSON.stringify(profile.settings.theme));
    } catch {
      /* ignora */
    }
    timerPrefs.sound = profile.settings.sound;
    timerPrefs.vibration = profile.settings.vibration;
  }, [profile.settings.theme, profile.settings.sound, profile.settings.vibration]);

  const go = (t: string) => {
    location.hash = t;
    setTab(t as TabId);
    window.scrollTo(0, 0);
  };

  return (
    <div className={cn('min-h-[100dvh] max-w-xl mx-auto', timer.active ? 'pb-[calc(env(safe-area-inset-bottom)+148px)]' : 'pb-[calc(env(safe-area-inset-bottom)+80px)]')}>
      <main>
        {tab === 'inicio' && <Home goTo={go} />}
        {tab === 'treinos' && <Workouts />}
        {tab === 'historico' && <History />}
        {tab === 'evolucao' && (
          <Suspense fallback={<TabFallback />}>
            <Progress />
          </Suspense>
        )}
        {tab === 'ajustes' && <SettingsScreen />}
      </main>
      <RestTimerBar />
      <nav
        aria-label="Navegação principal"
        aria-hidden={executing || undefined}
        className={cn('fixed bottom-0 inset-x-0 z-30 border-t border-line bg-canvas/90 backdrop-blur-xl pb-safe transition-transform duration-base', executing && 'translate-y-full')}
      >
        <div className="max-w-xl mx-auto grid grid-cols-5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => go(t.id)}
                tabIndex={executing ? -1 : undefined}
                className={cn('relative flex flex-col items-center justify-center gap-1 h-14 text-[11px] font-medium transition-colors duration-fast', on ? 'text-brand-text' : 'text-subtle')}
                aria-current={on ? 'page' : undefined}
              >
                {on && <span className="absolute top-0 h-[2px] w-6 rounded-b-full bg-brand" aria-hidden="true" />}
                <Icon size={23} strokeWidth={on ? 2.2 : 1.8} aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>
      <ConfirmHost />
      <ToastHost />
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setErr(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (error) setErr(navigator.onLine ? 'E-mail ou senha inválidos.' : 'Sem conexão. Conecte-se para o primeiro acesso.');
    else void syncNow();
  };
  return (
    <div className="min-h-[100dvh] flex flex-col px-6 pt-safe pb-[max(env(safe-area-inset-bottom),24px)]">
      <form onSubmit={submit} className="m-auto w-full max-w-sm" aria-describedby={err ? 'login-error' : undefined}>
        <Logo size={44} />
        <p className="mt-3 text-[17px] text-muted">Track your progress.</p>
        <label className="label mt-10" htmlFor="login-email">
          E-mail
        </label>
        <input
          id="login-email"
          className="field"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={!!err || undefined}
          required
        />
        <label className="label mt-4" htmlFor="login-password">
          Senha
        </label>
        <input
          id="login-password"
          className="field"
          type="password"
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={!!err || undefined}
          required
        />
        <p id="login-error" role="alert" className={cn('mt-3 min-h-[20px] text-[14px] text-danger', !err && 'invisible')}>
          {err ?? ' '}
        </p>
        <Button type="submit" variant="primary" className="mt-3 w-full min-h-[52px] text-[16px]" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
        <p className="mt-6 text-[13px] text-subtle">Acesso pessoal. No primeiro acesso, entre com a senha provisória que você recebeu.</p>
      </form>
    </div>
  );
}

function FirstAccess({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    void supabase?.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);
  const leave = async () => {
    await signOutAndWipe();
    location.reload();
  };
  return (
    <div className="min-h-[100dvh] flex flex-col px-6 pt-safe pb-[max(env(safe-area-inset-bottom),24px)]" data-testid="first-access">
      <div className="m-auto w-full max-w-sm">
        <Logo size={44} />
        <h1 className="mt-8 font-display text-title2 font-bold">Crie sua senha</h1>
        <p className="mt-2 text-[15px] text-muted">
          Este é seu primeiro acesso. Troque a senha provisória por uma que só você conheça.
        </p>
        {email && <p className="mt-3 text-[14px] text-subtle break-all">{email}</p>}
        <PasswordForm className="mt-8" submitLabel="Salvar e continuar" onDone={onDone} />
        <Button variant="ghost" className="mt-3 w-full" onClick={leave}>
          Sair
        </Button>
      </div>
    </div>
  );
}
