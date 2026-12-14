import { Check, X } from 'lucide-react';
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn, fmtNum, parseNum } from '../lib/util';

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-2xl bg-ink-900 border border-ink-700/60', className)} {...rest}>
      {children}
    </div>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({ variant = 'secondary', className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold active:scale-[0.98] transition disabled:opacity-40 disabled:active:scale-100',
        variant === 'primary' && 'bg-brand text-black',
        variant === 'secondary' && 'bg-ink-800 text-ink-100 border border-ink-700',
        variant === 'ghost' && 'text-ink-400',
        variant === 'danger' && 'bg-red-500/15 text-red-500 border border-red-500/30',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function IconButton({ className, children, label, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button aria-label={label} title={label} className={cn('grid place-items-center rounded-full w-10 h-10 text-ink-400 active:bg-ink-800 transition', className)} {...rest}>
      {children}
    </button>
  );
}

/** Caixa de seleção grande, fácil de tocar com uma mão. */
export function CheckBox({ checked, onChange, size = 'lg', label, outline }: { checked: boolean; onChange: (v: boolean) => void; size?: 'md' | 'lg'; label: string; outline?: boolean }) {
  const dim = size === 'lg' ? 'w-9 h-9' : 'w-8 h-8';
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn('shrink-0 grid place-items-center rounded-full transition-all -m-1 p-1', dim)}
      style={{ boxSizing: 'content-box' }}
    >
      <span
        className={cn(
          'grid place-items-center rounded-full w-full h-full border-2 transition-colors',
          checked ? 'bg-brand border-brand text-black animate-pop' : outline ? 'border-brand' : 'border-ink-700 bg-ink-800',
        )}
      >
        {checked && <Check size={size === 'lg' ? 20 : 17} strokeWidth={3.2} />}
      </span>
    </button>
  );
}

/** Campo numérico otimizado para celular (aceita vírgula decimal) com salvamento a cada digitação. */
export function NumField({
  value,
  onChange,
  placeholder,
  decimal = true,
  className,
  label,
  suffix,
  muted = false,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder?: string;
  decimal?: boolean;
  className?: string;
  label: string;
  suffix?: string;
  /** Valor sugerido (ainda não confirmado): exibido em cinza, mas totalmente editável. */
  muted?: boolean;
}) {
  const [text, setText] = useState(value === null ? '' : fmtNum(value, 2).replace(/\./g, ''));
  useEffect(() => {
    const cur = parseNum(text);
    if (cur !== value) setText(value === null ? '' : String(value).replace('.', ','));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className={cn('relative', className)}>
      <input
        aria-label={label}
        inputMode={decimal ? 'decimal' : 'numeric'}
        enterKeyHint="next"
        className={cn(
          'w-full rounded-xl bg-ink-800 border border-ink-700 px-2 py-2.5 text-center tabular-nums outline-none focus:border-brand placeholder:text-ink-400/50 placeholder:font-normal',
          muted ? 'font-normal text-ink-400' : 'font-semibold',
        )}
        data-suggested={muted ? 'true' : undefined}
        value={text}
        placeholder={placeholder}
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d,.]/g, '');
          setText(t);
          const n = parseNum(t);
          if (t === '' || n !== null) onChange(t === '' ? null : n);
        }}
      />
      {suffix && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-ink-400">{suffix}</span>}
    </div>
  );
}

export function ProgressBar({ pct, className }: { pct: number; className?: string }) {
  return (
    <div className={cn('h-2 rounded-full bg-ink-800 overflow-hidden', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

export function Chip({ active, children, onClick, className }: { active?: boolean; children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('rounded-full px-3 py-1.5 text-xs font-semibold border transition', active ? 'bg-brand text-black border-brand' : 'bg-ink-800 text-ink-400 border-ink-700', className)}
    >
      {children}
    </button>
  );
}

/** Painel deslizante de baixo para cima (tela cheia opcional). */
export function Sheet({ open, onClose, title, children, full, footer }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; full?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className={cn('relative bg-ink-950 border-t border-ink-700 rounded-t-3xl flex flex-col animate-slideup', full ? 'h-[94dvh]' : 'max-h-[90dvh]')}>
        <div className="flex items-center gap-2 px-4 pt-3 pb-2">
          <div className="flex-1 font-display text-lg font-bold truncate">{title}</div>
          <IconButton label="Fechar" onClick={onClose}>
            <X size={22} />
          </IconButton>
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-4">{children}</div>
        {footer && <div className="border-t border-ink-700 px-4 pt-3 pb-safe mb-3">{footer}</div>}
        {!footer && <div className="pb-safe" />}
      </div>
    </div>,
    document.body,
  );
}

// -------- Diálogo de confirmação (promessa) --------
interface ConfirmOpts {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}
let pushConfirm: ((o: ConfirmOpts & { resolve: (v: boolean) => void }) => void) | null = null;

export function confirmDialog(o: ConfirmOpts): Promise<boolean> {
  return new Promise((resolve) => {
    if (!pushConfirm) resolve(window.confirm(o.title));
    else pushConfirm({ ...o, resolve });
  });
}

export function ConfirmHost() {
  const [cur, setCur] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  useEffect(() => {
    pushConfirm = setCur;
    return () => {
      pushConfirm = null;
    };
  }, []);
  if (!cur) return null;
  const close = (v: boolean) => {
    cur.resolve(v);
    setCur(null);
  };
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center p-6" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60" onClick={() => close(false)} />
      <div className="relative w-full max-w-sm rounded-3xl bg-ink-900 border border-ink-700 p-5 animate-slideup">
        <div className="font-display text-lg font-bold">{cur.title}</div>
        {cur.message && <p className="mt-2 text-sm text-ink-400 whitespace-pre-line">{cur.message}</p>}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button onClick={() => close(false)}>{cur.cancelLabel ?? 'Cancelar'}</Button>
          <Button variant={cur.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
            {cur.confirmLabel ?? 'Confirmar'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// -------- Toast --------
let pushToast: ((msg: string) => void) | null = null;
export function toast(msg: string) {
  pushToast?.(msg);
}
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    pushToast = (m) => {
      setMsg(m);
      clearTimeout(t);
      t = setTimeout(() => setMsg(null), 2600);
    };
    return () => {
      pushToast = null;
    };
  }, []);
  if (!msg) return null;
  return createPortal(
    <div className="fixed left-1/2 -translate-x-1/2 top-[max(env(safe-area-inset-top),12px)] z-[70] rounded-full bg-ink-100 text-ink-950 px-4 py-2 text-sm font-semibold shadow-lg animate-slideup max-w-[90vw] text-center">
      {msg}
    </div>,
    document.body,
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6">
      <div className="flex items-center justify-between mb-2 px-1">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-400">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ icon, title, text, children }: { icon?: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <Card className="p-6 text-center">
      {icon && <div className="mx-auto mb-3 grid place-items-center w-12 h-12 rounded-full bg-brand/15 text-brand">{icon}</div>}
      <div className="font-semibold">{title}</div>
      {text && <p className="mt-1 text-sm text-ink-400">{text}</p>}
      {children && <div className="mt-4">{children}</div>}
    </Card>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center gap-3 py-3 text-left">
      <div className="flex-1">
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="text-xs text-ink-400">{hint}</div>}
      </div>
      <span className={cn('relative w-12 h-7 rounded-full transition-colors', checked ? 'bg-brand' : 'bg-ink-700')}>
        <span className={cn('absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} />
      </span>
    </button>
  );
}
