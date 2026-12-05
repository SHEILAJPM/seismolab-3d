import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { api } from './api/client';
import { useHealth } from './api/hooks';
import { useApp, VIEWS, type View } from './store/app';
import { TopBar } from './components/TopBar';
import { Toasts } from './components/Toasts';
import { LoadingScreen } from './components/LoadingScreen';
import { ConnectionGate } from './components/ConnectionGate';
import { MapView } from './features/monitoreo/MapView';
import { MonitoreoView } from './features/monitoreo/MonitoreoView';
// Vistas con gráficos: se cargan bajo demanda para aligerar el arranque.
const RevisionView = lazy(() => import('./features/revision/RevisionView').then((m) => ({ default: m.RevisionView })));
const DetalleView = lazy(() => import('./features/evento/DetalleView').then((m) => ({ default: m.DetalleView })));
const SimulacionView = lazy(() => import('./features/simulacion/SimulacionView').then((m) => ({ default: m.SimulacionView })));
const IAView = lazy(() => import('./features/ia/IAView').then((m) => ({ default: m.IAView })));
const DocumentosView = lazy(() => import('./features/documentos/DocumentosView').then((m) => ({ default: m.DocumentosView })));
import { ReplayBanner } from './features/alerta/ReplayBanner';

type Phase = 'loading' | 'gate' | 'ready';

export default function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [retrying, setRetrying] = useState(false);
  const view = useApp((s) => s.view);
  const demoMode = useApp((s) => s.demoMode);
  const { setDemoMode, setConnection, setBooted, setActive, toast } = useApp.getState();
  const qc = useQueryClient();
  const health = useHealth();
  const wasOnline = useRef(false);

  /** Arranque: GET /health con 4 s de límite; luego caso inicial desde POST /demo. */
  const boot = async (demo: boolean) => {
    try {
      if (!demo) await api.health(4000);
      setConnection(demo ? 'demo' : 'online');
      const res = await api.demo({ spectrum: true, include_trace: true });
      const a = res.analysis;
      const active = {
        model: { period_s: a.model.period_s, effective_mass_kg: a.model.effective_mass_kg, damping_ratio: a.model.damping_ratio },
        record_id: a.record.id,
        channel: a.record.channel,
        origin: { label: 'Expediente de ejemplo del servidor (POST /demo)', synthetic: res.extraction.synthetic, caseId: res.extraction.case_id },
      };
      qc.setQueryData(['analysis', demo, active.record_id, active.channel, active.model], a);
      qc.setQueryData(['demo-case', demo], res);
      setActive(active);
      setPhase('ready');
      setBooted();
      wasOnline.current = !demo;
      if (demo) toast({ tone: 'caution', title: 'Modo demostración', body: 'Mostrando respuestas capturadas del backend real. No es un cálculo en vivo.' });
      else toast({ tone: 'ok', title: 'Conectado al backend', body: `${a.record.station} · caso ${res.extraction.case_id ?? 'sin ID'} calculado.` });
    } catch (e) {
      setConnection('offline');
      setPhase('gate');
      console.warn(e);
    } finally {
      setRetrying(false);
    }
  };

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void boot(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Servidor en reposo (p. ej. plan gratuito de Render: ~1 min en despertar): mientras se muestra el aviso,
  // se reintenta solo cada 6 s y se conecta en cuanto responda.
  useEffect(() => {
    if (phase !== 'gate' || demoMode) return;
    const id = setInterval(() => {
      if (!retrying) void api.health(5000).then(() => boot(false), () => undefined);
    }, 6000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, demoMode, retrying]);

  // Estado de conexión continuo (sondeo de /health cada 10 s).
  useEffect(() => {
    if (phase !== 'ready' || demoMode) return;
    if (health.isError) {
      setConnection('offline');
      if (wasOnline.current) toast({ tone: 'critical', title: 'Se perdió la conexión con el backend', body: 'Se reintentará automáticamente.' });
      wasOnline.current = false;
    } else if (health.isSuccess) {
      setConnection('online');
      if (!wasOnline.current) toast({ tone: 'ok', title: 'Conexión restablecida' });
      wasOnline.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [health.isError, health.isSuccess, health.dataUpdatedAt, health.errorUpdatedAt, phase, demoMode]);

  // Botón Atrás/Adelante del navegador: la vista sigue al hash (#detalle, #simulacion…).
  useEffect(() => {
    const onPop = () => {
      const h = window.location.hash.slice(1) as View;
      useApp.setState({ view: VIEWS.includes(h) ? h : 'revision' });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">
        Saltar al contenido
      </a>
      <div className="relative h-full w-full overflow-hidden">
        <MapView />
        {phase === 'ready' && (
          <div className="pointer-events-none fixed inset-x-0 top-0 z-30 p-3 md:p-4">
            <TopBar />
          </div>
        )}
        {demoMode && phase === 'ready' && (
          <div className="pointer-events-none fixed bottom-4 left-1/2 z-40 -translate-x-1/2 max-md:bottom-auto max-md:top-[132px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF3E3] px-3 py-1.5 text-[11px] font-bold tracking-wider text-[#92500A] shadow-lg ring-1 ring-[#D97706]/30">
              <FlaskConical size={13} aria-hidden /> DATOS DE DEMOSTRACIÓN
            </span>
          </div>
        )}
        <main id="contenido" className="pointer-events-none fixed inset-0 z-10 [&>*]:pointer-events-auto">
          {phase === 'ready' && (
            <Suspense fallback={null}>
            <AnimatePresence mode="wait">
              {view === 'revision' && <RevisionView key="r" />}
              {view === 'monitoreo' && <MonitoreoView key="m" />}
              {view === 'detalle' && <DetalleView key="d" />}
              {view === 'simulacion' && <SimulacionView key="s" />}
              {view === 'ia' && <IAView key="ia" />}
              {view === 'documentos' && <DocumentosView key="doc" />}
            </AnimatePresence>
            </Suspense>
          )}
        </main>
        {phase === 'ready' && <ReplayBanner />}
        <Toasts />
        <AnimatePresence>{phase === 'loading' && <LoadingScreen message="Conectando con el backend…" />}</AnimatePresence>
        <AnimatePresence>
          {phase === 'gate' && (
            <ConnectionGate
              retrying={retrying}
              onRetry={() => {
                setRetrying(true);
                void boot(false);
              }}
              onDemo={() => {
                setDemoMode(true);
                void boot(true);
              }}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

