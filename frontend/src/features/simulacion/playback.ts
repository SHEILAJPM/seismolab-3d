/**
 * Reproducción temporal de la traza que devuelve POST /analyze (include_trace=true):
 * time_s, ground_acceleration_m_s2, relative_displacement_cm. No genera datos: solo recorre la serie.
 */
import { create } from 'zustand';
import { argAbsMax, absMax } from '../../lib/signal';
import { setMapShake } from '../monitoreo/MapView';

export interface Trace {
  t: number[];
  a: number[]; // m/s²
  u: number[]; // cm
}

export interface Frame {
  time: number;
  i: number;
  a: number;
  u: number;
}

interface PlaybackState {
  trace: Trace | null;
  label: string;
  duration: number;
  peakA: { i: number; t: number; v: number } | null;
  peakU: { i: number; t: number; v: number } | null;
  maxA: number;
  maxU: number;
  playing: boolean;
  speed: number;
  /** Tiempo actual (actualizado ~20 Hz para el HUD). */
  time: number;
  started: boolean;
  load: (trace: Trace, label: string) => void;
  play: () => void;
  pause: () => void;
  stop: () => void;
  seek: (t: number) => void;
  setSpeed: (s: number) => void;
}

const G = 9.80665;
let current = 0;
let raf = 0;
let last = 0;
let lastHud = 0;
const listeners = new Set<(f: Frame) => void>();

/** Suscripción por cuadro (para SVG/canvas). Devuelve la función para cancelar. */
export function onFrame(fn: (f: Frame) => void) {
  listeners.add(fn);
  emit();
  return () => {
    listeners.delete(fn);
  };
}

const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function indexAt(tr: Trace, time: number) {
  const dt = tr.t.length > 1 ? tr.t[1] - tr.t[0] : 1;
  return Math.max(0, Math.min(tr.t.length - 1, Math.round(time / dt)));
}

function emit() {
  const s = usePlayback.getState();
  if (!s.trace) return;
  const i = indexAt(s.trace, current);
  const f: Frame = { time: current, i, a: s.trace.a[i], u: s.trace.u[i] };
  listeners.forEach((fn) => fn(f));
  // Vibración leve del mapa proporcional a la aceleración medida (máx. ~5 px). Desactivada con movimiento reducido.
  if (s.playing && !reduce() && s.maxA > 0) {
    const k = (Math.abs(f.a) / s.maxA) * 5;
    setMapShake((Math.random() - 0.5) * 2 * k, (Math.random() - 0.5) * 2 * k);
  } else setMapShake(0, 0);
}

function tick(now: number) {
  const s = usePlayback.getState();
  if (!s.playing || !s.trace) return;
  const dt = (now - last) / 1000;
  last = now;
  current = Math.min(s.duration, current + dt * s.speed);
  emit();
  if (now - lastHud > 50) {
    lastHud = now;
    usePlayback.setState({ time: current });
  }
  if (current >= s.duration) {
    usePlayback.setState({ playing: false, time: current });
    setMapShake(0, 0);
    return;
  }
  raf = requestAnimationFrame(tick);
}

export const usePlayback = create<PlaybackState>((set, get) => ({
  trace: null,
  label: '',
  duration: 0,
  peakA: null,
  peakU: null,
  maxA: 0,
  maxU: 0,
  playing: false,
  speed: 1,
  time: 0,
  started: false,
  load: (trace, label) => {
    cancelAnimationFrame(raf);
    current = 0;
    const ia = argAbsMax(trace.a);
    const iu = argAbsMax(trace.u);
    set({
      trace,
      label,
      duration: trace.t[trace.t.length - 1] ?? 0,
      peakA: { i: ia, t: trace.t[ia], v: trace.a[ia] / G },
      peakU: { i: iu, t: trace.t[iu], v: trace.u[iu] },
      maxA: absMax(trace.a),
      maxU: absMax(trace.u),
      playing: false,
      started: false,
      time: 0,
    });
    emit();
  },
  play: () => {
    const s = get();
    if (!s.trace) return;
    if (current >= s.duration) current = 0;
    set({ playing: true, started: true });
    last = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  },
  pause: () => {
    cancelAnimationFrame(raf);
    set({ playing: false, time: current });
    setMapShake(0, 0);
  },
  stop: () => {
    cancelAnimationFrame(raf);
    current = 0;
    set({ playing: false, started: false, time: 0 });
    setMapShake(0, 0);
    emit();
  },
  seek: (t) => {
    current = Math.max(0, Math.min(get().duration, t));
    set({ time: current });
    emit();
  },
  setSpeed: (speed) => set({ speed }),
}));

export const toG = (a_m_s2: number) => a_m_s2 / G;
