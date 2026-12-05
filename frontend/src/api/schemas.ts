/**
 * Esquemas zod que reflejan EXACTAMENTE los contratos de SEISMOLAB Backend 1.0 (main.py).
 * Si el backend cambia, la validación falla y la interfaz lo muestra en vez de inventar datos.
 */
import { z } from 'zod';

export const ChannelSchema = z.enum(['Z', 'N', 'E', 'recorded']);
export type Channel = z.infer<typeof ChannelSchema>;

export const HealthSchema = z.object({
  status: z.string(),
  version: z.string(),
  records: z.number(),
  default_record_id: z.string(),
  local_only: z.boolean(),
});
export type Health = z.infer<typeof HealthSchema>;

export const RecordItemSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  sample_rate_hz: z.number(),
  samples: z.number(),
  channels: z.array(ChannelSchema),
  role: z.string(),
  // El backend actual NO entrega coordenadas en /records. Se aceptan si una versión futura las añade.
  lat: z.number().optional(),
  lon: z.number().optional(),
});
export const RecordListSchema = z.array(RecordItemSchema);
export type RecordItem = z.infer<typeof RecordItemSchema>;

export const ModelInputSchema = z.object({
  period_s: z.number(),
  effective_mass_kg: z.number(),
  damping_ratio: z.number(),
});
export type ModelInput = z.infer<typeof ModelInputSchema>;

const ModelOutSchema = ModelInputSchema.extend({
  stiffness_N_m: z.number(),
  damping_N_s_m: z.number(),
});

export const SpectrumPointSchema = z.object({
  period_s: z.number(),
  sd_cm: z.number(),
  psa_g: z.number(),
  sa_absolute_g: z.number(),
});
export type SpectrumPoint = z.infer<typeof SpectrumPointSchema>;

export const AnalysisSchema = z.object({
  model: ModelOutSchema,
  record: z.object({
    id: z.string(),
    station: z.string(),
    name: z.string(),
    channel: ChannelSchema,
    samples: z.number(),
    sample_rate_hz: z.number(),
    role: z.string(),
    source_file: z.string().nullable().optional(),
    source: z.string(),
  }),
  ground_motion: z.object({
    pga_cm_s2: z.number(),
    pga_g: z.number(),
    pgv_integrated_cm_s_provisional: z.number(),
    terminal_velocity_cm_s: z.number(),
    arias_intensity_m_s: z.number(),
    duration_5_95_s: z.number().nullable(),
    record_duration_s: z.number(),
  }),
  response: z.object({
    period_s: z.number(),
    damping_ratio: z.number(),
    sd_cm: z.number(),
    psa_g: z.number(),
    sa_absolute_g: z.number(),
    equivalent_base_shear_kN: z.number(),
  }),
  limitations: z.array(z.string()),
  spectrum: z.array(SpectrumPointSchema).optional(),
  trace: z
    .object({
      time_s: z.array(z.number()),
      ground_acceleration_m_s2: z.array(z.number()),
      relative_displacement_cm: z.array(z.number()),
    })
    .optional(),
});
export type Analysis = z.infer<typeof AnalysisSchema>;

