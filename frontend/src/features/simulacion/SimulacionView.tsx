import { useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, Pause, Play, RotateCcw, TriangleAlert } from 'lucide-react';
import { useActiveAnalysis, useRecords } from '../../api/hooks';
import { useApp, defaultChannel } from '../../store/app';
import { Badge, Button, Glass, Notice, SectionTitle, Skeleton, EmptyState } from '../../components/ui';
import { SidePanel } from '../../components/SidePanel';
import type { Channel } from '../../api/schemas';
import { channelLabel, fmt } from '../../lib/format';
import { onFrame, usePlayback, toG } from './playback';
import { Oscillator } from './Oscillator';
import { MiniTrace } from './MiniTrace';

const SPEEDS = [0.5, 1, 2, 4];

export function SimulacionView() {
  const active = useApp((s) => s.active);
  const setActive = useApp((s) => s.setActive);
  const toast = useApp((s) => s.toast);
  const records = useRecords();
  const q = useActiveAnalysis();

  const [recordId, setRecordId] = useState(active?.record_id ?? '');
  const [channel, setChannel] = useState<Channel>(active?.channel ?? 'E');
  const [T, setT] = useState(active?.model.period_s ?? 0.5);
  const [zeta, setZeta] = useState((active?.model.damping_ratio ?? 0.05) * 100);
  const [mass, setMass] = useState(String(Math.round(active?.model.effective_mass_kg ?? 100000)));

  const rec = records.data?.find((r) => r.id === recordId);
  const massN = Number(mass);
  const issues = useMemo(() => {
    const out: string[] = [];
    if (!(T >= 0.1 && T <= 5)) out.push('El periodo debe estar entre 0.1 y 5 s.');
    if (!(zeta >= 0 && zeta <= 30)) out.push('El amortiguamiento debe estar entre 0 y 30 %.');
    if (!(massN > 0 && massN <= 1e10)) out.push('La masa debe ser mayor que 0 y como máximo 10¹⁰ kg.');
    if (rec && rec.sample_rate_hz * T < 10) out.push(`Con ${rec.sample_rate_hz} Hz el periodo mínimo es ${fmt(10 / rec.sample_rate_hz, 2)} s (10 muestras por periodo).`);
    return out;
  }, [T, zeta, massN, rec]);

  const submit = () => {
    if (!active || issues.length) return;
    const model = { period_s: T, effective_mass_kg: massN, damping_ratio: zeta / 100 };
    const sameModel =
      Math.abs(model.period_s - active.model.period_s) < 1e-9 &&
      Math.abs(model.effective_mass_kg - active.model.effective_mass_kg) < 1e-6 &&
      Math.abs(model.damping_ratio - active.model.damping_ratio) < 1e-9;
    setActive({
      model: sameModel ? active.model : model,
      record_id: recordId,
      channel,
      origin: sameModel ? active.origin : { label: 'Parámetros ajustados en Simulación', synthetic: false, caseId: null },
    });
    toast({ tone: 'info', title: 'Calculando respuesta', body: `POST /analyze · ${rec?.code ?? recordId} · T = ${fmt(T, 2)} s` });
  };

  // Cargar la traza del análisis activo en el reproductor.
  const trace = q.data?.trace;
  const load = usePlayback((s) => s.load);
  useEffect(() => {
    if (trace && q.data && usePlayback.getState().trace?.t !== trace.time_s) load({ t: trace.time_s, a: trace.ground_acceleration_m_s2, u: trace.relative_displacement_cm }, `${q.data.record.station} · ${q.data.record.channel}`);
  }, [trace, q.data, load]);

  return (
    <>
      <SidePanel label="Parámetros de la simulación" width={360}>
        <h1 className="text-xl font-semibold tracking-tight">Simulación</h1>
        <p className="mt-0.5 text-[13px] text-muted">Aplica un registro observado a un modelo elástico de un grado de libertad.</p>
        <Notice tone="caution" className="mt-3" title="No predice sismos">
          Reproduce registros ya ocurridos sobre un modelo simplificado.
        </Notice>

        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div>
            <label htmlFor="sim-record" className="mb-1 block text-[12px] font-semibold uppercase tracking-wider text-muted">
              Registro
            </label>
            {records.isLoading ? (
              <Skeleton className="h-10" />
            ) : (
              <select
                id="sim-record"
                value={recordId}
                onChange={(e) => {
                  setRecordId(e.target.value);
                  const r = records.data?.find((x) => x.id === e.target.value);
                  if (r) setChannel(defaultChannel(r.channels));
                }}
                className="w-full rounded-xl border border-white bg-white/80 px-3 py-2 text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {records.data?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {rec && (
            <fieldset>
              <legend className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-muted">Canal</legend>
              <div className="flex gap-1 rounded-xl bg-[#E9EEF3] p-1">
                {rec.channels.map((c) => (
                  <label key={c} className={`num flex-1 cursor-pointer rounded-lg py-1 text-center text-[12px] font-semibold ${channel === c ? 'bg-white shadow-sm' : 'text-muted'}`} title={channelLabel(c)}>
                    <input type="radio" name="canal" value={c} checked={channel === c} onChange={() => setChannel(c)} className="sr-only" />
                    {c}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <Slider id="sim-T" label="Periodo T" unit="s" min={0.1} max={5} step={0.01} value={T} onChange={setT} digits={2} />
          <Slider id="sim-z" label="Amortiguamiento" unit="%" min={0} max={30} step={0.5} value={zeta} onChange={setZeta} digits={1} />
          <div>
            <label htmlFor="sim-m" className="mb-1 block text-[12px] font-semibold uppercase tracking-wider text-muted">
              Masa modal efectiva (kg)
            </label>
            <input
              id="sim-m"
              inputMode="decimal"
              value={mass}
              onChange={(e) => setMass(e.target.value.replace(',', '.'))}
              className="num w-full rounded-xl border border-white bg-white/80 px-3 py-2 text-[14px] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            />
          </div>
          {issues.length > 0 && (
            <Notice tone="caution" title="Revisa los parámetros">
              <ul className="list-disc pl-4">
                {issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </Notice>
          )}
          <Button type="submit" variant="primary" icon={Calculator} className="w-full" disabled={!!issues.length || q.isFetching}>
            {q.isFetching ? 'Calculando…' : 'Calcular respuesta'}
          </Button>
          {q.error && (
            <Notice tone="critical" title="El backend rechazó la solicitud">
              {(q.error as Error).message}
            </Notice>
          )}
        </form>
      </SidePanel>

      <Player loading={q.isFetching && !q.data} />
    </>
  );
}

function Slider({ id, label, unit, min, max, step, value, onChange, digits }: { id: string; label: string; unit: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; digits: number }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <label htmlFor={id} className="text-[12px] font-semibold uppercase tracking-wider text-muted">
          {label}
        </label>
        <span className="num text-[15px] font-semibold">
          {fmt(value, digits)} <span className="text-xs font-normal text-muted">{unit}</span>
        </span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" aria-valuetext={`${fmt(value, digits)} ${unit}`} />
    </div>
  );
}

function Player({ loading }: { loading: boolean }) {
  const { trace, playing, play, pause, stop, speed, setSpeed, peakA, peakU, duration, label } = usePlayback();
  const tRef = useRef<HTMLSpanElement>(null!);
  const aRef = useRef<HTMLSpanElement>(null!);
  const uRef = useRef<HTMLSpanElement>(null!);

  useEffect(
    () =>
      onFrame((f) => {
        if (tRef.current) tRef.current.textContent = fmt(f.time, 2);
        if (aRef.current) aRef.current.textContent = fmt(toG(f.a), 3);
        if (uRef.current) uRef.current.textContent = fmt(f.u, 3);
      }),
    [],
  );

  return (
    <Glass
      index={2}
      aria-label="Reproductor de la respuesta"
      className="pointer-events-auto fixed bottom-4 right-4 z-10 w-[min(560px,calc(100vw-400px))] p-4 max-md:inset-x-3 max-md:bottom-auto max-md:top-[72px] max-md:max-h-[calc(48vh-84px)] max-md:w-auto max-md:overflow-y-auto max-md:p-3"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <SectionTitle>Reproducción</SectionTitle>
        {label && <Badge tone="info">{label}</Badge>}
      </div>
      {loading ? (
        <Skeleton className="h-64" />
      ) : !trace ? (
        <EmptyState title="Sin traza para reproducir" body="Calcula una respuesta para cargar la serie temporal del backend." />
      ) : (
        <>
          <div className="grid grid-cols-[1fr_1.1fr] gap-3 max-md:grid-cols-1">
            <div className="relative h-52 rounded-2xl bg-linear-to-b from-white/80 to-[#EEF3F7] max-md:hidden">
              <Oscillator />
              <span className="absolute bottom-1.5 left-2 text-[10px] text-muted">Desplazamiento amplificado para visualización</span>
            </div>
            <dl className="grid grid-cols-2 content-start gap-2">
              <Hud label="Tiempo" unit="s" valueRef={tRef} sub={`de ${fmt(duration, 1)} s`} />
              <Hud label="Acel. suelo" unit="g" valueRef={aRef} sub="a(t) medida" />
              <Hud label="Desplaz. relativo" unit="cm" valueRef={uRef} sub="u(t) calculado" />
              <div className="rounded-xl bg-white/70 p-2.5">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">Picos</dt>
                <dd className="num mt-0.5 text-[12px] leading-relaxed">
                  <span className="text-brand">|a|</span> {fmt(Math.abs(peakA?.v ?? NaN), 3)} g @ {fmt(peakA?.t, 1)} s<br />
                  <span className="text-caution">|u|</span> {fmt(Math.abs(peakU?.v ?? NaN), 3)} cm @ {fmt(peakU?.t, 1)} s
                </dd>
              </div>
            </dl>
          </div>
          <div className="mt-3 rounded-xl bg-white/60 px-2 py-1">
            <MiniTrace />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={playing ? Pause : Play} onClick={playing ? pause : play} aria-label={playing ? 'Pausar' : 'Reproducir'}>
              {playing ? 'Pausa' : 'Reproducir'}
            </Button>
            <Button icon={RotateCcw} onClick={stop} aria-label="Reiniciar">
              Reiniciar
            </Button>
            <div role="radiogroup" aria-label="Velocidad" className="ml-auto flex rounded-xl bg-[#E9EEF3] p-1">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  role="radio"
                  aria-checked={speed === s}
                  onClick={() => setSpeed(s)}
                  className={`num rounded-lg px-2.5 py-1 text-[12px] font-semibold active:scale-[0.97] ${speed === s ? 'bg-white shadow-sm' : 'text-muted hover:text-ink'}`}
                >
                  {s}×
                </button>
              ))}
            </div>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted">
            <TriangleAlert size={13} className="text-caution" aria-hidden /> No predice sismos · No reemplaza la evaluación del profesional.
          </p>
        </>
      )}
    </Glass>
  );
}

function Hud({ label, unit, valueRef, sub }: { label: string; unit: string; valueRef: React.RefObject<HTMLSpanElement>; sub: string }) {
  return (
    <div className="rounded-xl bg-white/70 p-2.5">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 flex items-baseline gap-1">
        <span ref={valueRef} className="num text-xl font-semibold">
          0.00
        </span>
        <span className="text-xs text-muted">{unit}</span>
      </dd>
      <p className="text-[10.5px] text-muted">{sub}</p>
    </div>
  );
}
