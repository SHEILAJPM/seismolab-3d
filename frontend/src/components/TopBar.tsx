import { motion } from 'framer-motion';
import { Activity, ClipboardCheck, FileText, LineChart, PlayCircle, Sparkles, type LucideIcon } from 'lucide-react';
import { useApp, type View } from '../store/app';
import { useHealth } from '../api/hooks';
import { Wordmark } from './Logo';
import { API_URL } from '../api/client';
import { ReplayBanner } from '../features/alerta/ReplayBanner';

const NAV: { id: View; label: string; icon: LucideIcon }[] = [
  { id: 'revision', label: 'Revisión IA', icon: ClipboardCheck },
  { id: 'monitoreo', label: 'Monitoreo', icon: Activity },
  { id: 'detalle', label: 'Detalle', icon: LineChart },
  { id: 'simulacion', label: 'Simulación', icon: PlayCircle },
  { id: 'ia', label: 'IA Piura', icon: Sparkles },
  { id: 'documentos', label: 'Documentos', icon: FileText },
];

export function TopBar() {
  const view = useApp((s) => s.view);
  const setView = useApp((s) => s.setView);
  return (
    <motion.header
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="glass pointer-events-auto flex items-center gap-3 px-3 py-2 md:gap-5 md:px-4"
    >
      <Wordmark />
      <nav aria-label="Secciones" className="ml-auto md:ml-2">
        <ul role="tablist" className="flex rounded-[14px] bg-[#E9EEF3] p-1">
          {NAV.map(({ id, label, icon: Icon }) => {
            const active = view === id;
            return (
              <li key={id} role="presentation">
                <button
                  role="tab"
                  aria-selected={active}
                  aria-label={label}
                  onClick={() => setView(id)}
                  className={`relative flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[13px] font-medium transition-colors md:px-3 ${active ? 'text-ink' : 'text-muted hover:text-ink'}`}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-pill"
                      className="absolute inset-0 rounded-[10px] bg-white shadow-[0_2px_8px_-2px_rgba(15,28,43,.15)]"
                      transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                    />
                  )}
                  <Icon size={15} className="relative" aria-hidden />
                  <span className="relative max-lg:hidden">{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="hidden min-w-0 flex-1 justify-center xl:flex">
        <ReplayBanner inline />
      </div>
      <ConnectionStatus />
    </motion.header>
  );
}

function ConnectionStatus() {
  const connection = useApp((s) => s.connection);
  const { data } = useHealth();
  const cfg = {
    checking: { color: '#D97706', text: 'Conectando…' },
    online: { color: '#16A34A', text: `Backend en línea${data ? ` · v${data.version}` : ''}` },
    offline: { color: '#DC2626', text: 'Backend sin conexión' },
    demo: { color: '#D97706', text: 'Datos de demostración' },
  }[connection];
  return (
    <div
      className="flex shrink-0 items-center gap-2 rounded-xl bg-white/70 px-2.5 py-1.5 text-[12px] font-medium text-ink ring-1 ring-black/[.04] md:ml-auto xl:ml-0"
      role="status"
      aria-live="polite"
      title={connection === 'demo' ? 'Respuestas capturadas del backend, no en vivo' : API_URL}
    >
      <span className={`pulse-dot inline-block h-2 w-2 rounded-full ${connection === 'online' ? '' : 'after:hidden'}`} style={{ background: cfg.color, color: cfg.color }} />
      <span className="max-sm:sr-only">{cfg.text}</span>
    </div>
  );
}
