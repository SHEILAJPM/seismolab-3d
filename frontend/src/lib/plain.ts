/**
 * Traducción a lenguaje sencillo de los resultados del backend.
 * Solo conversiones exactas de unidades y comparaciones con los propios datos devueltos
 * (p. ej. el espectro). No usa umbrales de daño ni escalas inventadas.
 */
import type { Analysis } from '../api/schemas';
import { fmt } from './format';

const G = 9.80665;

export interface PlainPoint {
  key: string;
  title: string;
  text: string;
}

export function plainSummary(a: Analysis): PlainPoint[] {
  const gm = a.ground_motion;
  const r = a.response;
  const out: PlainPoint[] = [
    {
      key: 'pga',
      title: '¿Cuánto se sacudió el suelo?',
      text: `En su momento más fuerte, el suelo aceleró hasta el ${fmt(gm.pga_g * 100, 0)} % de la gravedad (${fmt(gm.pga_g, 3)} g), medido por la estación ${a.record.station}.`,
    },
    {
      key: 'dur',
      title: '¿Cuánto duró lo fuerte?',
      text:
        gm.duration_5_95_s != null
          ? `La mayor parte de la energía del movimiento llegó en unos ${fmt(gm.duration_5_95_s, 0)} segundos, dentro de un registro de ${fmt(gm.record_duration_s, 0)} s.`
          : `El registro dura ${fmt(gm.record_duration_s, 0)} s; el backend no pudo calcular la duración significativa.`,
    },
    {
      key: 'T',
      title: '¿Cómo es el edificio analizado?',
      text: `Se representa como un bloque que, al empujarlo, oscila de ida y vuelta una vez cada ${fmt(a.model.period_s, 2)} segundos, con una masa que participa de ${fmt(a.model.effective_mass_kg / 1000, 1)} toneladas.`,
    },
    {
      key: 'sd',
      title: '¿Cuánto se movió el edificio?',
      text: `En el modelo, la parte alta se desplazó como máximo ${fmt(r.sd_cm, 2)} cm respecto a su base (${fmt(r.sd_cm * 10, 1)} mm).`,
    },
    {
      key: 'v',
      title: '¿Qué fuerza recibió la base?',
      text: `La fuerza horizontal equivalente en la base fue de ${fmt(r.equivalent_base_shear_kN, 0)} kN, comparable al peso de ${fmt(r.equivalent_base_shear_kN / G, 1)} toneladas empujando de lado.`,
    },
  ];

  if (a.spectrum?.length) {
    const top = a.spectrum.reduce((m, p) => (p.psa_g > m.psa_g ? p : m));
    const ratio = top.psa_g > 0 ? (r.psa_g / top.psa_g) * 100 : null;
    out.push({
      key: 'spec',
      title: '¿Qué edificios exigió más este sismo?',
      text: `Según el espectro calculado, los edificios que oscilan cerca de ${fmt(top.period_s, 2)} s fueron los más exigidos (${fmt(top.psa_g, 2)} g). El edificio analizado recibió ${ratio != null ? `el ${fmt(ratio, 0)} %` : 'una fracción'} de ese máximo.`,
    });
  }
  return out;
}

/** Glosario breve para los términos técnicos que aparecen en pantalla. */
export const GLOSSARY: Record<string, string> = {
  PGA: 'Aceleración máxima del suelo. 1 g es la aceleración de la gravedad.',
  PGV: 'Velocidad máxima del suelo (provisional: se obtiene integrando la aceleración).',
  Arias: 'Intensidad de Arias: mide la energía total del movimiento del suelo.',
  Sd: 'Desplazamiento máximo del edificio modelado respecto a su base.',
  PSA: 'Pseudoaceleración: forma estándar de expresar la exigencia sobre un edificio.',
  Periodo: 'Tiempo que tarda el edificio en ir y volver una vez cuando oscila.',
  Cortante: 'Fuerza horizontal total que la sacudida produce en la base del edificio.',
};
