import { useEffect, useRef } from 'react';
import { onFrame, usePlayback } from './playback';

/**
 * Oscilador de un grado de libertad (lo que calcula el backend): masa sobre columnas.
 * El desplazamiento relativo u(t) de la traza se amplifica solo para que sea visible.
 */
export function Oscillator() {
  const mass = useRef<SVGGElement>(null);
  const left = useRef<SVGPathElement>(null);
  const right = useRef<SVGPathElement>(null);
  const ground = useRef<SVGGElement>(null);
  const maxU = usePlayback((s) => s.maxU);
  const maxA = usePlayback((s) => s.maxA);
  const px = maxU > 0 ? 56 / maxU : 0;

  useEffect(
    () =>
      onFrame((f) => {
        const d = f.u * px;
        mass.current?.setAttribute('transform', `translate(${d.toFixed(2)} 0)`);
        // Columnas en doble curvatura: base fija, extremo superior desplazado.
        left.current?.setAttribute('d', `M70 190 C70 140, ${70 + d} 120, ${70 + d} 70`);
        right.current?.setAttribute('d', `M170 190 C170 140, ${170 + d} 120, ${170 + d} 70`);
        const g = maxA > 0 ? (f.a / maxA) * 3 : 0;
        ground.current?.setAttribute('transform', `translate(${g.toFixed(2)} 0)`);
      }),
    [px, maxA],
  );

  return (
    <svg viewBox="0 0 240 220" className="h-full w-full" role="img" aria-label="Oscilador de un grado de libertad que se desplaza según la respuesta calculada">
      <defs>
        <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="8" stroke="#C9D3DC" strokeWidth="2" />
        </pattern>
      </defs>
      <g ref={ground}>
        <rect x="20" y="190" width="200" height="14" fill="url(#hatch)" />
        <line x1="20" y1="190" x2="220" y2="190" stroke="#56687A" strokeWidth="2" />
      </g>
      <path ref={left} d="M70 190 C70 140, 70 120, 70 70" fill="none" stroke="#0F1C2B" strokeWidth="5" strokeLinecap="round" />
      <path ref={right} d="M170 190 C170 140, 170 120, 170 70" fill="none" stroke="#0F1C2B" strokeWidth="5" strokeLinecap="round" />
      <g ref={mass}>
        <rect x="52" y="40" width="136" height="34" rx="8" fill="#0D9488" />
        <text x="120" y="62" textAnchor="middle" fontSize="12" fill="#fff" fontFamily="Inter Variable, sans-serif" fontWeight="600">
          M₁
        </text>
      </g>
    </svg>
  );
}
