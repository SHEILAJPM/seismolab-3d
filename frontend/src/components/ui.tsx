import { animate, motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import { forwardRef, useEffect, useRef, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, OctagonAlert, type LucideIcon } from 'lucide-react';
import { panelVariants } from '../design/tokens';
import { DASH } from '../lib/format';

/* ---------- Panel de vidrio con aparición escalonada ---------- */
type GlassProps = HTMLMotionProps<'section'> & { index?: number; as?: 'section' | 'div' };
export const Glass = forwardRef<HTMLElement, GlassProps>(function Glass({ index = 0, className = '', children, ...rest }, ref) {
  return (
    <motion.section
      ref={ref}
      custom={index}
      variants={panelVariants}
      initial="hidden"
      animate="show"
      exit="exit"
      className={`glass ${className}`}
      {...rest}
    >
      {children}
    </motion.section>
  );
});

/* ---------- Botón con elevación y escala al presionar ---------- */
type BtnProps = HTMLMotionProps<'button'> & { variant?: 'primary' | 'ghost' | 'soft'; icon?: LucideIcon };
export function Button({ variant = 'soft', icon: Icon, className = '', children, ...rest }: BtnProps) {
  const styles = {
    primary: 'bg-brand text-white shadow-[0_10px_24px_-10px_rgba(13,148,136,.7)] hover:bg-[#0b8077]',
    soft: 'bg-white/80 text-ink border border-white shadow-sm hover:bg-white',
    ghost: 'text-muted hover:text-ink hover:bg-white/60',
  }[variant];
  return (
    <motion.button
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.97 }}
      transition={{ duration: 0.18 }}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...rest}
    >
      {Icon && <Icon size={16} aria-hidden />}
      {children as ReactNode}
    </motion.button>
  );
}

/* ---------- Contador animado (sin re-render por frame) ---------- */
export function AnimatedNumber({ value, digits = 2, className = '' }: { value: number | null | undefined; digits?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  const reduce = useReducedMotion();
  const format = (v: number) => v.toLocaleString('es-PE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (value == null || !Number.isFinite(value)) {
      el.textContent = DASH;
      return;
    }
    if (reduce) {
      el.textContent = format(value);
      prev.current = value;
      return;
    }
    const ctrl = animate(prev.current, value, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => (el.textContent = format(v)),
    });
    prev.current = value;
    return () => ctrl.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, digits, reduce]);
  return (
    <span ref={ref} className={`num ${className}`}>
      {value == null ? DASH : format(0)}
    </span>
  );
}

/* ---------- Tarjeta KPI ---------- */
export function Kpi({
  label,
  value,
  unit,
  digits = 2,
  hint,
  loading,
  icon: Icon,
}: {
  label: string;
  value: number | null | undefined;
  unit?: string;
  digits?: number;
  hint?: string;
  loading?: boolean;
  icon?: LucideIcon;
}) {
  return (
    <div className="min-w-0 rounded-2xl bg-white/70 p-3.5 ring-1 ring-black/[.04]">
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
        {Icon && <Icon size={13} aria-hidden />}
        <span className="truncate">{label}</span>
      </div>
      {loading ? (
        <div className="skeleton mt-2 h-7 w-24" />
      ) : (
        <div className="mt-1 flex items-baseline gap-1">
          <AnimatedNumber value={value} digits={digits} className="text-2xl font-semibold text-ink" />
          {unit && value != null && <span className="text-xs text-muted">{unit}</span>}
        </div>
      )}
      {hint && <p className="mt-0.5 truncate text-[11px] text-muted">{hint}</p>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

/* ---------- Avisos semánticos: color + ícono + texto ---------- */
const TONES = {
  info: { icon: Info, cls: 'bg-[#E6F6F4] text-[#0B6B63] ring-[#0D9488]/20', label: 'Información' },
  ok: { icon: CheckCircle2, cls: 'bg-[#E8F7EE] text-[#11793A] ring-[#16A34A]/20', label: 'Correcto' },
  caution: { icon: AlertTriangle, cls: 'bg-[#FDF3E3] text-[#92500A] ring-[#D97706]/25', label: 'Precaución' },
  critical: { icon: OctagonAlert, cls: 'bg-[#FDECEC] text-[#A61B1B] ring-[#DC2626]/25', label: 'Crítico' },
} as const;
export type Tone = keyof typeof TONES;

export function Notice({ tone = 'info', title, children, className = '' }: { tone?: Tone; title?: string; children?: ReactNode; className?: string }) {
  const t = TONES[tone];
  const Icon = t.icon;
  return (
    <div role={tone === 'critical' ? 'alert' : 'note'} className={`flex gap-2.5 rounded-xl px-3 py-2.5 text-[13px] ring-1 ${t.cls} ${className}`}>
      <Icon size={16} className="mt-0.5 shrink-0" aria-label={t.label} />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="leading-snug opacity-90">{children}</div>}
      </div>
    </div>
  );
}

export function Badge({ tone = 'info', icon: Icon, children }: { tone?: Tone; icon?: LucideIcon; children: ReactNode }) {
  const t = TONES[tone];
  const I = Icon ?? t.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${t.cls}`}>
      <I size={12} aria-hidden />
      {children}
    </span>
  );
}

/* ---------- Estado vacío ilustrado ---------- */
export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-8 text-center">
      <svg width="120" height="64" viewBox="0 0 120 64" aria-hidden className="mb-3">
        <rect x="1" y="1" width="118" height="62" rx="14" fill="#F3F6F9" stroke="#DCE4EB" />
        <path d="M10 34h22l5-10 7 20 8-28 6 18h10l4-6 4 6h34" fill="none" stroke="#9FB0BF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 5" />
      </svg>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {body && <p className="mt-1 max-w-xs text-[13px] text-muted">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/* ---------- Fila de dato: etiqueta / valor (mono) ---------- */
export function DataRow({ label, value, unit, note }: { label: string; value: string; unit?: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-black/[.05] py-2 last:border-0">
      <dt className="text-[13px] text-muted">
        {label}
        {note && <span className="ml-1 text-[11px] text-caution">({note})</span>}
      </dt>
      <dd className="num text-right text-[14px] font-medium text-ink">
        {value}
        {unit && value !== DASH && <span className="ml-1 text-xs font-normal text-muted">{unit}</span>}
      </dd>
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h3 className="text-[12px] font-semibold uppercase tracking-wider text-muted">{children}</h3>
      {right}
    </div>
  );
}
