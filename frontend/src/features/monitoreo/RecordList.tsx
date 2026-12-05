import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Search } from 'lucide-react';
import type { RecordItem } from '../../api/schemas';
import { useApp, defaultChannel } from '../../store/app';
import { roleLabel, fmtInt } from '../../lib/format';
import { EmptyState, Skeleton } from '../../components/ui';

const GROUPS: Record<string, string> = { SULLANA2021: 'Sullana 2021 · estaciones triaxiales', HIST: 'Históricos IGP · un canal' };
const groupOf = (id: string) => id.split(':')[0];

export function RecordList({ records, loading, error }: { records?: RecordItem[]; loading: boolean; error?: string }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<string>('todos');
  const active = useApp((s) => s.active);
  const selectRecord = useApp((s) => s.selectRecord);

  const groups = useMemo(() => Array.from(new Set((records ?? []).map((r) => groupOf(r.id)))), [records]);
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (records ?? []).filter(
      (r) => (group === 'todos' || groupOf(r.id) === group) && (!term || r.code.toLowerCase().includes(term) || r.name.toLowerCase().includes(term)),
    );
  }, [records, q, group]);

  if (loading)
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Cargando registros">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  if (error) return <EmptyState title="No se pudo leer GET /records" body={error} />;
  if (!records?.length) return <EmptyState title="Sin registros" body="El backend no devolvió registros." />;

  return (
    <div>
      <div className="mb-2 flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">Buscar estación o registro</span>
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar código o nombre"
            className="w-full rounded-xl border border-white bg-white/80 py-2 pl-8 pr-2 text-[13px] placeholder:text-muted/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          />
        </label>
        <select
          aria-label="Filtrar por grupo"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          className="rounded-xl border border-white bg-white/80 px-2 text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <option value="todos">Todos</option>
          {groups.map((g) => (
            <option key={g} value={g}>
              {g === 'SULLANA2021' ? 'Sullana 2021' : g === 'HIST' ? 'Históricos' : g}
            </option>
          ))}
        </select>
      </div>
      <p className="mb-2 text-[11px] text-muted" aria-live="polite">
        {filtered.length} de {records.length} registros {group !== 'todos' && `· ${GROUPS[group] ?? group}`}
      </p>
      <ul className="space-y-1.5" aria-label="Registros de aceleración disponibles">
        {filtered.map((r, i) => {
          const selected = active?.record_id === r.id;
          return (
            <motion.li
              key={r.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: Math.min(i, 12) * 0.025, ease: [0.22, 1, 0.36, 1] }}
            >
              <button
                onClick={() => selectRecord(r.id, active?.record_id === r.id ? active.channel : defaultChannel(r.channels))}
                aria-pressed={selected}
                className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-all hover:-translate-y-px hover:bg-white hover:shadow-sm active:scale-[0.98] ${selected ? 'bg-white shadow-sm ring-2 ring-brand/60' : 'bg-white/50'}`}
              >
                <span className={`num flex h-9 w-12 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold ${selected ? 'bg-brand text-white' : 'bg-[#E9EEF3] text-ink'}`}>
                  {r.code}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-ink">{r.name}</span>
                  <span className="num block truncate text-[11px] text-muted">
                    {fmtInt(r.sample_rate_hz)} Hz · {fmtInt(r.samples)} muestras · {roleLabel(r.role)}
                  </span>
                </span>
                {selected && <Check size={16} className="text-brand" aria-label="Seleccionado" />}
              </button>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