const EvidenceSchema = z.object({
  file: z.string(),
  location: z.string(),
  raw: z.string(),
  value_si: z.number(),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export const ExtractionSchema = z.object({
  case_id: z.string().nullable(),
  synthetic: z.boolean(),
  model: ModelOutSchema,
  extracted: z.record(z.string(), z.number()),
  evidence: z.record(z.string(), z.array(EvidenceSchema)),
  modal_check: z
    .object({
      period_s: z.number(),
      effective_mass_kg: z.number(),
      stiffness_N_m: z.number(),
      mode_mass_fraction: z.number(),
      mode_shape_roof_normalized: z.array(z.number()),
    })
    .nullable(),
  notes: z.array(z.string()),
  requires_review: z.boolean(),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

export const DocumentResultSchema = z.object({
  extraction: ExtractionSchema,
  analysis: AnalysisSchema,
});
export type DocumentResult = z.infer<typeof DocumentResultSchema>;

export interface AnalyzeRequest {
  model: ModelInput;
  record_id: string;
  channel: Channel;
  include_trace: boolean;
  spectrum: boolean;
}

/* ---------- POST /ai/recomendaciones (módulo ai.py del backend) ---------- */
export const AIResultSchema = z.object({
  recomendaciones: z.object({
    resumen: z.string(),
    tecnico: z.array(z.object({ titulo: z.string(), detalle: z.string(), prioridad: z.enum(['alta', 'media', 'baja']), fundamento: z.string() })),
    ciudadano: z.array(z.object({ titulo: z.string(), detalle: z.string() })),
    datos_faltantes: z.array(z.string()),
    limitaciones: z.array(z.string()),
  }),
  origen: z.object({ proveedor: z.string(), modelo: z.string(), generado_por_ia: z.boolean(), aviso: z.string() }),
  datos_enviados: z.object({ registro: z.string(), canal: z.string(), contexto_sitio: z.boolean(), documentos_enviados: z.boolean() }),
});
export type AIResult = z.infer<typeof AIResultSchema>;

/* ---------- POST /review y POST /review/demo (review.py): flujo principal en 5 pasos ---------- */
const Priority = z.enum(['alta', 'media', 'baja']);
export type Priority = z.infer<typeof Priority>;
const IAStepSchema = z.object({ usada: z.boolean(), estado: z.string(), mensaje: z.string(), modelo: z.string().nullable() });

export const ReviewValueSchema = z.object({
  id: z.string(),
  variable: z.string(),
  descripcion: z.string(),
  categoria: z.string(),
  valor: z.number(),
  unidad: z.string(),
  valor_si: z.number().nullable(),
  unidad_si: z.string(),
  archivo: z.string(),
  ubicacion: z.string(),
  texto: z.string(),
  fuente: z.enum(['lector', 'ia']),
  verificado: z.boolean(),
});
export type ReviewValue = z.infer<typeof ReviewValueSchema>;

export const ReviewEvalSchema = z.object({
  id: z.string(),
  titulo: z.string(),
  formula: z.string(),
  entradas: z.array(z.string()),
  calculado: z.number().nullable(),
  declarado: z.number().nullable(),
  unidad: z.string(),
  diferencia_pct: z.number().nullable(),
  estado: z.string(),
  ubicacion: z.string(),
  nota: z.string(),
});
export type ReviewEval = z.infer<typeof ReviewEvalSchema>;

export const ReviewSchema = z.object({
  documentos: z.array(z.object({ archivo: z.string(), tipo: z.string(), paginas: z.number().nullable(), paginas_con_texto: z.number().nullable() })),
  sintetico: z.boolean(),
  extraccion: z.object({
    valores: z.array(ReviewValueSchema),
    limites: z.array(
      z.object({
        variable: z.string(),
        tipo: z.string(),
        valor: z.number(),
        unidad: z.string(),
        archivo: z.string(),
        pagina: z.number(),
        texto_literal: z.string(),
        verificado: z.boolean(),
        valor_si: z.number().nullable(),
      }),
    ),
    sistema_estructural: z.string(),
  }),
  evaluacion: z.array(ReviewEvalSchema),
  hallazgos: z.array(
    z.object({ id: z.string(), prioridad: Priority, titulo: z.string(), detalle: z.string(), ubicacion: z.string(), evaluacion_id: z.string().nullable() }),
  ),
  informe: z.object({
    resumen: z.string(),
    items: z.array(
      z.object({ hallazgo_id: z.string(), que_revisar: z.string(), por_que: z.string(), pagina: z.string(), accion: z.string(), prioridad: Priority }),
    ),
    generado_por: z.enum(['ia', 'reglas']),
  }),
  respuesta_sismica: z
    .object({
      error: z.string().optional(),
      record: AnalysisSchema.shape.record.optional(),
      ground_motion: AnalysisSchema.shape.ground_motion.optional(),
      response: AnalysisSchema.shape.response.optional(),
      limitations: z.array(z.string()).optional(),
    })
    .nullable(),
  ia: z.object({ extraccion: IAStepSchema, informe: IAStepSchema }),
  avisos: z.array(z.string()),
  aviso_profesional: z.string(),
});
export type Review = z.infer<typeof ReviewSchema>;
