import { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, ChevronDown, FileText, FileUp, FolderOpen, ScanSearch, Server, ShieldAlert, Trash2 } from 'lucide-react';
import { useDocumentAnalysis, useRecords, useServerDemo } from '../../api/hooks';
import { useApp } from '../../store/app';
import { Badge, Button, DataRow, EmptyState, Kpi, Notice, SectionTitle } from '../../components/ui';
import { panelVariants } from '../../design/tokens';
import type { DocumentResult } from '../../api/schemas';
import { VARIABLE_LABEL, fmt, fmtInt } from '../../lib/format';
import { useQueryClient } from '@tanstack/react-query';

const MAX_FILES = 5;
const MAX_FILE_MB = 8;

/**
 * Lectura de expedientes: POST /documents/analyze (PDF con texto o CSV variable,valor,unidad).
 * El backend extrae parámetros con evidencia por página/fila y calcula la respuesta.
 */
export function DocumentosView() {
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const upload = useDocumentAnalysis();
  const serverDemo = useServerDemo();
  const active = useApp((s) => s.active);
  const demoMode = useApp((s) => s.demoMode);
  const records = useRecords();
  const result = upload.data ?? serverDemo.data;
  const error = (upload.error ?? serverDemo.error) as Error | null;
  const busy = upload.isPending || serverDemo.isPending;

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!/\.(pdf|csv)$/i.test(f.name)) continue;
      if (next.some((x) => x.name === f.name)) continue;
      next.push(f);
    }
    setFiles(next.slice(0, MAX_FILES));
  };
  const tooBig = files.filter((f) => f.size > MAX_FILE_MB * 1024 * 1024);
  const recordLabel = records.data?.find((r) => r.id === active?.record_id)?.code ?? active?.record_id;

  return (
    <motion.div
      variants={panelVariants}
      initial="hidden"
      animate="show"
      exit="exit"
      className="glass scroll-thin fixed inset-x-3 bottom-3 top-[72px] z-20 overflow-y-auto p-4 md:inset-x-auto md:left-4 md:top-[84px] md:bottom-4 md:w-[min(1080px,calc(100vw-2rem))] md:p-6"
      aria-label="Lectura de documentos"
    >
      <h1 className="text-xl font-semibold tracking-tight">Documentos del expediente</h1>
      <p className="mt-0.5 max-w-2xl text-[13px] text-muted">
        El backend lee PDF con texto y CSV con columnas <span className="num">variable,valor,unidad</span>, extrae el modelo estructural con evidencia y calcula la respuesta con el registro activo ({recordLabel}).
        Sin OCR ni lectura de planos gráficos.
      </p>

      <div className="mt-5 grid gap-5 lg:grid-cols-[380px_1fr]">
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
            className={`flex flex-col items-center rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-colors ${drag ? 'border-brand bg-brand-soft/50' : 'border-[#C9D3DC] bg-white/50'}`}
          >
            <FileUp size={28} className="text-brand" aria-hidden />
            <p className="mt-2 text-sm font-medium">Arrastra hasta {MAX_FILES} archivos PDF o CSV</p>
            <p className="text-[12px] text-muted">Máx. {MAX_FILE_MB} MiB por archivo · 24 MiB en total</p>
            <Button className="mt-3" icon={FolderOpen} onClick={() => input.current?.click()}>
              Elegir archivos
            </Button>
            <input ref={input} type="file" accept=".pdf,.csv,application/pdf,text/csv" multiple className="sr-only" onChange={(e) => addFiles(e.target.files)} aria-label="Elegir documentos" />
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

          <Button
            variant="primary"
            icon={ScanSearch}
            className="w-full"
            disabled={!files.length || !!tooBig.length || busy || !active || demoMode}
            onClick={() => active && upload.mutate({ files, record_id: active.record_id, channel: active.channel })}
          >
            {upload.isPending ? 'Analizando…' : 'Analizar documentos'}
          </Button>
          <Button
            icon={Server}
            className="w-full"
            disabled={busy || !active}
            onClick={() => active && serverDemo.mutate({ record_id: active.record_id, channel: active.channel })}
          >
            {serverDemo.isPending ? 'Calculando…' : 'Usar el expediente de ejemplo del servidor'}
          </Button>
          {demoMode && <Notice tone="caution">La carga de documentos necesita el backend en vivo.</Notice>}
          <Notice tone="info">Los documentos se procesan solo en tu backend local. No se envían a servicios externos.</Notice>
        </div>

        <div className="min-w-0">
          {error && (
            <Notice tone="critical" title="El backend rechazó los documentos" className="mb-4">
              {error.message}
            </Notice>
          )}
          {busy && (
            <div className="space-y-3" aria-busy="true">
              <div className="skeleton h-24" />
              <div className="skeleton h-48" />
            </div>
          )}
          {!busy && !result && !error && <EmptyState title="Aún no hay extracción" body="Sube documentos o usa el expediente de ejemplo del servidor para ver variables, evidencias y resultados." />}
          {!busy && result && <ExtractionResult r={result} />}
        </div>
      </div>
    </motion.div>
  );
}

