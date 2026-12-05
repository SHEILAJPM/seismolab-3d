import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  Bot,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSearch,
  FileText,
  FileUp,
  FlaskConical,
  FolderOpen,
  ListOrdered,
  Loader2,
  OctagonAlert,
  PlayCircle,
  ScrollText,

  Sparkles,
  Trash2,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { useReview, useRecords } from '../../api/hooks';
import type { Priority, Review, ReviewEval, ReviewValue } from '../../api/schemas';
import { useApp } from '../../store/app';
import { Badge, Button, EmptyState, Kpi, Notice, SectionTitle, type Tone } from '../../components/ui';
import { panelVariants } from '../../design/tokens';
import { fmt } from '../../lib/format';

const MAX_FILES = 5;
const MAX_FILE_MB = 8;

type StepId = 'carga' | 'extraccion' | 'evaluacion' | 'priorizacion' | 'informe';
const STEPS: { id: StepId; n: number; title: string; desc: string; icon: LucideIcon }[] = [
  { id: 'carga', n: 1, title: 'Carga del PDF', desc: 'Memoria de cálculo o expediente técnico', icon: FileUp },
  { id: 'extraccion', n: 2, title: 'Extracción automática', desc: 'Periodos, derivas, parámetros sísmicos, tablas', icon: FileSearch },
  { id: 'evaluacion', n: 3, title: 'Evaluación matemática', desc: 'Recalcula y compara con límites', icon: Calculator },
  { id: 'priorizacion', n: 4, title: 'Priorización', desc: 'Hallazgos de alta, media y baja prioridad', icon: ListOrdered },
  { id: 'informe', n: 5, title: 'Informe técnico', desc: 'Qué revisar, por qué, en qué página y qué hacer', icon: ScrollText },
];

const PRIORITY: Record<Priority, { tone: Tone; label: string; icon: LucideIcon }> = {
  alta: { tone: 'critical', label: 'Prioridad alta', icon: OctagonAlert },
  media: { tone: 'caution', label: 'Prioridad media', icon: AlertTriangle },
  baja: { tone: 'info', label: 'Prioridad baja', icon: ListOrdered },
};

const STATE: Record<string, { tone: Tone; label: string; icon: LucideIcon }> = {
  cumple: { tone: 'ok', label: 'Cumple', icon: CheckCircle2 },
  discrepancia: { tone: 'caution', label: 'Discrepancia', icon: AlertTriangle },
  excede: { tone: 'critical', label: 'Excede el límite', icon: OctagonAlert },
  no_evaluable: { tone: 'caution', label: 'No evaluable', icon: AlertTriangle },
  info: { tone: 'info', label: 'Informativo', icon: Calculator },
};

/**
 * Flujo principal: POST /review (archivos propios) o POST /review/demo (expediente sintético del servidor).
 * La IA (Claude) extrae valores citando página y redacta el informe; las cuentas y la prioridad son deterministas.
 */
