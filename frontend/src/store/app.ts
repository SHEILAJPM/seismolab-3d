import { create } from 'zustand';
import type { Channel, ModelInput } from '../api/schemas';

export type View = 'revision' | 'monitoreo' | 'detalle' | 'simulacion' | 'documentos' | 'ia';
export const VIEWS: View[] = ['revision', 'monitoreo', 'detalle', 'simulacion', 'ia', 'documentos'];

export type Connection = 'checking' | 'online' | 'offline' | 'demo';

export interface Toast {
  id: number;
  tone: 'info' | 'ok' | 'caution' | 'critical';
  title: string;
  body?: string;
}

/** Caso activo: parámetros que se envían a POST /analyze. */
export interface ActiveCase {
  model: ModelInput;
  record_id: string;
  channel: Channel;
  /** Origen del modelo, para mostrar procedencia. */
  origin: { label: string; synthetic: boolean; caseId: string | null };
}

interface AppState {
  view: View;
  setView: (v: View) => void;
  demoMode: boolean;
  setDemoMode: (v: boolean) => void;
  connection: Connection;
  setConnection: (c: Connection) => void;
  booted: boolean;
  setBooted: () => void;
  active: ActiveCase | null;
  setActive: (a: ActiveCase) => void;
  selectRecord: (record_id: string, channel: Channel) => void;
  /** Reproducción en curso (aceleración normalizada 0..1, para vibrar el mapa). */
  playing: boolean;
  setPlaying: (p: boolean) => void;
  toasts: Toast[];
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
  mobileSheetOpen: boolean;
  setMobileSheetOpen: (v: boolean) => void;
}

let toastId = 0;

const viewFromHash = (): View => {
  const h = (typeof window !== 'undefined' ? window.location.hash.slice(1) : '') as View;
  return VIEWS.includes(h) ? h : 'revision';
};

export const useApp = create<AppState>((set) => ({
  view: viewFromHash(),
  setView: (view) => {
    if (typeof window !== 'undefined' && window.location.hash.slice(1) !== view) window.history.pushState(null, '', `#${view}`);
    set({ view });
  },
  demoMode: false,
  setDemoMode: (demoMode) => set({ demoMode, connection: demoMode ? 'demo' : 'checking' }),
  connection: 'checking',
  setConnection: (connection) => set({ connection }),
  booted: false,
  setBooted: () => set({ booted: true }),
  active: null,
  setActive: (active) => set({ active }),
  selectRecord: (record_id, channel) => set((s) => (s.active ? { active: { ...s.active, record_id, channel } } : s)),
  playing: false,
  setPlaying: (playing) => set({ playing }),
  toasts: [],
  toast: (t) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), 5200);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
  mobileSheetOpen: true,
  setMobileSheetOpen: (mobileSheetOpen) => set({ mobileSheetOpen }),
}));

/** Canal por defecto que acepta un registro según su lista de canales. */
export const defaultChannel = (channels: Channel[]): Channel => (channels.includes('E') ? 'E' : channels[0]);
