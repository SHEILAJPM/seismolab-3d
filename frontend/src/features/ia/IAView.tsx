import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, AnimatePresence } from 'framer-motion';
import { Bot, ClipboardList, HardHat, Home, Info, Send, ShieldAlert, Sparkles, UploadCloud } from 'lucide-react';
import { useAIRecommendations, useRecords } from '../../api/hooks';
import { useApp } from '../../store/app';
import { Badge, Button, EmptyState, Notice, SectionTitle } from '../../components/ui';
import { panelVariants } from '../../design/tokens';
import type { AIResult } from '../../api/schemas';
import { channelLabel, fmt } from '../../lib/format';

/**
 * Recomendaciones con IA para Piura (POST /ai/recomendaciones).
 * El backend recalcula el caso activo y envía a Claude solo esas cifras y el contexto geotécnico de Piura.
 */
export function IAView() {
  const active = useApp((s) => s.active);
  const demoMode = useApp((s) => s.demoMode);
  const records = useRecords();
  const mut = useAIRecommendations();
  const [consulta, setConsulta] = useState('');
  const rec = records.data?.find((r) => r.id === active?.record_id);

  const run = () => {
    if (!active) return;
    mut.mutate({
      model: active.model,
      record_id: active.record_id,
      channel: active.channel,
      expediente: { case_id: active.origin.caseId, synthetic: active.origin.synthetic, origen: active.origin.label },
      consulta: consulta.trim() || undefined,
    });
  };

  return (
    <motion.div
      variants={panelVariants}
      initial="hidden"
      animate="show"
      exit="exit"
      className="glass scroll-thin fixed inset-x-3 bottom-3 top-[72px] z-20 overflow-y-auto p-4 md:inset-x-auto md:left-4 md:top-[84px] md:bottom-4 md:w-[min(1080px,calc(100vw-2rem))] md:p-6"
      aria-label="Recomendaciones con inteligencia artificial"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-linear-to-br from-[#14B8A6] to-[#0D9488] text-white shadow-[0_12px_24px_-12px_rgba(13,148,136,.8)]">
          <Sparkles size={22} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight">Recomendaciones con IA para Piura</h1>
          <p className="mt-0.5 max-w-2xl text-[13px] text-muted">
            La IA lee el resultado calculado por el backend y los mapas de suelos de Piura, y propone qué revisar o hacer. Explica lo mismo de dos formas: para ingenieros y municipio, y para vecinos.
          </p>
        </div>
        <Badge tone="caution" icon={ShieldAlert}>
          Apoyo a la decisión · decide el profesional
        </Badge>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[340px_1fr]">
        <aside className="space-y-3">
          <div className="rounded-2xl bg-white/70 p-4">
            <SectionTitle>Caso que se analizará</SectionTitle>
            {active ? (
              <dl className="space-y-1.5 text-[13px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Registro</dt>
                  <dd className="num text-right font-medium">{rec ? `${rec.code} · ${rec.name}` : active.record_id}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Canal</dt>
                  <dd className="text-right">{channelLabel(active.channel)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Edificio</dt>
                  <dd className="num text-right">
                    T {fmt(active.model.period_s, 2)} s · ζ {fmt(active.model.damping_ratio * 100, 1)} %
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Origen</dt>
                  <dd className="text-right">
                    {active.origin.caseId ?? 'Manual'} {active.origin.synthetic && <Badge tone="caution">Sintético</Badge>}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-[13px] text-muted">Sin caso activo.</p>
            )}
            <p className="mt-2 text-[11.5px] text-muted">Cámbialo en Monitoreo, Simulación o Documentos.</p>
          </div>

          <label className="block">
            <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wider text-muted">Pregunta opcional</span>
            <textarea
              value={consulta}
              onChange={(e) => setConsulta(e.target.value.slice(0, 500))}
              rows={3}
              placeholder="Ej.: ¿Qué debería revisar primero en viviendas de dos pisos sobre arena en Piura?"
              className="w-full resize-none rounded-xl border border-white bg-white/80 px-3 py-2 text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            />
            <span className="num block text-right text-[11px] text-muted">{consulta.length}/500</span>
          </label>

          <Button variant="primary" icon={mut.isPending ? Bot : Send} className="w-full" disabled={!active || mut.isPending || demoMode} onClick={run}>
            {mut.isPending ? 'La IA está analizando…' : mut.data ? 'Generar de nuevo' : 'Generar recomendaciones'}
          </Button>

          <div className="rounded-2xl bg-white/60 p-3 text-[12px] leading-snug text-muted">
            <p className="mb-1 flex items-center gap-1.5 font-semibold text-ink">
              <UploadCloud size={14} aria-hidden /> Qué se envía a la IA
            </p>
            Solo las cifras que calcula el backend y el contexto de suelos de Piura (mapas 2018). Nunca los documentos subidos. Lo procesa Anthropic (Claude).
          </div>
          {demoMode && <Notice tone="caution">En modo demostración no hay IA: conecta el backend con credenciales de Anthropic. No se muestran respuestas simuladas.</Notice>}
        </aside>

        <div className="min-w-0">
          {mut.error && (
            <Notice tone="critical" title="No se pudieron generar las recomendaciones" className="mb-4">
              {(mut.error as Error).message}
            </Notice>
          )}
          {mut.isPending && <Thinking />}
          {!mut.isPending && !mut.data && !mut.error && (
            <EmptyState
              title="Aún no hay recomendaciones"
              body="Pulsa «Generar recomendaciones». La IA explicará el resultado y propondrá acciones para Piura, citando los datos que usa."
            />
          )}
          {!mut.isPending && mut.data && <Result r={mut.data} />}
        </div>
      </div>
    </motion.div>
  );
}

function Thinking() {
  return (
    <div className="space-y-3" aria-busy="true" role="status" aria-label="Generando recomendaciones">
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <motion.span animate={{ rotate: 360 }} transition={{ duration: 2.4, repeat: Infinity, ease: 'linear' }}>
          <Sparkles size={16} className="text-brand" />
        </motion.span>
        Leyendo el cálculo y los mapas de suelos de Piura… puede tardar un minuto.
      </div>
      <div className="skeleton h-20" />
      <div className="skeleton h-28" />
      <div className="skeleton h-28" />
    </div>
  );
}

const PRIORITY = {
  alta: { tone: 'critical' as const, label: 'Prioridad alta' },
  media: { tone: 'caution' as const, label: 'Prioridad media' },
  baja: { tone: 'info' as const, label: 'Prioridad baja' },
};

function Result({ r }: { r: AIResult }) {
  const [tab, setTab] = useState<'tecnico' | 'ciudadano'>('tecnico');
  const R = r.recomendaciones;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
        <Badge tone="info" icon={Bot}>
          Generado por IA · {r.origen.proveedor} {r.origen.modelo}
        </Badge>
        <span>Registro {r.datos_enviados.registro.split(':').pop()} · canal {r.datos_enviados.canal}</span>
        {r.datos_enviados.contexto_sitio ? <span>· con suelo del sitio</span> : <span>· sin suelo del sitio (fuera de cobertura)</span>}
      </div>

      <section className="rounded-2xl bg-linear-to-br from-[#E6F6F4] to-white/80 p-4 ring-1 ring-[#0D9488]/15">
        <SectionTitle>Resumen</SectionTitle>
        <p className="text-[14.5px] leading-relaxed text-ink">
          <Typewriter text={R.resumen} />
        </p>
      </section>

      <div role="tablist" aria-label="Público de las recomendaciones" className="flex w-fit rounded-[14px] bg-[#E9EEF3] p-1">
        {(
          [
            ['tecnico', 'Ingenieros y municipio', HardHat],
            ['ciudadano', 'Vecinos de Piura', Home],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`relative flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[13px] font-medium ${tab === id ? 'text-ink' : 'text-muted hover:text-ink'}`}
          >
            {tab === id && <motion.span layoutId="ia-tab" className="absolute inset-0 rounded-[10px] bg-white shadow-sm" />}
            <Icon size={15} className="relative" aria-hidden />
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.ul key={tab} role="tabpanel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="grid gap-3 md:grid-cols-2">
          {tab === 'tecnico'
            ? R.tecnico.map((t, i) => (
                <Card key={i} i={i} title={t.titulo} badge={<Badge tone={PRIORITY[t.prioridad].tone}>{PRIORITY[t.prioridad].label}</Badge>}>
                  <Typewriter text={t.detalle} delay={i * 0.25} />
                  <p className="mt-2 flex gap-1.5 rounded-lg bg-[#F3F6F9] px-2.5 py-1.5 text-[12px] text-muted">
                    <ClipboardList size={13} className="mt-0.5 shrink-0" aria-hidden /> <span>Dato usado: {t.fundamento}</span>
                  </p>
                </Card>
              ))
            : R.ciudadano.map((c, i) => (
                <Card key={i} i={i} title={c.titulo}>
                  <Typewriter text={c.detalle} delay={i * 0.25} />
                </Card>
              ))}
        </motion.ul>
      </AnimatePresence>

      <div className="grid gap-3 md:grid-cols-2">
        {R.datos_faltantes.length > 0 && (
          <section className="rounded-2xl bg-white/60 p-4">
            <SectionTitle>Datos que faltarían</SectionTitle>
            <ul className="list-disc space-y-1 pl-5 text-[13px]">
              {R.datos_faltantes.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </section>
        )}
        <section className="rounded-2xl bg-white/60 p-4">
          <SectionTitle>Límites de este análisis</SectionTitle>
          <ul className="list-disc space-y-1 pl-5 text-[13px]">
            {R.limitaciones.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </section>
      </div>

      <Notice tone="caution" title={r.origen.aviso}>
        Texto generado por inteligencia artificial a partir de los datos del backend. Puede contener errores. No reemplaza la evaluación del profesional ni un estudio de suelos del predio.
      </Notice>
      <p className="flex items-center gap-1.5 text-[11.5px] text-muted">
        <Info size={13} aria-hidden /> Documentos enviados a la IA: {r.datos_enviados.documentos_enviados ? 'sí' : 'ninguno'}.
      </p>
    </div>
  );
}

function Card({ i, title, badge, children }: { i: number; title: string; badge?: React.ReactNode; children: React.ReactNode }) {
  return (
    <motion.li
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -2 }}
      className="rounded-2xl bg-white/80 p-4 shadow-[0_8px_24px_-16px_rgba(15,28,43,.35)] ring-1 ring-black/[.04]"
    >
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <h4 className="text-[14px] font-semibold leading-snug text-ink">{title}</h4>
        {badge}
      </div>
      <div className="text-[13.5px] leading-relaxed text-[#33475B]">{children}</div>
    </motion.li>
  );
}

/** Efecto de escritura sin re-render por carácter; texto completo disponible para lectores de pantalla. */
function Typewriter({ text, delay = 0 }: { text: string; delay?: number }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = text;
      return;
    }
    el.textContent = '';
    let raf = 0;
    let start = 0;
    const cps = 90; // caracteres por segundo
    const step = (now: number) => {
      if (!start) start = now + delay * 1000;
      const n = Math.max(0, Math.floor(((now - start) / 1000) * cps));
      el.textContent = text.slice(0, n);
      if (n < text.length) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text, delay, reduce]);
  return (
    <>
      <span ref={ref} aria-hidden />
      <span className="sr-only">{text}</span>
    </>
  );
}
