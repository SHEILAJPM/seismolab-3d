/** Marca propia de SEISMOLAB 3D: trazo sísmico sobre un bloque teal. */
export function LogoMark({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#14B8A6" />
          <stop offset="1" stopColor="#0D9488" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#lg)" />
      <path d="M4 17h5l2.5-6 4 12 3.5-15 3 9H28" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <div className="leading-none">
        <p className="text-[15px] font-semibold tracking-tight text-ink">
          SEISMOLAB <span className="text-brand">3D</span>
        </p>
        <p className="mt-0.5 text-[10.5px] font-medium text-muted">Piura · Perú</p>
      </div>
    </div>
  );
}
