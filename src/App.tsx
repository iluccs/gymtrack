import { BarChart3, CalendarDays, Dumbbell, Home as HomeIcon, Settings } from 'lucide-react';
import { Suspense, lazy, useEffect, useState, type FormEvent } from 'react';
import { RestTimerBar } from './components/RestTimerBar';
import { Button, ConfirmHost, ToastHost } from './components/ui';
import { useProfile } from './lib/hooks';
import { cloudEnabled, supabase } from './lib/supabase';
import { ensureOwner, syncNow } from './lib/sync';
import { timerPrefs, useRestTimer } from './lib/timer';
import { cn } from './lib/util';
import { History } from './screens/History';
import { Home } from './screens/Home';
import { SettingsScreen } from './screens/Settings';
import { Workouts } from './screens/Workouts';

const Progress = lazy(() => import('./screens/Progress'));

const TABS = [
  { id: 'inicio', label: 'Início', icon: HomeIcon },
  { id: 'treinos', label: 'Treinos', icon: Dumbbell },
  { id: 'historico', label: 'Histórico', icon: CalendarDays },
  { id: 'evolucao', label: 'Evolução', icon: BarChart3 },
  { id: 'ajustes', label: 'Ajustes', icon: Settings },
] as const;
type TabId = (typeof TABS)[number]['id'];

function readHash(): TabId {
  const h = location.hash.replace('#', '');
  return (TABS.find((t) => t.id === h)?.id ?? 'inicio') as TabId;
}

export default function App() {
  const [auth, setAuth] = useState<'checking' | 'in' | 'out'>(cloudEnabled ? 'checking' : 'in');
  useEffect(() => {
    if (!supabase) return;
    // Antes de mostrar o app, confirma que os dados do aparelho são deste usuário.
    const apply = async (userId: string | undefined) => {
      if (!userId) return setAuth('out');
      await ensureOwner(userId);
      setAuth('in');
    };
    void supabase.auth.getSession().then(({ data }) => apply(data.session?.user.id));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setTimeout(() => void apply(s?.user.id), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  if (auth === 'checking') return <div className="h-full grid place-items-center text-ink-400">RepLog</div>;
  if (auth === 'out') return <Login />;
  return <Shell />;
}

function Shell() {
  const [tab, setTab] = useState<TabId>(readHash());
  const profile = useProfile();
  const timer = useRestTimer();
  useEffect(() => {
    const on = () => setTab(readHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    const dark = profile.settings.theme !== 'light';
    document.documentElement.classList.toggle('dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#080809' : '#f2f2f5');
    try { localStorage.setItem('replog-theme', JSON.stringify(profile.settings.theme)); } catch { /* ignora */ }
    timerPrefs.sound = profile.settings.sound;
    timerPrefs.vibration = profile.settings.vibration;
  }, [profile.settings.theme, profile.settings.sound, profile.settings.vibration]);

  const go = (t: string) => {
    location.hash = t;
    setTab(t as TabId);
    window.scrollTo(0, 0);
  };

  return (
    <div className={cn('min-h-full max-w-xl mx-auto', timer.active ? 'pb-[calc(env(safe-area-inset-bottom)+160px)]' : 'pb-[calc(env(safe-area-inset-bottom)+88px)]')}>
      {tab === 'inicio' && <Home goTo={go} />}
      {tab === 'treinos' && <Workouts />}
      {tab === 'historico' && <History />}
      {tab === 'evolucao' && (
        <Suspense fallback={<div className="p-6 text-ink-400">Carregando…</div>}>
          <Progress />
        </Suspense>
      )}
      {tab === 'ajustes' && <SettingsScreen />}
      <RestTimerBar />
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-ink-700/60 bg-ink-950/90 backdrop-blur-xl pb-safe">
        <div className="max-w-xl mx-auto grid grid-cols-5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const on = tab === t.id;
            return (
              <button key={t.id} onClick={() => go(t.id)} className={cn('flex flex-col items-center gap-0.5 pt-2 pb-2 h-16 text-[10px] font-semibold', on ? 'text-brand' : 'text-ink-400')} aria-current={on ? 'page' : undefined}>
                <Icon size={23} strokeWidth={on ? 2.4 : 1.9} />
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
    <div className="min-h-full grid place-items-center px-6 pt-safe">
      <form onSubmit={submit} className="w-full max-w-sm">
        <img src="/pwa-192.png" alt="" className="w-16 h-16 rounded-2xl mb-4" />
        <h1 className="font-display text-3xl font-bold">RepLog</h1>
        <p className="mt-1 text-sm text-ink-400">Entre para acessar seus treinos.</p>
        <label className="label mt-6">E-mail</label>
        <input className="field" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label className="label mt-3">Senha</label>
        <input className="field" type="password" autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} required />
        {err && <p className="mt-3 text-sm text-red-500">{err}</p>}
        <Button variant="primary" className="mt-5 w-full py-3.5" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
        <p className="mt-4 text-xs text-ink-400">Acesso pessoal. O usuário é criado no painel do Supabase (sem cadastro público).</p>
      </form>
    </div>
  );
}
