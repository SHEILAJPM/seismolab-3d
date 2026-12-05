import { motion } from 'framer-motion';
import { Flag, MoveHorizontal, Play, Square, Waves, type LucideIcon } from 'lucide-react';
import { fmt } from '../../lib/format';

export interface Milestone {
  t: number;
  title: string;
  detail: string;
  icon: LucideIcon;
  color: string;
}

/** Línea de tiempo animada: hitos tomados de la traza del backend. */
export function Timeline({ items }: { items: Milestone[] }) {
  return (
    <ol className="relative ml-2" aria-label="Línea de tiempo del registro">
      <motion.span
        className="absolute bottom-3 left-[13px] top-3 w-0.5 origin-top bg-linear-to-b from-brand to-[#C9D3DC]"
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        aria-hidden
      />
      {items.map((m, i) => (
        <motion.li
          key={m.title}
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4, delay: 0.15 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
          className="relative flex gap-3 pb-4 last:pb-0"
        >
          <span className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white shadow ring-1 ring-black/5" style={{ color: m.color }}>
            <m.icon size={14} aria-hidden />
          </span>
          <div className="min-w-0 pt-0.5">
            <p className="text-[13px] font-medium text-ink">
              <span className="num mr-2 text-muted">{fmt(m.t, 2)} s</span>
              {m.title}
            </p>
            <p className="text-[12px] text-muted">{m.detail}</p>
          </div>
        </motion.li>
      ))}
    </ol>
  );
}

export const TL_ICONS = { start: Play, peakA: Waves, peakU: MoveHorizontal, end: Square, flag: Flag };
