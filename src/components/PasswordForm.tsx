import { useId, useState, type FormEvent } from 'react';
import { MIN_PASSWORD, setOwnPassword, validateNewPassword } from '../lib/account';
import { supabase } from '../lib/supabase';
import { cn } from '../lib/util';
import { Button } from './ui';

/** Formulário de nova senha + confirmação, usado no primeiro acesso e em Ajustes. */
export function PasswordForm({ submitLabel, onDone, className }: { submitLabel: string; onDone: () => void; className?: string }) {
  const id = useId();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const invalid = validateNewPassword(password, confirm);
    if (invalid) return setErr(invalid);
    if (!supabase) return;
    setBusy(true);
    setErr(null);
    const error = await setOwnPassword(supabase, password);
    setBusy(false);
    if (error) return setErr(error);
    setPassword('');
    setConfirm('');
    onDone();
  };

  return (
    <form onSubmit={submit} className={className} aria-describedby={err ? `${id}-err` : `${id}-hint`} noValidate>
      <label className="label" htmlFor={`${id}-new`}>
        Nova senha
      </label>
      <input
        id={`${id}-new`}
        className="field"
        type={show ? 'text' : 'password'}
        autoComplete="new-password"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        aria-invalid={!!err || undefined}
        required
        minLength={MIN_PASSWORD}
      />
      <label className="label mt-4" htmlFor={`${id}-confirm`}>
        Confirmar senha
      </label>
      <input
        id={`${id}-confirm`}
        className="field"
        type={show ? 'text' : 'password'}
        autoComplete="new-password"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        aria-invalid={!!err || undefined}
        required
      />
      <div className="mt-2 flex items-center justify-between gap-3">
        <p id={`${id}-hint`} className="text-[13px] text-subtle">
          Mínimo de {MIN_PASSWORD} caracteres.
        </p>
        <button type="button" className="min-h-[44px] px-1 text-[14px] font-medium text-brand-text" aria-pressed={show} onClick={() => setShow((s) => !s)}>
          {show ? 'Ocultar senha' : 'Mostrar senha'}
        </button>
      </div>
      <p id={`${id}-err`} role="alert" className={cn('mt-1 min-h-[20px] text-[14px] text-danger', !err && 'invisible')}>
        {err ?? ' '}
      </p>
      <Button type="submit" variant="primary" className="mt-3 w-full min-h-[52px] text-[16px]" disabled={busy}>
        {busy ? 'Salvando…' : submitLabel}
      </Button>
    </form>
  );
}