function ExtractionResult({ r }: { r: DocumentResult }) {
  const e = r.extraction;
  const a = r.analysis;
  const setActive = useApp((s) => s.setActive);
  const setView = useApp((s) => s.setView);
  const toast = useApp((s) => s.toast);
  const qc = useQueryClient();
  const demoMode = useApp((s) => s.demoMode);
  const [open, setOpen] = useState<string | null>(null);

  const apply = () => {
    const next = {
      model: { period_s: a.model.period_s, effective_mass_kg: a.model.effective_mass_kg, damping_ratio: a.model.damping_ratio },
      record_id: a.record.id,
      channel: a.record.channel,
      origin: { label: 'Extraído de documentos (POST /documents/analyze)', synthetic: e.synthetic, caseId: e.case_id },
    };
    qc.setQueryData(['analysis', demoMode, next.record_id, next.channel, next.model], a);
    setActive(next);
    toast({ tone: 'ok', title: 'Modelo aplicado', body: `Caso ${e.case_id ?? 'sin ID'} ahora es el caso activo.` });
    setView('detalle');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">Caso {e.case_id ?? 'sin identificador'}</h2>
        {e.synthetic && <Badge tone="caution">Expediente sintético</Badge>}
        {e.requires_review && (
          <Badge tone="caution" icon={ShieldAlert}>
            Requiere revisión profesional
          </Badge>
        )}
        <Button variant="primary" icon={ArrowRight} className="ml-auto" onClick={apply}>
          Usar este modelo
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Kpi label="Periodo T" value={e.model.period_s} unit="s" digits={4} />
        <Kpi label="Masa modal" value={e.model.effective_mass_kg} unit="kg" digits={0} />
        <Kpi label="Sd máx." value={a.response.sd_cm} unit="cm" digits={3} hint={`Registro ${a.record.station} · ${a.record.channel}`} />
        <Kpi label="Cortante eq." value={a.response.equivalent_base_shear_kN} unit="kN" digits={1} />
      </div>

      <section>
        <SectionTitle>Variables reconocidas y evidencia</SectionTitle>
        <ul className="divide-y divide-black/[.05] rounded-2xl bg-white/60">
          {Object.entries(e.extracted).map(([k, v]) => {
            const [name, unit] = VARIABLE_LABEL[k] ?? [k, ''];
            const ev = e.evidence[k] ?? [];
            const isOpen = open === k;
            return (
              <li key={k}>
                <button
                  onClick={() => setOpen(isOpen ? null : k)}
                  aria-expanded={isOpen}
                  disabled={!ev.length}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-white/70 disabled:cursor-default"
                >
                  <span className="min-w-0 flex-1 text-[13px]">{name}</span>
                  <span className="num text-[13.5px] font-medium">
                    {Math.abs(v) >= 1000 ? fmtInt(v) : fmt(v, v < 1 ? 4 : 2)} <span className="text-xs font-normal text-muted">{unit}</span>
                  </span>
                  <span className="num w-16 text-right text-[11px] text-muted">{ev.length} fuente{ev.length === 1 ? '' : 's'}</span>
                  <ChevronDown size={14} className={`text-muted transition-transform ${isOpen ? 'rotate-180' : ''} ${ev.length ? '' : 'opacity-0'}`} aria-hidden />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.ul
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden px-4"
                    >
                      {ev.map((x, i) => (
                        <li key={i} className="mb-2 rounded-xl bg-[#F3F6F9] px-3 py-2 text-[12px]">
                          <p className="font-medium text-ink">
                            {x.file} · <span className="text-muted">{x.location}</span>
                          </p>
                          {x.raw && <p className="num mt-0.5 whitespace-pre-wrap text-muted">{x.raw}</p>}
                          <p className="num mt-0.5">valor SI: {x.value_si}</p>
                        </li>
                      ))}
                    </motion.ul>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      </section>

      {e.modal_check && (
        <section className="rounded-2xl bg-white/60 p-4">
          <SectionTitle>Comprobación modal (masas y rigideces por nivel)</SectionTitle>
          <dl className="grid gap-x-6 md:grid-cols-2">
            <DataRow label="Periodo del primer modo" value={fmt(e.modal_check.period_s, 5)} unit="s" />
            <DataRow label="Masa modal efectiva" value={fmtInt(e.modal_check.effective_mass_kg)} unit="kg" />
            <DataRow label="Fracción de masa del modo" value={fmt(e.modal_check.mode_mass_fraction * 100, 2)} unit="%" />
            <DataRow label="Forma modal (normalizada al techo)" value={e.modal_check.mode_shape_roof_normalized.map((x) => fmt(x, 3)).join(' · ')} />
          </dl>
        </section>
      )}

      {e.notes.length > 0 && (
        <Notice tone="caution" title="Notas del lector">
          <ul className="list-disc pl-4">
            {e.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Notice tone="caution" title="No reemplaza la evaluación del profesional">
        Los parámetros se extraen de forma determinista de los documentos; no se inventan valores faltantes. Revisa la procedencia antes de usar los resultados.
      </Notice>
    </div>
  );
}
