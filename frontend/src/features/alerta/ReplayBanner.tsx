import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, History, Pause, Play, X } from 'lucide-react';
import { usePlayback, toG } from '../simulacion/playback';
import { useApp } from '../../store/app';
import { fmt } from '../../lib/format';

/**
 * Banner de reproducción. El backend NO emite alertas en vivo; este banner aparece solo cuando
 * el usuario reproduce un registro ya observado, y cuenta el tiempo hasta el pico real de aceleración.
 *
 * inline: dentro de la barra superior (pantallas ≥ 1280 px). Si no, flota bajo la barra.
 */
export function ReplayBanner({ inline = false }: { inline?: boolean }) {
  const started = usePlayback((s) => s.started);
  const trace = usePlayback((s) => s.trace);
  const visible = started && !!trace;
  return (
    <AnimatePresence>
      {visible &&
        (inline ? (
          <motion.div
            key="inline"
            initial={{ y: -24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -24, opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="min-w-0 max-w-[620px] flex-1"
          >
            <BannerBody compact />
          </motion.div>
        ) : (
          <motion.div
            key="floating"
            initial={{ y: -90, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -90, opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none fixed inset-x-0 top-[76px] z-40 flex justify-center px-3 md:top-[86px] xl:hidden"
          >
            <div className="glass pointer-events-auto w-full max-w-[720px] p-2.5 pl-3">
              <BannerBody />
            </div>
          </motion.div>
        ))}
    </AnimatePresence>
  );
}

function BannerBody({ compact = false }: { compact?: boolean }) {
  const { playing, time, peakA, label, play, pause, stop, trace } = usePlayback();
  const setView = useApp((s) => s.setView);
  const view = useApp((s) => s.view);
  const before = peakA ? time < peakA.t : false;
  const remaining = peakA ? Math.max(0, peakA.t - time) : 0;
  const dt = trace && trace.t.length > 1 ? trace.t[1] - trace.t[0] : 1;
  const i = trace ? Math.min(trace.a.length - 1, Math.round(time / dt)) : 0;
  const now = trace ? Math.abs(toG(trace.a[i])) : 0;
  const progress = trace ? time / (trace.t[trace.t.length - 1] || 1) : 0;

  return (
    <div
      role="status"
      aria-live="off"
      className={`relative flex items-center gap-3 overflow-hidden ${compact ? 'rounded-[14px] bg-[#E6F6F4] py-1.5 pl-1.5 pr-1 ring-1 ring-[#0D9488]/25' : ''}`}
    >
      <span className={`flex shrink-0 items-center justify-center rounded-xl bg-brand text-white ${compact ? 'h-8 w-8' : 'h-9 w-9'}`}>
        <History size={17} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[10.5px] font-semibold uppercase tracking-wider text-[#0B6B63]">Reproducción de registro observado · no es una alerta en vivo</p>
        <p className="truncate text-[13px] text-ink">
          <span className="font-semibold">{label}</span>
          {' · '}
          {before ? (
            <>
              Pico de aceleración en <span className="num font-semibold">{fmt(remaining, 1)} s</span>
            </>
          ) : (
            <>
              Pico registrado <span className="num font-semibold">{fmt(Math.abs(peakA?.v ?? NaN), 3)} g</span> en <span className="num">t = {fmt(peakA?.t, 1)} s</span>
            </>
          )}
          <span className="num text-muted max-sm:hidden"> · ahora {fmt(now, 3)} g</span>
        </p>
      </div>
      <button onClick={playing ? pause : play} aria-label={playing ? 'Pausar reproducción' : 'Continuar reproducción'} className="rounded-lg p-2 text-ink hover:bg-white active:scale-[0.97]">
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      {view !== 'detalle' && (
        <button
          onClick={() => setView('detalle')}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-ink shadow-sm hover:-translate-y-px active:scale-[0.97] max-sm:hidden"
        >
          Ver detalle <ArrowRight size={14} aria-hidden />
        </button>
      )}
      <button onClick={stop} aria-label="Detener reproducción" className="rounded-lg p-2 text-muted hover:bg-white hover:text-ink">
        <X size={16} />
      </button>
      <span className="absolute bottom-0 left-0 h-[2px] bg-brand/70" style={{ width: `${(progress * 100).toFixed(2)}%` }} aria-hidden />
    </div>
  );
}
