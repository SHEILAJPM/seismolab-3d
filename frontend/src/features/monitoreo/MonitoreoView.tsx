import { ArrowRight, Building2, Database, Gauge, MoveHorizontal, ShieldQuestion, Sparkles, Waves } from 'lucide-react';
import { useActiveAnalysis, useHealth, useRecords } from '../../api/hooks';
import { useApp } from '../../store/app';
import { Badge, Button, DataRow, Glass, Kpi, Notice, SectionTitle, Skeleton } from '../../components/ui';
import { SidePanel } from '../../components/SidePanel';
import { RecordList } from './RecordList';
import { ChannelPicker } from '../../components/ChannelPicker';
import { PlainSummary } from '../../components/PlainSummary';
import { channelLabel, fmt, fmtInt, roleLabel } from '../../lib/format';

export function MonitoreoView() {
  const health = useHealth();
  const records = useRecords();
  const analysis = useActiveAnalysis();
  const active = useApp((s) => s.active);
  const setView = useApp((s) => s.setView);
  const a = analysis.data;
  const loadingA = !a && (analysis.isLoading || !active);
  const stale = analysis.isFetching && !!a;
  const current = records.data?.find((r) => r.id === active?.record_id);

  return (
    <>
      <SidePanel label="Registro activo y lista de registros">
        <header className="mb-4">
          <h1 className="text-xl font-semibold tracking-tight">Centro de monitoreo</h1>
          <p className="mt-0.5 text-[13px] text-muted">Registros de aceleración observados (IGP) y respuesta elástica calculada por el backend.</p>
        </header>

        <Glass index={2} className="mb-4 !rounded-2xl !bg-white/70 p-4 !shadow-none">
          <SectionTitle right={stale ? <span className="text-[11px] text-muted">Calculando…</span> : undefined}>Registro activo</SectionTitle>
          {loadingA ? (
            <div className="space-y-2">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-4 w-full" />
            </div>
          ) : a ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="num text-2xl font-semibold leading-none">{a.record.station}</p>
                  <p className="mt-1 truncate text-sm text-ink">{a.record.name}</p>
                </div>
                <Badge tone="info" icon={Database}>
                  {roleLabel(a.record.role)}
                </Badge>
              </div>
              {current && <ChannelPicker channels={current.channels} className="mt-3" />}
              <dl className="mt-2">
                <DataRow label="Canal" value={channelLabel(a.record.channel)} />
                <DataRow label="PGA" value={fmt(a.ground_motion.pga_g, 3)} unit="g" />
                <DataRow label="Duración del registro" value={fmt(a.ground_motion.record_duration_s, 1)} unit="s" />
              </dl>
              <p className="num mt-2 break-all text-[10.5px] leading-snug text-muted" title="Archivo fuente según el backend">
                {a.record.source_file ?? a.record.source}
              </p>
              <Button variant="primary" icon={ArrowRight} className="mt-3 w-full" onClick={() => setView('detalle')}>
                Ver detalle
              </Button>
            </>
          ) : (
            <Notice tone="caution" title="No se pudo calcular">
              {(analysis.error as Error | null)?.message}
            </Notice>
          )}
          {analysis.error && a && (
            <Notice tone="caution" className="mt-3" title="Último cálculo rechazado">
              {(analysis.error as Error).message}
            </Notice>
          )}
        </Glass>

        {a && (
          <div className="mb-4">
            <PlainSummary a={a} compact />
          </div>
        )}

        <button
          onClick={() => setView('ia')}
          className="group mb-4 flex w-full items-center gap-3 rounded-2xl bg-linear-to-r from-[#0D9488] to-[#14B8A6] p-4 text-left text-white shadow-[0_16px_30px_-18px_rgba(13,148,136,.9)] transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20">
            <Sparkles size={20} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold">¿Qué recomienda la IA para Piura?</span>
            <span className="block text-[12px] text-white/85">Recomendaciones para ingenieros, municipio y vecinos</span>
          </span>
          <ArrowRight size={18} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
        </button>

        <div className="mb-4 rounded-2xl bg-white/60 p-4">
          <SectionTitle>Nivel de alerta</SectionTitle>
          <div className="flex items-center gap-3">
            <span className="num text-2xl font-semibold text-muted">—</span>
            <p className="text-[12.5px] leading-snug text-muted">
              <ShieldQuestion size={14} className="mr-1 inline -translate-y-px" aria-hidden />
              Este backend no emite alertas ni eventos en vivo: analiza registros ya observados.
            </p>
          </div>
        </div>

        <SectionTitle>Registros disponibles</SectionTitle>
        <RecordList records={records.data} loading={records.isLoading} error={(records.error as Error | null)?.message} />
      </SidePanel>

      {/* KPIs flotantes a la derecha */}
      <Glass
        index={3}
        aria-label="Indicadores"
        className="pointer-events-auto fixed right-4 top-[84px] z-10 w-[316px] p-4 max-md:left-3 max-md:right-3 max-md:top-[72px] max-md:w-auto max-md:p-2.5"
      >
        <div className="mb-3 flex items-center justify-between max-md:hidden">
          <SectionTitle>Indicadores del cálculo</SectionTitle>
        </div>
        <div className="grid grid-cols-2 gap-2 max-md:flex max-md:overflow-x-auto [&>*]:max-md:min-w-[140px]">
          <Kpi label="Registros" value={health.data?.records} digits={0} icon={Database} loading={health.isLoading} hint="GET /health" />
          <Kpi label="PGA" value={a?.ground_motion.pga_g} unit="g" digits={3} icon={Waves} loading={loadingA} hint="Aceleración máx. del suelo" />
          <Kpi label="Sd máx." value={a?.response.sd_cm} unit="cm" digits={3} icon={MoveHorizontal} loading={loadingA} hint="Desplazamiento espectral" />
          <Kpi label="Cortante eq." value={a?.response.equivalent_base_shear_kN} unit="kN" digits={1} icon={Gauge} loading={loadingA} hint="M₁ × Sa absoluta" />
        </div>
        {active && (
          <div className="mt-3 rounded-2xl bg-white/60 p-3 max-md:hidden">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                <Building2 size={14} aria-hidden /> {active.origin.caseId ?? 'Modelo SDOF'}
              </p>
              {active.origin.synthetic && <Badge tone="caution">Sintético</Badge>}
            </div>
            <dl>
              <DataRow label="Periodo T" value={fmt(active.model.period_s, 3)} unit="s" />
              <DataRow label="Masa modal" value={fmtInt(active.model.effective_mass_kg)} unit="kg" />
              <DataRow label="Amortiguamiento" value={fmt(active.model.damping_ratio * 100, 1)} unit="%" />
            </dl>
            <p className="mt-1.5 text-[11px] text-muted">{active.origin.label}</p>
          </div>
        )}
        <p className="mt-3 text-[11px] leading-snug text-muted max-md:hidden">No reemplaza la evaluación del profesional.</p>
      </Glass>
    </>
  );
}
