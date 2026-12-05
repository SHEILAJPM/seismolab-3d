/**
 * Cliente tipado de SEISMOLAB Backend 1.0. Solo usa los endpoints que existen:
 *   GET /health · GET /records · POST /demo · POST /analyze · POST /documents/analyze
 *   POST /review · POST /review/demo (flujo principal) · POST /ai/recomendaciones
 * En modo demostración responde con salidas capturadas del backend real (src/mocks/),
 * y rechaza cualquier petición que no pueda responder sin calcular.
 */
import type { ZodType } from 'zod';
import {
  AIResultSchema,
  AnalysisSchema,
  DocumentResultSchema,
  HealthSchema,
  RecordListSchema,
  ReviewSchema,
  type Review,
  type AIResult,
  type Analysis,
  type AnalyzeRequest,
  type Channel,
  type DocumentResult,
  type Health,
  type RecordItem,
} from './schemas';
import { useApp } from '../store/app';

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || 'http://127.0.0.1:8000';

export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
    public kind: 'network' | 'http' | 'schema' | 'demo' | 'timeout' = 'http',
  ) {
    super(message);
  }
}

const isDemo = () => useApp.getState().demoMode;

async function request<T>(path: string, schema: ZodType<T>, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 60_000);
  let res: Response;
  try {
    res = await fetch(API_URL + path, { ...init, signal: ctrl.signal });
  } catch (e) {
    if (ctrl.signal.aborted) throw new ApiError('El backend no respondió a tiempo', undefined, 'timeout');
    throw new ApiError(`No se pudo conectar con el backend (${API_URL})`, undefined, 'network');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') detail = body.detail;
      else if (Array.isArray(body?.detail)) detail = body.detail.map((d: { msg?: string }) => d.msg).join('; ');
    } catch {
      /* sin cuerpo JSON */
    }
    throw new ApiError(detail, res.status, 'http');
  }
  const json = await res.json();
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    console.error(parsed.error);
    throw new ApiError('La respuesta del backend no coincide con el contrato esperado', res.status, 'schema');
  }
  return parsed.data;
}

const postJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const demoUnavailable = () =>
  new ApiError(
    'En modo demostración solo está disponible el cálculo capturado del caso de ejemplo. Conecta el backend para calcular otros registros o parámetros.',
    undefined,
    'demo',
  );

const reviewUnavailable = () =>
  new ApiError('La revisión de expedientes se ejecuta en el backend en vivo. En modo demostración no se muestran resultados simulados.', undefined, 'demo');

const loadMocks = () => import('../mocks');

export const api = {
  async health(timeoutMs = 4000): Promise<Health> {
    if (isDemo()) return (await loadMocks()).health;
    return request('/health', HealthSchema, { timeoutMs });
  },

  async records(): Promise<RecordItem[]> {
    if (isDemo()) return (await loadMocks()).records;
    return request('/records', RecordListSchema);
  },

  /** POST /demo: el servidor lee su propio expediente de ejemplo (demo/input) y calcula. */
  async demo(opts: { record_id?: string; channel?: Channel; include_trace?: boolean; spectrum?: boolean } = {}): Promise<DocumentResult> {
    if (isDemo()) {
      const m = await loadMocks();
      if (opts.record_id && opts.record_id !== m.health.default_record_id) throw demoUnavailable();
      return m.demoResult;
    }
    return request('/demo', DocumentResultSchema, postJson({ spectrum: true, include_trace: true, ...opts }));
  },

  async analyze(q: AnalyzeRequest): Promise<Analysis> {
    if (isDemo()) {
      const m = await loadMocks();
      const base = m.demoResult.analysis;
      const same =
        q.record_id === base.record.id &&
        q.channel === base.record.channel &&
        Math.abs(q.model.period_s - base.model.period_s) < 1e-9 &&
        Math.abs(q.model.effective_mass_kg - base.model.effective_mass_kg) < 1e-6 &&
        Math.abs(q.model.damping_ratio - base.model.damping_ratio) < 1e-9;
      if (!same) throw demoUnavailable();
      return base;
    }
    return request('/analyze', AnalysisSchema, postJson(q));
  },

  /** POST /ai/recomendaciones: el backend recalcula el caso y consulta a Claude. No hay versión demo: no se simula IA. */
  async aiRecommendations(q: {
    model: AnalyzeRequest['model'];
    record_id: string;
    channel: Channel;
    expediente?: { case_id: string | null; synthetic: boolean; origen: string };
    consulta?: string;
  }): Promise<AIResult> {
    if (isDemo())
      throw new ApiError('Las recomendaciones con IA necesitan el backend en vivo con credenciales de Anthropic. No se muestran respuestas simuladas.', undefined, 'demo');
    return request('/ai/recomendaciones', AIResultSchema, { ...postJson(q), timeoutMs: 180_000 });
  },

  async analyzeDocuments(
    files: File[],
    opts: { record_id: string; channel: Channel; include_trace: boolean; spectrum: boolean },
  ): Promise<DocumentResult> {
    if (isDemo()) throw demoUnavailable();
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f, f.name));
    fd.append('record_id', opts.record_id);
    fd.append('channel', opts.channel);
    fd.append('include_trace', String(opts.include_trace));
    fd.append('spectrum', String(opts.spectrum));
    return request('/documents/analyze', DocumentResultSchema, { method: 'POST', body: fd });
  },
  /** POST /review: flujo principal (carga → extracción → evaluación → priorización → informe). Sin versión demo. */
  async review(files: File[], opts: { use_ai: boolean; record_id: string; channel: Channel }): Promise<Review> {
    if (isDemo()) throw reviewUnavailable();
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f, f.name));
    fd.append('use_ai', String(opts.use_ai));
    fd.append('record_id', opts.record_id);
    fd.append('channel', opts.channel);
    return request('/review', ReviewSchema, { method: 'POST', body: fd, timeoutMs: 300_000 });
  },

  /** POST /review/demo: el servidor revisa uno de sus expedientes SINTÉTICOS (VIV-03 con observaciones, VIV-02 sin ellas). */
  async reviewDemo(q: { caso: 'VIV-03' | 'VIV-02'; use_ai: boolean; record_id: string; channel: Channel }): Promise<Review> {
    if (isDemo()) throw reviewUnavailable();
    return request('/review/demo', ReviewSchema, { ...postJson(q), timeoutMs: 300_000 });
  },
};
