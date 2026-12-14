import { Check, ChevronRight, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn, fmtNum, parseNum } from '../lib/util';

// ============================================================================
// GymTrack — componentes base. Cores sempre por token (bg-surface, text-muted…).
// Laranja = ação principal / selecionado / em andamento. Verde = concluído.
// Vermelho = erro / destrutivo. Cinza = neutro / desabilitado.
// ============================================================================

/** Superfície. Sem borda por padrão: a separação vem do contraste com o fundo. */
export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-card bg-surface', className)} {...rest}>
      {children}
    </div>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export function Button({ variant = 'secondary', className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-btn px-4 py-2.5 text-[15px] font-semibold transition duration-fast active:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed',
        variant === 'primary' && 'bg-brand text-brand-on',
        variant === 'success' && 'bg-success text-canvas',
        variant === 'secondary' && 'bg-elevated text-fg',
        variant === 'ghost' && 'text-muted active:bg-elevated',
        variant === 'danger' && 'bg-danger/10 text-danger',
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
    <button type="button" aria-label={label} title={label} className={cn('grid place-items-center rounded-full w-11 h-11 text-muted active:bg-elevated transition duration-fast', className)} {...rest}>
      {children}
    </button>
  );
}

/**
 * Caixa de seleção quadrada. Área de toque de 44px; o quadrado visível é menor.
 * Concluída = verde com check (forma + cor, nunca só cor).
 * `outline` destaca em laranja o próximo item pendente.
 */
