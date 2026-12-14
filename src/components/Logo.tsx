import { cn } from '../lib/util';

/** Símbolo GymTrack: linha ascendente laranja sobre grafite. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={cn('shrink-0', className)}>
      <rect width="64" height="64" rx="15" fill="#1B1D21" />
      <path d="M13 46L25 35L34 40.5L46 25" fill="none" stroke="#FF7825" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="48.5" cy="21.5" r="6" fill="#FF7825" />
    </svg>
  );
}

/** Logotipo completo. "Gym" acompanha a cor do texto do tema; "Track" é sempre laranja. */
export function Logo({ size = 28, className, wordmark = true }: { size?: number; className?: string; wordmark?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)} role="img" aria-label="GymTrack">
      <LogoMark size={size} />
      {wordmark && (
        <span aria-hidden="true" className="font-display font-bold tracking-[-0.01em]" style={{ fontSize: Math.round(size * 0.68) }}>
          <span className="text-fg">Gym</span>
          <span className="text-[#FF7825]">Track</span>
        </span>
      )}
    </span>
  );
}
