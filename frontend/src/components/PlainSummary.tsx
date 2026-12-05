import { motion } from 'framer-motion';
import { MessageSquareText } from 'lucide-react';
import type { Analysis } from '../api/schemas';
import { plainSummary } from '../lib/plain';

/** "En palabras simples": lectura de los resultados para personas no especialistas. */
export function PlainSummary({ a, compact = false }: { a: Analysis; compact?: boolean }) {
  const points = plainSummary(a);
  const shown = compact ? points.filter((p) => ['pga', 'sd', 'v'].includes(p.key)) : points;
  return (
    <section aria-label="Resultados en palabras simples" className="rounded-2xl bg-linear-to-br from-[#E6F6F4] to-white/70 p-4 ring-1 ring-[#0D9488]/15">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-white">
          <MessageSquareText size={15} aria-hidden />
        </span>
        <h3 className="text-[14px] font-semibold text-ink">En palabras simples</h3>
      </div>
      <ul className={`grid gap-2.5 ${compact ? '' : 'md:grid-cols-2'}`}>
        {shown.map((p, i) => (
          <motion.li
            key={p.key}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-xl bg-white/80 px-3 py-2.5"
          >
            <p className="text-[12.5px] font-semibold text-ink">{p.title}</p>
            <p className="mt-0.5 text-[13px] leading-snug text-[#33475B]">{p.text}</p>
          </motion.li>
        ))}
      </ul>
      <p className="mt-2.5 text-[11px] text-muted">
        Lectura automática de las cifras del backend (conversión de unidades, sin IA). No reemplaza la evaluación del profesional.
      </p>
    </section>
  );
}
