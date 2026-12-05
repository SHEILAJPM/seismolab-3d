/**
 * Datos de demostración: respuestas CAPTURADAS del backend SEISMOLAB 1.0 real
 * (GET /health, GET /records, POST /demo {spectrum:true, include_trace:true}).
 * No son datos inventados; se muestran con la etiqueta "DATOS DE DEMOSTRACIÓN".
 * Para regenerarlos con el backend corriendo, ver README.
 */
import { DocumentResultSchema, HealthSchema, RecordListSchema } from '../api/schemas';
import healthJson from './health.json';
import recordsJson from './records.json';
import demoJson from './demo.json';

export const health = HealthSchema.parse(healthJson);
export const records = RecordListSchema.parse(recordsJson);
export const demoResult = DocumentResultSchema.parse(demoJson);
