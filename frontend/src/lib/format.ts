export const DASH = '—';

export function fmt(v: number | null | undefined, digits = 2): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  return v.toLocaleString('es-PE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtInt(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  return Math.round(v).toLocaleString('es-PE');
}

/** Valores grandes en notación compacta legible (p. ej. 14,47 MN/m). */
export function fmtSI(v: number | null | undefined, unit: string, digits = 2): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  const abs = Math.abs(v);
  const [div, prefix] = abs >= 1e9 ? [1e9, 'G'] : abs >= 1e6 ? [1e6, 'M'] : abs >= 1e3 ? [1e3, 'k'] : [1, ''];
  return `${fmt(v / div, digits)} ${prefix}${unit}`;
}

const ROLE: Record<string, string> = {
  holdout_candidate_observations_only: 'Observación reservada',
  development_only: 'Solo desarrollo',
};
export const roleLabel = (r: string) => ROLE[r] ?? r;

const CHANNEL: Record<string, string> = { Z: 'Vertical (Z)', N: 'Norte-Sur (N)', E: 'Este-Oeste (E)', recorded: 'Canal registrado' };
export const channelLabel = (c: string) => CHANNEL[c] ?? c;

/** Nombres legibles de las variables que reconoce reader.py. */
export const VARIABLE_LABEL: Record<string, [string, string]> = {
  period_s: ['Periodo fundamental T₁', 's'],
  effective_mass_kg: ['Masa modal efectiva M₁', 'kg'],
  stiffness_N_m: ['Rigidez equivalente K₁', 'N/m'],
  damping_ratio: ['Amortiguamiento modal ζ', 'fracción'],
  damping_N_s_m: ['Amortiguamiento equivalente C₁', 'N·s/m'],
  story_mass_1: ['Masa nivel 1', 'kg'],
  story_mass_2: ['Masa nivel 2', 'kg'],
  story_k_1: ['Rigidez base–nivel 1', 'N/m'],
  story_k_2: ['Rigidez nivel 1–2', 'N/m'],
  soil_vs30_m_s: ['Vs30 supuesto', 'm/s'],
  concrete_fc_MPa: ["f'c del concreto", 'MPa'],
  steel_fy_MPa: ['fy del acero', 'MPa'],
  concrete_E_MPa: ['Ec del concreto', 'MPa'],
  steel_E_MPa: ['Es del acero', 'MPa'],
  plan_width_m: ['Ancho en planta', 'm'],
  plan_length_m: ['Largo en planta', 'm'],
  floor_area_m2: ['Área por piso', 'm²'],
  number_of_stories: ['Número de pisos', '—'],
  story_height_m: ['Altura de entrepiso', 'm'],
};
