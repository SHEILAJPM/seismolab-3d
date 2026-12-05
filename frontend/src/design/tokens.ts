/**
 * Tokens de diseño de SEISMOLAB 3D. Siempre modo claro.
 * Los colores semánticos tienen significado fijo y nunca se usan solos:
 * siempre acompañados de ícono y texto.
 */
export const color = {
  bg: '#F3F6F9',
  text: '#0F1C2B',
  textMuted: '#56687A',
  brand: '#0D9488',
  brandSoft: '#CCFBF1',
  ok: '#16A34A',
  caution: '#D97706',
  warning: '#EA580C',
  critical: '#DC2626',
  waveP: '#3B82F6',
  waveS: '#EF4444',
  line: 'rgba(15, 28, 43, 0.08)',
} as const;

export const glass = {
  background: 'rgba(255, 255, 255, 0.78)',
  border: 'rgba(255, 255, 255, 0.9)',
  blur: '18px',
  radius: 20,
  shadow: '0 24px 60px -24px rgba(15, 28, 43, 0.28), 0 2px 8px -2px rgba(15, 28, 43, 0.06)',
} as const;

export const motion = {
  ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
  duration: { fast: 0.3, base: 0.4, slow: 0.5 },
  offset: 16,
  stagger: 0.06,
} as const;

/** Variantes reutilizables para paneles con entrada escalonada. */
export const panelVariants = {
  hidden: { opacity: 0, y: motion.offset },
  show: (i = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: motion.duration.base, ease: motion.ease, delay: i * motion.stagger },
  }),
  exit: { opacity: 0, y: motion.offset / 2, transition: { duration: motion.duration.fast, ease: motion.ease } },
};

/** Vista inicial: todo el Perú, y destino: Piura. */
export const camera = {
  peru: { center: [-75.2, -9.4] as [number, number], zoom: 4.3, pitch: 0, bearing: 0 },
  piura: { center: [-80.6328, -5.1945] as [number, number], zoom: 15.3, pitch: 62, bearing: -24 },
} as const;

/** Rampa de altura de edificios (m) → color, de neutro a teal de marca. */
export const buildingRamp: [number, string][] = [
  [0, '#E4EAF0'],
  [6, '#D3DEE7'],
  [12, '#A7D8D2'],
  [25, '#5EC4B6'],
  [50, '#0D9488'],
];