export function CheckBox({ checked, onChange, size = 'lg', label, outline }: { checked: boolean; onChange: (v: boolean) => void; size?: 'md' | 'lg'; label: string; outline?: boolean }) {
  const box = size === 'lg' ? 'w-7 h-7' : 'w-6 h-6';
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
      className="shrink-0 grid place-items-center w-11 h-11 -m-1.5 rounded-btn"
    >
      <span
        className={cn(
          'grid place-items-center rounded-[8px] border-2 transition-colors duration-fast',
          box,
          checked ? 'bg-success border-success text-canvas animate-pop' : outline ? 'border-brand bg-transparent' : 'border-subtle/70 bg-transparent',
        )}
      >
        {checked && <Check size={size === 'lg' ? 18 : 15} strokeWidth={3.2} />}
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
    <div className={cn('relative min-w-0', className)}>
      <input
        aria-label={label}
        inputMode={decimal ? 'decimal' : 'numeric'}
        enterKeyHint="next"
        className={cn(
          'w-full min-w-0 h-11 rounded-field bg-elevated border border-transparent px-2 text-center text-[16px] tnum outline-none transition-colors duration-fast focus:border-brand placeholder:text-subtle placeholder:font-normal',
          muted ? 'font-normal text-subtle' : 'font-semibold text-fg',
          suffix && 'pr-6',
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
      {suffix && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-subtle">{suffix}</span>}
    </div>
  );
}

export function ProgressBar({ pct, className, tone = 'brand' }: { pct: number; className?: string; tone?: 'brand' | 'success' }) {
  return (
    <div className={cn('h-1.5 rounded-full bg-elevated overflow-hidden', className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full transition-[width] duration-slow', tone === 'success' ? 'bg-success' : 'bg-brand')} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

/** Barra segmentada: um segmento por item, com estado próprio (concluído, atual, pendente). */
export type SegState = 'done' | 'current' | 'pending' | 'rest';
export function SegmentBar({ states, className, label }: { states: SegState[]; className?: string; label?: string }) {
  const done = states.filter((s) => s === 'done').length;
  return (
    <div className={cn('flex gap-1', className)} role="img" aria-label={label ?? `${done} de ${states.length} concluídos`}>
      {states.map((s, i) => (
        <span
          key={i}
          className={cn(
            'h-1.5 flex-1 rounded-full transition-colors duration-base',
            s === 'done' && 'bg-success',
            s === 'current' && 'bg-brand',
            s === 'pending' && 'bg-elevated',
            s === 'rest' && 'bg-elevated/50',
          )}
        />
      ))}
    </div>
  );
}

/** Opção selecionável compacta (filtros). Selecionado = laranja suave + texto laranja. */
export function Chip({ active, children, onClick, className }: { active?: boolean; children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'shrink-0 min-h-[36px] rounded-[10px] px-3 text-[13px] font-semibold transition-colors duration-fast',
        active ? 'bg-brand/15 text-brand-text' : 'bg-elevated text-muted',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Controle segmentado estilo iOS. */
export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  className,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex rounded-btn bg-elevated p-0.5', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex-1 min-h-[36px] rounded-[10px] px-2 text-[13px] font-semibold transition-colors duration-fast',
              on ? 'bg-surface text-fg shadow-[0_1px_2px_rgb(0_0_0/0.18)]' : 'text-muted',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Prende o foco dentro do painel, fecha com Esc e devolve o foco ao fechar. */
function useDialogFocus(open: boolean, ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const t = setTimeout(() => {
      if (node && !node.contains(document.activeElement)) node.focus({ preventScroll: true });
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab' && node) {
        const els = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, [open, ref]);
}

function useBodyLock(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
}

/** Painel deslizante de baixo para cima (tela cheia opcional). Acessível: diálogo modal com foco gerenciado. */
export function Sheet({ open, onClose, title, children, full, footer }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; full?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useBodyLock(open);
  useDialogFocus(open, ref, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/55 animate-fade" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={cn('relative mx-auto w-full max-w-xl bg-canvas rounded-t-sheet flex flex-col animate-sheet outline-none', full ? 'h-[94dvh]' : 'max-h-[90dvh]')}
      >
        <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-subtle/40" aria-hidden="true" />
        <div className="flex items-center gap-2 pl-5 pr-3 pt-2 pb-2">
          <h2 id={titleId} className="flex-1 font-display text-headline font-semibold truncate">
            {title}
          </h2>
          <IconButton label="Fechar" onClick={onClose}>
            <X size={22} />
          </IconButton>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-line px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">{footer}</div>}
        {!footer && <div className="pb-safe" />}
      </div>
    </div>,
    document.body,
  );
}

/** Menu de ações (⋯) como folha inferior estilo iOS. */
export interface MenuAction {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
}
export function ActionMenu({ open, onClose, title, actions }: { open: boolean; onClose: () => void; title?: string; actions: MenuAction[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useBodyLock(open);
  useDialogFocus(open, ref, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/55 animate-fade" onClick={onClose} aria-hidden="true" />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title ?? 'Ações'} tabIndex={-1} className="relative mx-auto w-full max-w-xl px-3 pb-[max(env(safe-area-inset-bottom),12px)] animate-sheet outline-none">
        <div className="group-list" role="menu">
          {title && <div className="px-4 py-3 text-center text-footnote text-muted">{title}</div>}
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              disabled={a.disabled}
              onClick={() => {
                onClose();
                a.onSelect();
              }}
              className={cn('flex w-full min-h-[52px] items-center gap-3 px-4 text-left text-[16px] active:bg-elevated disabled:opacity-40', a.danger ? 'text-danger' : 'text-fg')}
            >
              {a.icon && <span className={cn('shrink-0', a.danger ? 'text-danger' : 'text-muted')}>{a.icon}</span>}
              <span className="flex-1">
                {a.label}
                {a.hint && <span className="block text-footnote text-muted">{a.hint}</span>}
              </span>
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} className="mt-2 w-full min-h-[52px] rounded-card bg-surface text-[16px] font-semibold active:bg-elevated">
          Cancelar
        </button>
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
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    pushConfirm = setCur;
    return () => {
      pushConfirm = null;
    };
  }, []);
  const close = (v: boolean) => {
    cur?.resolve(v);
    setCur(null);
  };
  useDialogFocus(!!cur, ref, () => close(false));
  if (!cur) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center p-6">
      <div className="absolute inset-0 bg-black/55 animate-fade" onClick={() => close(false)} aria-hidden="true" />
      <div ref={ref} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" tabIndex={-1} className="relative w-full max-w-sm rounded-sheet bg-surface p-5 animate-slideup outline-none">
        <h2 id="confirm-title" className="font-display text-headline font-semibold">
          {cur.title}
        </h2>
        {cur.message && <p className="mt-2 text-[15px] text-muted whitespace-pre-line">{cur.message}</p>}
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

// -------- Toast (discreto, apenas quando há algo a comunicar) --------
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
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 top-[max(env(safe-area-inset-top),12px)] z-[70] rounded-btn bg-fg text-canvas px-4 py-2.5 text-[14px] font-medium shadow-lg animate-slideup max-w-[90vw] text-center"
    >
      {msg}
    </div>,
    document.body,
  );
}

/** Seção com título discreto em sentence case. */
export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('mt-7', className)}>
      <div className="flex items-end justify-between gap-2 mb-2 px-1">
        <h2 className="font-display text-[17px] font-semibold text-fg">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ icon, title, text, children }: { icon?: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <Card className="px-5 py-8 text-center">
      {icon && <div className="mx-auto mb-3 grid place-items-center text-subtle">{icon}</div>}
      <div className="font-semibold text-headline">{title}</div>
      {text && <p className="mt-1 text-[15px] text-muted">{text}</p>}
      {children && <div className="mt-5">{children}</div>}
    </Card>
  );
}

/** Linha de lista agrupada (Ajustes, menus). */
export function ListRow({
  label,
  hint,
  value,
  icon,
  onClick,
  danger,
  chevron = !!onClick,
  children,
  className,
  ...rest
}: {
  label: ReactNode;
  hint?: ReactNode;
  value?: ReactNode;
  icon?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  chevron?: boolean;
  children?: ReactNode;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLElement>, 'onClick'>) {
  const body = (
    <>
      {icon && <span className={cn('shrink-0', danger ? 'text-danger' : 'text-muted')}>{icon}</span>}
      <span className="flex-1 min-w-0">
        <span className={cn('block text-[16px]', danger ? 'text-danger' : 'text-fg')}>{label}</span>
        {hint && <span className="block text-footnote text-muted">{hint}</span>}
      </span>
      {value !== undefined && <span className="shrink-0 text-[15px] text-muted tnum">{value}</span>}
      {children}
      {chevron && <ChevronRight size={18} className="shrink-0 text-subtle" aria-hidden="true" />}
    </>
  );
  const cls = cn('flex w-full min-h-[52px] items-center gap-3 px-4 py-2.5 text-left', className);
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, 'active:bg-elevated')} {...rest}>
      {body}
    </button>
  ) : (
    <div className={cls} {...rest}>
      {body}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full min-h-[52px] items-center gap-3 px-4 py-2.5 text-left">
      <span className="flex-1 min-w-0">
        <span className="block text-[16px] text-fg">{label}</span>
        {hint && <span className="block text-footnote text-muted">{hint}</span>}
      </span>
      <span className={cn('relative shrink-0 w-[51px] h-[31px] rounded-full transition-colors duration-base', checked ? 'bg-brand' : 'bg-elevated')}>
        <span className={cn('absolute top-[2px] left-[2px] w-[27px] h-[27px] rounded-full bg-white shadow transition-transform duration-base', checked && 'translate-x-5')} />
      </span>
    </button>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden="true" />;
}