export function RevisionView() {
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [useAI, setUseAI] = useState(true);
  const [step, setStep] = useState<StepId>('informe');
  const input = useRef<HTMLInputElement>(null);
  const review = useReview();
  const active = useApp((s) => s.active);
  const demoMode = useApp((s) => s.demoMode);
  const records = useRecords();
  const result = review.data;
  const busy = review.isPending;
  const recordLabel = records.data?.find((r) => r.id === active?.record_id)?.code ?? active?.record_id ?? '—';

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!/\.(pdf|csv)$/i.test(f.name) || next.some((x) => x.name === f.name)) continue;
      next.push(f);
    }
    setFiles(next.slice(0, MAX_FILES));
  };
  const tooBig = files.filter((f) => f.size > MAX_FILE_MB * 1024 * 1024);
  const run = (caso?: 'VIV-03' | 'VIV-02') => {
    if (!active) return;
    setStep('informe');
    review.mutate({ files: caso ? null : files, caso, use_ai: useAI, record_id: active.record_id, channel: active.channel });
  };

  return (
    <motion.div
      variants={panelVariants}
      initial="hidden"
      animate="show"
      exit="exit"
      className="glass scroll-thin fixed inset-x-3 bottom-3 top-[72px] z-20 overflow-y-auto p-4 md:inset-x-auto md:left-4 md:top-[84px] md:bottom-4 md:w-[min(1180px,calc(100vw-2rem))] md:p-6"
      aria-label="Revisión de expedientes estructurales"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Revisión automática de expedientes estructurales</h1>
          <p className="mt-0.5 max-w-3xl text-[13px] text-muted">
            Sube la memoria de cálculo o el expediente técnico. La IA extrae los valores citando la página, el sistema recalcula las operaciones compatibles,
            prioriza los hallazgos y entrega un informe: <strong className="text-ink">qué revisar, por qué, en qué página y qué acción tomar</strong>.
          </p>
        </div>
        <Badge tone="info" icon={Sparkles}>
          IA: Claude Opus 5.5
        </Badge>
      </div>

      <Stepper current={result ? step : null} busy={busy} onSelect={result ? setStep : undefined} result={result} />

      <div className="mt-5 grid gap-5 lg:grid-cols-[330px_1fr]">
        {/* Paso 1: carga */}
        <div className="space-y-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              addFiles(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors ${drag ? 'border-brand bg-brand-soft/50' : 'border-[#C9D3DC] bg-white/50'}`}
          >
            <FileUp size={28} className="text-brand" aria-hidden />
            <p className="mt-2 text-sm font-medium">Arrastra la memoria de cálculo (PDF) o tablas CSV</p>
            <p className="text-[12px] text-muted">Hasta {MAX_FILES} archivos · {MAX_FILE_MB} MiB c/u · 24 MiB en total</p>
            <Button className="mt-3" icon={FolderOpen} onClick={() => input.current?.click()}>
              Elegir archivos
            </Button>
            <input ref={input} type="file" accept=".pdf,.csv,application/pdf,text/csv" multiple className="sr-only" onChange={(e) => addFiles(e.target.files)} aria-label="Elegir documentos del expediente" />
          </div>

          {files.length > 0 && (
            <ul className="space-y-1.5" aria-label="Archivos seleccionados">
              {files.map((f) => (
                <li key={f.name} className="flex items-center gap-2 rounded-xl bg-white/70 px-3 py-2 text-[13px]">
                  <FileText size={15} className="shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="num text-[11px] text-muted">{fmt(f.size / 1024, 0)} KiB</span>
                  <button onClick={() => setFiles(files.filter((x) => x !== f))} aria-label={`Quitar ${f.name}`} className="rounded p-1 text-muted hover:text-critical">
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {tooBig.length > 0 && <Notice tone="caution">Supera {MAX_FILE_MB} MiB: {tooBig.map((f) => f.name).join(', ')}</Notice>}

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-white/70 px-3 py-2.5 text-[13px] ring-1 ring-black/[.04]">
            <input type="checkbox" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} className="mt-0.5 h-4 w-4" />
            <span>
              <span className="flex items-center gap-1 font-medium text-ink">
                <Bot size={14} aria-hidden /> Usar IA para extraer y redactar
              </span>
              <span className="block text-[12px] text-muted">
                Envía el texto/PDF a Anthropic (Claude). Si no hay credenciales, sigue el lector determinista y el informe por reglas.
              </span>
            </span>
          </label>

          <Button
            variant="primary"
            icon={busy ? Loader2 : ClipboardCheck}
            className="w-full"
            disabled={!files.length || !!tooBig.length || busy || !active || demoMode}
            onClick={() => run()}
          >
            {busy ? 'Revisando…' : 'Revisar expediente'}
          </Button>

          <div className="rounded-2xl bg-white/60 p-3 ring-1 ring-black/[.04]">
            <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted">
              <FlaskConical size={13} aria-hidden /> Probar con un expediente sintético
            </p>
            <div className="mt-2 grid gap-2">
              <Button disabled={busy || !active || demoMode} onClick={() => run('VIV-03')}>
                VIV-03 · con errores de prueba
              </Button>
              <Button disabled={busy || !active || demoMode} onClick={() => run('VIV-02')}>
                VIV-02 · expediente coherente
              </Button>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-muted">Casos hipotéticos del servidor, marcados SINTÉTICO. No son proyectos reales.</p>
          </div>

          {demoMode && (
            <Notice tone="caution" title="Necesita el backend en vivo">
              La revisión se calcula en el servidor. En modo demostración no se muestran resultados simulados.
            </Notice>
          )}
          <p className="text-[11px] leading-snug text-muted">Respuesta sísmica calculada con el registro activo: <span className="num">{recordLabel}</span>.</p>
        </div>

        <div className="min-w-0">
          {review.error && (
            <Notice tone="critical" title="No se pudo completar la revisión" className="mb-4">
              {(review.error as Error).message}
            </Notice>
          )}
          {busy && <Working useAI={useAI} />}
          {!busy && !result && !review.error && (
            <EmptyState
              title="Aún no hay revisión"
              body="Sube un expediente o prueba el caso sintético VIV-03 para ver los cinco pasos: carga, extracción, evaluación, priorización e informe."
            />
          )}
          {!busy && result && <ReviewResult r={result} step={step} setStep={setStep} />}
        </div>
      </div>

      <div className="mt-6 grid gap-2 md:grid-cols-2">
        <Notice tone="caution" title="No reemplaza la evaluación del profesional">
          Es apoyo a la revisión. La decisión y la firma son del ingeniero responsable.
        </Notice>
        <Notice tone="info" title="No predice sismos">
          La respuesta sísmica usa registros ya observados del IGP como referencia.
        </Notice>
      </div>
    </motion.div>
  );
}

/* ---------------------------------------------------------------- Stepper */
function Stepper({ current, busy, onSelect, result }: { current: StepId | null; busy: boolean; onSelect?: (s: StepId) => void; result?: Review }) {
  const counts: Record<StepId, string> = result
    ? {
        carga: `${result.documentos.length} doc.`,
        extraccion: `${result.extraccion.valores.length} valores`,
        evaluacion: `${result.evaluacion.length} cálculos`,
        priorizacion: `${result.hallazgos.length} hallazgos`,
        informe: result.informe.generado_por === 'ia' ? 'por IA' : 'por reglas',
      }
    : ({} as Record<StepId, string>);
  return (
    <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-label="Pasos de la revisión">
      {STEPS.map((s, i) => {
        const selected = current === s.id;
        const done = !!result;
        const Icon = s.icon;
        return (
          <li key={s.id}>
            <button
              type="button"
              disabled={!onSelect}
              onClick={() => onSelect?.(s.id)}
              aria-current={selected ? 'step' : undefined}
              className={`relative flex h-full w-full flex-col items-start gap-1 overflow-hidden rounded-2xl p-3 text-left ring-1 transition-colors ${
                selected ? 'bg-white shadow-[0_8px_24px_-12px_rgba(13,148,136,.55)] ring-brand/40' : 'bg-white/55 ring-black/[.04] enabled:hover:bg-white/80'
              }`}
            >
              {busy && (
                <motion.span
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-brand"
                  initial={{ scaleX: 0, originX: 0 }}
                  animate={{ scaleX: [0, 1, 0], originX: [0, 0, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.18, ease: 'easeInOut' }}
                />
              )}
              <span className="flex w-full items-center gap-2">
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-bold ${done ? 'bg-brand text-white' : 'bg-[#E3EAF0] text-muted'}`}>
                  {done ? <CheckCircle2 size={15} aria-label="Completado" /> : s.n}
                </span>
                <Icon size={15} className="text-brand" aria-hidden />
                {counts[s.id] && <span className="num ml-auto text-[11px] text-muted">{counts[s.id]}</span>}
              </span>
              <span className="text-[13px] font-semibold leading-tight text-ink">
                {s.n}. {s.title}
              </span>
              <span className="text-[11px] leading-snug text-muted">{s.desc}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Working({ useAI }: { useAI: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      <div className="flex items-center gap-3 rounded-2xl bg-white/70 p-4 ring-1 ring-black/[.04]">
        <motion.span animate={reduce ? undefined : { rotate: 360 }} transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}>
          <Loader2 size={20} className="text-brand" aria-hidden />
        </motion.span>
        <div className="text-[13px]">
          <p className="font-semibold text-ink">El backend está revisando el expediente…</p>
          <p className="text-muted">
            {useAI
              ? 'La IA lee el documento y redacta el informe; con documentos largos puede tardar uno o dos minutos.'
              : 'Lector determinista y cálculos locales: suele tardar unos segundos.'}
          </p>
        </div>
      </div>
      <div className="skeleton h-28" />
      <div className="skeleton h-48" />
    </div>
  );
}

/* ---------------------------------------------------------------- Resultado */
function ReviewResult({ r, step, setStep }: { r: Review; step: StepId; setStep: (s: StepId) => void }) {
  const alta = r.hallazgos.filter((h) => h.prioridad === 'alta').length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {r.sintetico && (
          <Badge tone="caution" icon={FlaskConical}>
            EXPEDIENTE SINTÉTICO
          </Badge>
        )}
        <AIStatus label="Extracción" s={r.ia.extraccion} />
        <AIStatus label="Informe" s={r.ia.informe} />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Kpi label="Valores extraídos" value={r.extraccion.valores.length} digits={0} hint={`${r.extraccion.valores.filter((v) => v.verificado).length} verificados en el texto`} />
        <Kpi label="Cálculos" value={r.evaluacion.length} digits={0} hint={`${r.evaluacion.filter((e) => e.estado === 'cumple').length} cumplen`} />
        <Kpi label="Hallazgos" value={r.hallazgos.length} digits={0} hint={`${alta} de prioridad alta`} />
        <Kpi label="Páginas leídas" value={r.documentos.reduce((a, d) => a + (d.paginas ?? 0), 0)} digits={0} hint={`${r.documentos.length} documento(s)`} />
      </div>
      {r.avisos.map((a) => (
        <Notice key={a} tone="caution">
          {a}
        </Notice>
      ))}
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
          {step === 'carga' && <StepCarga r={r} />}
          {step === 'extraccion' && <StepExtraccion r={r} />}
          {step === 'evaluacion' && <StepEvaluacion ev={r.evaluacion} />}
          {step === 'priorizacion' && <StepPriorizacion r={r} onReport={() => setStep('informe')} />}
          {step === 'informe' && <StepInforme r={r} />}
        </motion.div>
      </AnimatePresence>
      <Notice tone="info">{r.aviso_profesional}</Notice>
    </div>
  );
}

function AIStatus({ label, s }: { label: string; s: Review['ia']['extraccion'] }) {
  if (s.estado === 'ok') return <Badge tone="ok" icon={Sparkles}>{`${label}: IA (${s.modelo ?? 'Claude'})`}</Badge>;
  if (s.estado === 'no_solicitada') return <Badge tone="info" icon={Bot}>{`${label}: sin IA (desactivada)`}</Badge>;
  if (s.estado === 'sin_hallazgos') return <Badge tone="info" icon={Bot}>{`${label}: sin hallazgos que redactar`}</Badge>;
  return (
    <span title={s.mensaje}>
      <Badge tone="caution" icon={XCircle}>{`${label}: IA no disponible`}</Badge>
    </span>
  );
}

function StepCarga({ r }: { r: Review }) {
  return (
    <section>
      <SectionTitle>Paso 1 · Documentos cargados</SectionTitle>
      <Table head={['Archivo', 'Tipo', 'Páginas', 'Con texto']}>
        {r.documentos.map((d) => (
          <tr key={d.archivo}>
            <Td className="font-medium">{d.archivo}</Td>
            <Td>{d.tipo.toUpperCase()}</Td>
            <Td num>{d.paginas ?? '—'}</Td>
            <Td num>
              {d.paginas_con_texto ?? '—'}
              {d.paginas != null && d.paginas_con_texto != null && d.paginas_con_texto < d.paginas && (
                <span className="ml-1 text-caution">(escaneadas sin OCR)</span>
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

function StepExtraccion({ r }: { r: Review }) {
  const x = r.extraccion;
  return (
    <section className="space-y-4">
      <div>
        <SectionTitle right={x.sistema_estructural ? <Badge tone="info">{`Sistema: ${x.sistema_estructural}`}</Badge> : undefined}>
          Paso 2 · Valores extraídos con evidencia
        </SectionTitle>
        {x.valores.length === 0 ? (
          <Notice tone="caution">No se encontraron valores reconocibles. Activa la IA o revisa que el PDF tenga texto (no escaneado).</Notice>
        ) : (
          <Table head={['Variable', 'Valor', 'Dónde', 'Fuente', 'Verificación']}>
            {x.valores.map((v) => (
              <ValueRow key={v.id} v={v} />
            ))}
          </Table>
        )}
      </div>
      {x.limites.length > 0 && (
        <div>
          <SectionTitle>Límites declarados por el documento</SectionTitle>
          <ul className="space-y-1.5">
            {x.limites.map((l, i) => (
              <li key={i} className="rounded-xl bg-white/70 px-3 py-2 text-[13px]">
                <span className="font-medium">
                  {l.variable} {l.tipo === 'maximo' ? '≤' : '≥'} <span className="num">{l.valor}</span> {l.unidad !== '-' ? l.unidad : ''}
                </span>
                <span className="ml-2 text-muted">
                  {l.archivo} · página {l.pagina}
                </span>
                <span className="mt-0.5 block text-[12px] italic text-muted">«{l.texto_literal}»</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function ValueRow({ v }: { v: ReviewValue }) {
  return (
    <tr>
      <Td>
        <span className="font-medium">{v.descripcion}</span>
        <span className="block max-w-[260px] truncate text-[11px] italic text-muted" title={v.texto}>
          «{v.texto.replace(/\s+/g, ' ')}»
        </span>
      </Td>
      <Td num>
        {v.valor.toLocaleString('es-PE', { maximumFractionDigits: 6 })} {v.unidad !== '-' ? v.unidad : ''}
      </Td>
      <Td className="text-[12px] text-muted">
        {v.archivo}
        <br />
        {v.ubicacion}
      </Td>
      <Td>
        {v.fuente === 'ia' ? (
          <Badge tone="info" icon={Sparkles}>
            IA
          </Badge>
        ) : (
          <Badge tone="info" icon={FileSearch}>
            Lector
          </Badge>
        )}
      </Td>
      <Td>
        {v.verificado ? (
          <Badge tone="ok">Texto encontrado</Badge>
        ) : (
          <Badge tone="caution" icon={XCircle}>
            No verificado
          </Badge>
        )}
      </Td>
    </tr>
  );
}

function StepEvaluacion({ ev }: { ev: ReviewEval[] }) {
  if (!ev.length) return <Notice tone="caution">No hubo datos suficientes para recalcular ninguna operación.</Notice>;
  return (
    <section>
      <SectionTitle>Paso 3 · Evaluación matemática</SectionTitle>
      <div className="grid gap-2 xl:grid-cols-2">
        {ev.map((e) => {
          const st = STATE[e.estado] ?? STATE.info;
          return (
            <article key={e.id} className="rounded-2xl bg-white/70 p-3 ring-1 ring-black/[.04]">
              <div className="flex items-start justify-between gap-2">
                <h4 className="text-[13px] font-semibold text-ink">
                  <span className="num mr-1 text-muted">{e.id}</span>
                  {e.titulo}
                </h4>
                <Badge tone={st.tone} icon={st.icon}>
                  {st.label}
                </Badge>
              </div>
              <p className="num mt-1 text-[12px] text-brand">{e.formula}</p>
              <dl className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
                <div>
                  <dt className="text-muted">Calculado</dt>
                  <dd className="num font-medium">{num(e.calculado)} {e.unidad !== '-' ? e.unidad : ''}</dd>
                </div>
                <div>
                  <dt className="text-muted">Declarado / límite</dt>
                  <dd className="num font-medium">{num(e.declarado)} {e.unidad !== '-' ? e.unidad : ''}</dd>
                </div>
                <div>
                  <dt className="text-muted">Diferencia</dt>
                  <dd className="num font-medium">{e.diferencia_pct == null ? '—' : `${fmt(e.diferencia_pct, 2)} %`}</dd>
                </div>
              </dl>
              <p className="mt-1.5 text-[11px] text-muted">{e.ubicacion}</p>
              {e.nota && <p className="mt-1 text-[11px] text-caution">{e.nota}</p>}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function StepPriorizacion({ r, onReport }: { r: Review; onReport: () => void }) {
  if (!r.hallazgos.length)
    return (
      <Notice tone="ok" title="Sin hallazgos">
        Todas las comprobaciones posibles cumplen. Esto no certifica el expediente: solo se verificó lo que el sistema pudo leer y recalcular.
      </Notice>
    );
  return (
    <section>
      <SectionTitle right={<Button variant="ghost" icon={ScrollText} onClick={onReport}>Ver informe</Button>}>Paso 4 · Hallazgos priorizados</SectionTitle>
      <ol className="space-y-2">
        {r.hallazgos.map((h) => {
          const p = PRIORITY[h.prioridad];
          return (
            <li key={h.id} className="flex gap-3 rounded-2xl bg-white/70 p-3 ring-1 ring-black/[.04]">
              <span className="num pt-0.5 text-[12px] font-bold text-muted">{h.id}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold text-ink">{h.titulo}</span>
                  <Badge tone={p.tone} icon={p.icon}>
                    {p.label}
                  </Badge>
                </div>
                <p className="mt-0.5 text-[12px] text-muted">{h.detalle}</p>
                <p className="mt-0.5 text-[11px] text-muted">{h.ubicacion}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function StepInforme({ r }: { r: Review }) {
  const setActive = useApp((s) => s.setActive);
  const setView = useApp((s) => s.setView);
  const toast = useApp((s) => s.toast);
  const active = useApp((s) => s.active);
  const pick = (k: string) => r.extraccion.valores.find((v) => v.variable === k && v.verificado && v.valor_si != null)?.valor_si ?? null;
  const T = pick('period_s');
  const M = pick('effective_mass_kg');
  const z = pick('damping_ratio');
  const resp = r.respuesta_sismica;
  const byIA = r.informe.generado_por === 'ia';
  const md = useMemo(() => toMarkdown(r), [r]);

  return (
    <section className="space-y-4">
      <div className="rounded-2xl bg-linear-to-br from-white to-[#E6F6F4] p-4 ring-1 ring-brand/15">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle>Paso 5 · Informe técnico</SectionTitle>
          <div className="flex items-center gap-2">
            {byIA ? (
              <Badge tone="ok" icon={Sparkles}>
                Redactado por IA
              </Badge>
            ) : (
              <Badge tone="info" icon={ScrollText}>
                Redactado por reglas
              </Badge>
            )}
            <Button icon={Download} onClick={() => download(md, 'informe_revision_seismolab.md')}>
              Descargar (.md)
            </Button>
          </div>
        </div>
        <p className="text-[14px] leading-relaxed text-ink">{r.informe.resumen}</p>
      </div>

      {r.informe.items.length === 0 ? (
        <Notice tone="ok" title="Nada que observar">
          No se registraron hallazgos en lo que se pudo leer y recalcular.
        </Notice>
      ) : (
        <ol className="space-y-3">
          {r.informe.items.map((it) => {
            const p = PRIORITY[it.prioridad];
            return (
              <motion.li
                key={it.hallazgo_id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl bg-white/80 p-4 ring-1 ring-black/[.05]"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num text-[12px] font-bold text-muted">{it.hallazgo_id}</span>
                  <Badge tone={p.tone} icon={p.icon}>
                    {p.label}
                  </Badge>
                </div>
                <dl className="mt-2 grid gap-x-4 gap-y-2 text-[13px] md:grid-cols-[120px_1fr]">
                  <dt className="font-semibold text-muted">Qué revisar</dt>
                  <dd className="font-medium text-ink">{it.que_revisar}</dd>
                  <dt className="font-semibold text-muted">Por qué</dt>
                  <dd>{it.por_que}</dd>
                  <dt className="font-semibold text-muted">Dónde</dt>
                  <dd className="num text-[12px]">{it.pagina}</dd>
                  <dt className="font-semibold text-muted">Acción</dt>
                  <dd>{it.accion}</dd>
                </dl>
              </motion.li>
            );
          })}
        </ol>
      )}

      {resp && (
        <div className="rounded-2xl bg-white/70 p-4 ring-1 ring-black/[.04]">
          <SectionTitle>Respuesta ante un sismo ya registrado (referencia)</SectionTitle>
          {resp.error || !resp.response ? (
            <Notice tone="caution">{resp.error ?? 'No se pudo calcular la respuesta.'}</Notice>
          ) : (
            <>
              <p className="mb-2 text-[12px] text-muted">
                Modelo de un grado de libertad con T, M y ζ del expediente frente al registro {resp.record?.station} ({resp.record?.name}).
              </p>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                <Kpi label="Desplazamiento" value={resp.response.sd_cm} unit="cm" digits={3} />
                <Kpi label="PSA" value={resp.response.psa_g} unit="g" digits={3} />
                <Kpi label="Cortante equivalente" value={resp.response.equivalent_base_shear_kN} unit="kN" digits={1} />
                <Kpi label="PGA del registro" value={resp.ground_motion?.pga_g} unit="g" digits={3} />
              </div>
              {T != null && M != null && z != null && active && (
                <Button
                  className="mt-3"
                  icon={PlayCircle}
                  onClick={() => {
                    setActive({
                      ...active,
                      model: { period_s: T, effective_mass_kg: M, damping_ratio: z },
                      origin: { label: 'Modelo del expediente revisado', synthetic: r.sintetico, caseId: null },
                    });
                    toast({ tone: 'ok', title: 'Modelo aplicado', body: 'El expediente revisado es ahora el caso activo.' });
                    setView('simulacion');
                  }}
                >
                  Ver la simulación de este edificio
                </Button>
              )}
            </>
          )}
        </div>
      )}
      <Notice tone="caution" title="Decide el profesional">
        El informe señala qué revisar; no aprueba ni rechaza el expediente.
      </Notice>
    </section>
  );
}

/* ---------------------------------------------------------------- utilidades */
function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="scroll-thin overflow-x-auto rounded-2xl bg-white/70 ring-1 ring-black/[.04]">
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="border-b border-black/[.06] text-[11px] uppercase tracking-wide text-muted">
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-black/[.04] [&>tr:last-child]:border-0">{children}</tbody>
      </table>
    </div>
  );
}

function Td({ children, num: isNum, className = '' }: { children: React.ReactNode; num?: boolean; className?: string }) {
  return <td className={`px-3 py-2 align-top ${isNum ? 'num whitespace-nowrap' : ''} ${className}`}>{children}</td>;
}

const num = (v: number | null) => (v == null ? '—' : Math.abs(v) >= 1000 ? fmt(v, 0) : Math.abs(v) < 0.01 && v !== 0 ? v.toPrecision(3) : fmt(v, 4));

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toMarkdown(r: Review): string {
  const L: string[] = [];
  L.push('# Informe de revisión estructural · SEISMOLAB', '');
  if (r.sintetico) L.push('> **EXPEDIENTE SINTÉTICO** · solo para prueba del software.', '');
  L.push(`Documentos: ${r.documentos.map((d) => `${d.archivo}${d.paginas ? ` (${d.paginas} p.)` : ''}`).join(', ')}`, '');
  L.push(`Redactado por: ${r.informe.generado_por === 'ia' ? `IA (${r.ia.informe.modelo ?? 'Claude'})` : 'reglas deterministas'}`, '');
  L.push('## Resumen', '', r.informe.resumen, '');
  L.push('## Qué revisar', '');
  if (!r.informe.items.length) L.push('Sin hallazgos.', '');
  r.informe.items.forEach((it) => {
    L.push(`### ${it.hallazgo_id} · ${it.que_revisar} (prioridad ${it.prioridad})`, '', `- **Por qué:** ${it.por_que}`, `- **Dónde:** ${it.pagina}`, `- **Acción:** ${it.accion}`, '');
  });
  L.push('## Evaluación matemática', '', '| Id | Comprobación | Fórmula | Calculado | Declarado/límite | Dif. % | Estado |', '|---|---|---|---|---|---|---|');
  r.evaluacion.forEach((e) =>
    L.push(`| ${e.id} | ${e.titulo} | ${e.formula} | ${num(e.calculado)} ${e.unidad} | ${num(e.declarado)} ${e.unidad} | ${e.diferencia_pct == null ? '—' : e.diferencia_pct.toFixed(2)} | ${e.estado} |`),
  );
  L.push('', '## Valores extraídos', '', '| Variable | Valor | Dónde | Fuente | Verificado |', '|---|---|---|---|---|');
  r.extraccion.valores.forEach((v) => L.push(`| ${v.descripcion} | ${v.valor} ${v.unidad} | ${v.archivo} · ${v.ubicacion} | ${v.fuente} | ${v.verificado ? 'sí' : 'no'} |`));
  if (r.avisos.length) L.push('', '## Avisos', '', ...r.avisos.map((a) => `- ${a}`));
  L.push('', '---', '', `_${r.aviso_profesional}_`, '');
  return L.join('\n');
}
