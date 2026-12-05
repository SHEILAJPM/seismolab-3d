import { motion } from 'framer-motion';
import { ArrowLeft, Building2, Info, Play, Radio, Waves } from 'lucide-react';
import { useActiveAnalysis, useRecords } from '../../api/hooks';
import { useApp } from '../../store/app';
import { Badge, Button, DataRow, EmptyState, Kpi, Notice, SectionTitle, Skeleton } from '../../components/ui';
import { ChannelPicker } from '../../components/ChannelPicker';
import { SignalChart, SpectrumChart } from './charts';
import { Timeline, TL_ICONS } from './Timeline';
import { DASH, channelLabel, fmt, fmtInt, fmtSI, roleLabel } from '../../lib/format';
import { argAbsMax } from '../../lib/signal';
import { usePlayback } from '../simulacion/playback';
import { panelVariants } from '../../design/tokens';
import { PlainSummary } from '../../components/PlainSummary';
import type { Analysis } from '../../api/schemas';

const G = 9.80665;

export function DetalleView() {
  const q = useActiveAnalysis();
  const a = q.data;
  const setView = useApp((s) => s.setView);
  const active = useApp((s) => s.active);
  const records = useRecords();
  const current = records.data?.find((r) => r.id === active?.record_id);

  return (
    <motion.div
      variants={panelVariants}
      initial="hidden"
      animate="show"
      exit="exit"
      className="glass scroll-thin fixed inset-x-3 bottom-3 top-[72px] z-20 overflow-y-auto p-4 md:inset-x-auto md:left-4 md:top-[84px] md:bottom-4 md:w-[min(1080px,calc(100vw-2rem))] md:p-6"
      aria-label="Detalle del registro"
    >
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <Button variant="ghost" icon={ArrowLeft} onClick={() => setView('monitoreo')} aria-label="Volver a monitoreo">
          Volver
        </Button>
        <div className="min-w-0 flex-1">
          {a ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="num text-3xl font-semibold tracking-tight">{a.record.station}</h1>
                <Badge tone="info" icon={Radio}>
                  {channelLabel(a.record.channel)}
                </Badge>
                <Badge tone="info">{roleLabel(a.record.role)}</Badge>
                {active?.origin.synthetic && (
                  <Badge tone="caution" icon={Building2}>
                    Caso {active.origin.caseId ?? ''} sintético
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-sm text-muted">
                {a.record.name} · {a.record.source}
              </p>
            </>
          ) : (
            <Skeleton className="h-9 w-64" />
          )}
        </div>
        <div className="flex items-center gap-2">
          {current && <ChannelPicker channels={current.channels} className="w-40" />}
          {a?.trace && (
            <Button
              variant="primary"
              icon={Play}
              onClick={() => {
                const p = usePlayback.getState();
                p.load({ t: a.trace!.time_s, a: a.trace!.ground_acceleration_m_s2, u: a.trace!.relative_displacement_cm }, `${a.record.station} · ${a.record.channel}`);
                p.play();
              }}
            >
              Reproducir registro
            </Button>
          )}
        </div>
      </div>

      {q.error && (
        <Notice tone="caution" className="mb-4" title="El backend rechazó el cálculo">
          {(q.error as Error).message}
        </Notice>
      )}
      {!a && q.isLoading && <DetailSkeleton />}
      {!a && !q.isLoading && !q.error && <EmptyState title="Sin cálculo activo" body="Elige un registro en Monitoreo." />}
      {a && <DetailBody a={a} />}
    </motion.div>
  );
}

function DetailSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-4" aria-busy="true">
      {Array.from({ length: 8 }).map((_, i) => (
        <Skeleton key={i} className="h-20" />
      ))}
      <Skeleton className="h-56 md:col-span-4" />
    </div>
  );
}

