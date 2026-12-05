import { motion } from 'framer-motion';
import { PlugZap, RefreshCw, FlaskConical } from 'lucide-react';
import { API_URL } from '../api/client';
import { Button, Notice } from './ui';

const LOCAL = /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(API_URL);

/** Diálogo cuando el backend no responde en 4 s. Ofrece reintentar o continuar con datos de demostración. */
export function ConnectionGate({ onRetry, onDemo, retrying }: { onRetry: () => void; onDemo: () => void; retrying: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-bg p-4"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gate-title"
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="glass w-full max-w-md p-6"
      >
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FDECEC] text-critical">
          <PlugZap size={22} aria-hidden />
        </div>
        <h2 id="gate-title" className="text-lg font-semibold tracking-tight">
          El backend no respondió
        </h2>
        <p className="mt-1.5 text-sm text-muted">
          No hubo respuesta válida de <span className="num text-ink">{API_URL}/health</span> (límite: 4 s).
          {LOCAL ? ' Comprueba que Uvicorn esté corriendo en esa dirección.' : ' Si el servidor estaba en reposo, puede tardar alrededor de un minuto en despertar.'}
        </p>
        {LOCAL ? (
          <pre className="num mt-3 overflow-x-auto rounded-xl bg-[#0F1C2B] px-3 py-2.5 text-[12px] text-[#CFF5EF]">
            python -m uvicorn main:app --host 127.0.0.1 --port 8000
          </pre>
        ) : (
          <p className="mt-3 flex items-center gap-2 text-[13px] font-medium text-ink" role="status" aria-live="polite">
            <RefreshCw size={14} className="animate-spin text-brand motion-reduce:animate-none" aria-hidden />
            Reintentando automáticamente…
          </p>
        )}
        <Notice tone="caution" className="mt-4" title="Modo demostración">
          Usa respuestas capturadas del backend real para el caso de ejemplo (VIV-02 · registro SULL). No calcula otros registros ni parámetros.
        </Notice>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="primary" icon={RefreshCw} onClick={onRetry} disabled={retrying} autoFocus>
            {retrying ? 'Reintentando…' : 'Reintentar'}
          </Button>
          <Button icon={FlaskConical} onClick={onDemo}>
            Continuar con datos de demostración
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}
