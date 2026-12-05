import { useEffect, useRef } from 'react';
import { onFrame, usePlayback } from './playback';
import { decimateMinMax } from '../../lib/signal';

/** Acelerograma compacto en canvas con cursor de reproducción; clic/teclado para buscar. */
export function MiniTrace() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const trace = usePlayback((s) => s.trace);
  const duration = usePlayback((s) => s.duration);
  const seek = usePlayback((s) => s.seek);
  const time = usePlayback((s) => s.time);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !trace) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    c.width = w * dpr;
    c.height = h * dpr;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    const pts = decimateMinMax(trace.t, trace.a, Math.max(200, w * 2));
    const max = Math.max(...pts.map((p) => Math.abs(p.v))) || 1;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = (p.t / duration) * w;
      const y = h / 2 - (p.v / max) * (h / 2 - 3);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.strokeStyle = '#0D9488';
    ctx.lineWidth = 1;
    ctx.stroke();
  }, [trace, duration]);

  useEffect(
    () =>
      onFrame((f) => {
        const el = cursor.current;
        if (el && duration) el.style.left = `${(f.time / duration) * 100}%`;
      }),
    [duration],
  );

  return (
    <div className="relative h-14 w-full">
      <canvas ref={canvas} className="h-full w-full" aria-hidden />
      <div ref={cursor} className="pointer-events-none absolute bottom-0 top-0 w-0.5 -translate-x-1/2 rounded bg-ink" aria-hidden />
      <input
        type="range"
        min={0}
        max={duration || 1}
        step={0.01}
        value={time}
        onChange={(e) => seek(Number(e.target.value))}
        aria-label="Posición de la reproducción (segundos)"
        aria-valuetext={`${time.toFixed(1)} segundos`}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
}