function DetailBody({ a }: { a: Analysis }) {
  const gm = a.ground_motion;
  const r = a.response;
  const tr = a.trace;
  const iA = tr ? argAbsMax(tr.ground_acceleration_m_s2) : -1;
  const iU = tr ? argAbsMax(tr.relative_displacement_cm) : -1;

  return (
    <div className="space-y-6">
      <PlainSummary a={a} />

      <section aria-label="Movimiento del suelo">
        <SectionTitle>Movimiento del suelo (registro observado)</SectionTitle>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <Kpi label="PGA" value={gm.pga_g} unit="g" digits={3} hint={`${fmt(gm.pga_cm_s2, 1)} cm/s²`} />
          <Kpi label="PGV (provisional)" value={gm.pgv_integrated_cm_s_provisional} unit="cm/s" digits={2} hint="Integración directa" />
          <Kpi label="Intensidad de Arias" value={gm.arias_intensity_m_s} unit="m/s" digits={3} />
          <Kpi label="Duración 5–95 %" value={gm.duration_5_95_s} unit="s" digits={1} />
          <Kpi label="Duración total" value={gm.record_duration_s} unit="s" digits={1} hint={`${fmtInt(a.record.samples)} muestras · ${fmtInt(a.record.sample_rate_hz)} Hz`} />
        </div>
      </section>

      <section aria-label="Respuesta calculada">
        <SectionTitle>Respuesta elástica calculada (SDOF)</SectionTitle>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Kpi label="Sd máx." value={r.sd_cm} unit="cm" digits={3} hint="Desplazamiento relativo" />
          <Kpi label="PSA" value={r.psa_g} unit="g" digits={3} hint="Pseudoaceleración" />
          <Kpi label="Sa absoluta" value={r.sa_absolute_g} unit="g" digits={3} />
          <Kpi label="Cortante equivalente" value={r.equivalent_base_shear_kN} unit="kN" digits={1} hint="M₁ × Sa absoluta" />
        </div>
      </section>

      <section aria-label="Datos sismológicos" className="rounded-2xl bg-white/60 p-4">
        <SectionTitle>Datos del sismo</SectionTitle>
        <div className="grid grid-cols-2 gap-x-6 md:grid-cols-5">
          <dl>
            <DataRow label="Magnitud" value={DASH} />
          </dl>
          <dl>
            <DataRow label="Profundidad" value={DASH} />
          </dl>
          <dl>
            <DataRow label="Distancia epicentral" value={DASH} />
          </dl>
          <dl className="flex items-baseline justify-between border-b border-black/[.05] py-2">
            <dt className="flex items-center gap-1.5 text-[13px] text-muted">
              <Waves size={13} className="text-wave-p" aria-hidden /> Llegada onda P
            </dt>
            <dd className="num">{DASH}</dd>
          </dl>
          <dl className="flex items-baseline justify-between border-b border-black/[.05] py-2">
            <dt className="flex items-center gap-1.5 text-[13px] text-muted">
              <Waves size={13} className="text-wave-s" aria-hidden /> Llegada onda S
            </dt>
            <dd className="num">{DASH}</dd>
          </dl>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[12px] text-muted">
          <Info size={13} aria-hidden /> El backend no entrega magnitud, hipocentro ni picados P/S: se muestran como «—».
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <section className="rounded-2xl bg-white/60 p-4" aria-label="Acelerograma">
            <SectionTitle right={<span className="num text-[11px] text-muted">g · canal {a.record.channel}</span>}>Aceleración del suelo</SectionTitle>
            <div className="h-48">
              {tr ? (
                <SignalChart t={tr.time_s} y={tr.ground_acceleration_m_s2} scale={1 / G} color="#0D9488" unit="g" label="Aceleración del suelo" syncPlayback />
              ) : (
                <EmptyState title="Traza no incluida" />
              )}
            </div>
          </section>
          <section className="rounded-2xl bg-white/60 p-4" aria-label="Desplazamiento relativo">
            <SectionTitle right={<span className="num text-[11px] text-muted">cm</span>}>Desplazamiento relativo del modelo</SectionTitle>
            <div className="h-40">
              {tr ? (
                <SignalChart t={tr.time_s} y={tr.relative_displacement_cm} color="#3B4F63" unit="cm" label="Desplazamiento relativo" syncPlayback />
              ) : (
                <EmptyState title="Traza no incluida" />
              )}
            </div>
          </section>
        </div>
        <div className="space-y-4">
          <section className="rounded-2xl bg-white/60 p-4" aria-label="Espectro de respuesta">
            <SectionTitle right={<span className="num text-[11px] text-muted">ζ = {fmt(r.damping_ratio * 100, 1)} %</span>}>Espectro de respuesta</SectionTitle>
            <div className="h-56">{a.spectrum?.length ? <SpectrumChart data={a.spectrum} period={a.model.period_s} /> : <EmptyState title="Espectro no solicitado" />}</div>
          </section>
          <section className="rounded-2xl bg-white/60 p-4" aria-label="Línea de tiempo">
            <SectionTitle>Línea de tiempo</SectionTitle>
            {tr ? (
              <Timeline
                items={[
                  { t: 0, title: 'Inicio del registro', detail: `${fmtInt(a.record.samples)} muestras a ${fmtInt(a.record.sample_rate_hz)} Hz`, icon: TL_ICONS.start, color: '#56687A' },
                  { t: tr.time_s[iA], title: 'Pico de aceleración del suelo', detail: `${fmt(Math.abs(tr.ground_acceleration_m_s2[iA]) / G, 3)} g`, icon: TL_ICONS.peakA, color: '#0D9488' },
                  { t: tr.time_s[iU], title: 'Desplazamiento relativo máximo', detail: `${fmt(Math.abs(tr.relative_displacement_cm[iU]), 3)} cm`, icon: TL_ICONS.peakU, color: '#D97706' },
                  { t: gm.record_duration_s, title: 'Fin del registro', detail: 'Calculado a partir de la traza del backend', icon: TL_ICONS.end, color: '#56687A' },
                ].sort((x, y) => x.t - y.t)}
              />
            ) : (
              <EmptyState title="Sin traza" />
            )}
          </section>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl bg-white/60 p-4" aria-label="Modelo">
          <SectionTitle>Modelo estructural usado</SectionTitle>
          <dl>
            <DataRow label="Periodo T" value={fmt(a.model.period_s, 4)} unit="s" />
            <DataRow label="Masa modal efectiva" value={fmtInt(a.model.effective_mass_kg)} unit="kg" />
            <DataRow label="Amortiguamiento ζ" value={fmt(a.model.damping_ratio * 100, 2)} unit="%" />
            <DataRow label="Rigidez k" value={fmtSI(a.model.stiffness_N_m, 'N/m')} />
            <DataRow label="Amortiguamiento c" value={fmtSI(a.model.damping_N_s_m, 'N·s/m')} />
          </dl>
        </section>
        <section className="space-y-2" aria-label="Limitaciones">
          <SectionTitle>Limitaciones declaradas por el backend</SectionTitle>
          <ul className="space-y-1.5">
            {a.limitations.map((l) => (
              <li key={l} className="rounded-xl bg-white/60 px-3 py-2 text-[12.5px] leading-snug text-ink">
                {l}
              </li>
            ))}
          </ul>
          <Notice tone="caution" title="No reemplaza la evaluación del profesional">
            Resultados de un modelo elástico de un grado de libertad: no son daño, derivas por piso ni verificación normativa.
          </Notice>
        </section>
      </div>
    </div>
  );
}
