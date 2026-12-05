import { memo, useEffect, useMemo, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Area, AreaChart, CartesianGrid, Legend, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { SpectrumPoint } from '../../api/schemas';
import { decimateMinMax, argAbsMax } from '../../lib/signal';
import { fmt } from '../../lib/format';
import { onFrame, usePlayback } from '../simulacion/playback';

const AXIS = { fontSize: 11, fill: '#56687A', fontFamily: 'JetBrains Mono Variable, monospace' };
const MARGIN = { top: 10, right: 12, bottom: 4, left: 0 };
const YW = 52;

const tooltipStyle = {
  contentStyle: { borderRadius: 12, border: '1px solid #fff', boxShadow: '0 12px 30px -12px rgba(15,28,43,.3)', fontSize: 12 },
  labelStyle: { color: '#56687A' },
};

/** Serie temporal del backend (diezmada mín/máx solo para dibujar) con cursor de reproducción. */
export const SignalChart = memo(function SignalChart({
  t,
  y,
  color,
  unit,
  label,
  scale = 1,
  digits = 3,
  syncPlayback = false,
}: {
  t: number[];
  y: number[];
  color: string;
  unit: string;
  label: string;
  scale?: number;
  digits?: number;
  syncPlayback?: boolean;
}) {
  const reduce = useReducedMotion();
  const data = useMemo(() => decimateMinMax(t, scale === 1 ? y : y.map((v) => v * scale), 1400), [t, y, scale]);
  const peak = useMemo(() => {
    const i = argAbsMax(y);
    return { t: t[i], v: y[i] * scale };
  }, [t, y, scale]);
  const cursor = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const duration = t[t.length - 1] ?? 1;
  const playbackTrace = usePlayback((s) => s.trace);
  const showCursor = syncPlayback && playbackTrace?.t === t;

  useEffect(() => {
    if (!showCursor) return;
    return onFrame((f) => {
      const el = cursor.current;
      const b = box.current;
      if (!el || !b) return;
      const w = b.clientWidth - YW - MARGIN.right - MARGIN.left;
      el.style.transform = `translateX(${YW + MARGIN.left + (f.time / duration) * w}px)`;
    });
  }, [showCursor, duration]);

  return (
    <div ref={box} className="relative h-full w-full" role="img" aria-label={`${label}. Pico ${fmt(peak.v, digits)} ${unit} en t = ${fmt(peak.t, 2)} s`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={MARGIN}>
          <defs>
            <linearGradient id={`g-${label}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity={0.22} />
              <stop offset="1" stopColor={color} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(15,28,43,.06)" vertical={false} />
          <XAxis dataKey="t" type="number" domain={[0, duration]} tick={AXIS} tickFormatter={(v) => `${Math.round(v)} s`} axisLine={false} tickLine={false} />
          <YAxis width={YW} tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => fmt(v, digits > 2 ? 2 : digits)} />
          <Tooltip {...tooltipStyle} formatter={(v) => [`${fmt(Number(v), digits)} ${unit}`, label]} labelFormatter={(v) => `t = ${fmt(Number(v), 2)} s`} />
          <ReferenceLine y={0} stroke="rgba(15,28,43,.2)" />
          <Area type="linear" dataKey="v" stroke={color} strokeWidth={1.2} fill={`url(#g-${label})`} isAnimationActive={!reduce} animationDuration={1400} animationEasing="ease-out" dot={false} />
          <ReferenceDot x={peak.t} y={peak.v} r={4.5} fill={color} stroke="#fff" strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
      {showCursor && <div ref={cursor} className="pointer-events-none absolute bottom-6 left-0 top-2 w-px bg-ink/60" aria-hidden />}
    </div>
  );
});

/** Espectro de respuesta de 24 periodos que entrega el backend. */
export const SpectrumChart = memo(function SpectrumChart({ data, period }: { data: SpectrumPoint[]; period: number }) {
  const reduce = useReducedMotion();
  return (
    <div className="h-full w-full" role="img" aria-label="Espectro de respuesta: pseudoaceleración y aceleración absoluta según el periodo">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ ...MARGIN, top: 22 }}>
          <CartesianGrid stroke="rgba(15,28,43,.06)" />
          <XAxis
            dataKey="period_s"
            type="number"
            scale="log"
            domain={[0.1, 5]}
            ticks={[0.1, 0.2, 0.5, 1, 2, 5]}
            tick={AXIS}
            tickFormatter={(v) => `${v} s`}
            axisLine={false}
            tickLine={false}
            allowDataOverflow
          />
          <YAxis width={YW} tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => fmt(v, 2)} />
          <Tooltip {...tooltipStyle} formatter={(v, n) => [`${fmt(Number(v), 3)} g`, n]} labelFormatter={(v) => `T = ${fmt(Number(v), 3)} s`} />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
          <ReferenceLine x={period} stroke="#0D9488" strokeDasharray="4 4" label={{ value: `T = ${fmt(period, 2)} s`, position: 'top', fill: '#0D9488', fontSize: 11 }} />
          <Line name="PSA" dataKey="psa_g" stroke="#0D9488" strokeWidth={2.2} dot={{ r: 2.5 }} isAnimationActive={!reduce} animationDuration={1400} />
          <Line name="Sa absoluta" dataKey="sa_absolute_g" stroke="#0F1C2B" strokeWidth={1.4} strokeDasharray="5 4" dot={false} isAnimationActive={!reduce} animationDuration={1400} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
});
