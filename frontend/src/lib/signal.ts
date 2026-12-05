/**
 * Utilidades de visualización sobre series que entrega el backend.
 * No crean datos: solo reducen puntos para dibujar (conservando mínimos y máximos)
 * o localizan instantes ya presentes en la traza.
 */

/** Diezmado mín/máx por bloques: conserva los picos de la señal original. */
export function decimateMinMax(t: number[], y: number[], maxPoints = 1200): { t: number; v: number }[] {
  const n = Math.min(t.length, y.length);
  if (n <= maxPoints) return Array.from({ length: n }, (_, i) => ({ t: t[i], v: y[i] }));
  const bucket = Math.ceil(n / (maxPoints / 2));
  const out: { t: number; v: number }[] = [];
  for (let s = 0; s < n; s += bucket) {
    const e = Math.min(n, s + bucket);
    let iMin = s;
    let iMax = s;
    for (let i = s; i < e; i++) {
      if (y[i] < y[iMin]) iMin = i;
      if (y[i] > y[iMax]) iMax = i;
    }
    const [a, b] = iMin < iMax ? [iMin, iMax] : [iMax, iMin];
    out.push({ t: t[a], v: y[a] });
    if (b !== a) out.push({ t: t[b], v: y[b] });
  }
  return out;
}

/** Índice del máximo valor absoluto. */
export function argAbsMax(y: number[]): number {
  let k = 0;
  for (let i = 1; i < y.length; i++) if (Math.abs(y[i]) > Math.abs(y[k])) k = i;
  return k;
}

export function absMax(y: number[]): number {
  let m = 0;
  for (const v of y) if (Math.abs(v) > m) m = Math.abs(v);
  return m;
}
