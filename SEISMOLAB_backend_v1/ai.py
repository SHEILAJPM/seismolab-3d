"""Recomendaciones de apoyo a la decisión generadas con Claude (Anthropic).

Único módulo del backend que usa un LLM y que envía datos fuera de la máquina: solo se envían
los resultados ya calculados por `calculate()` y el contexto geotécnico de Piura de `data/`.
Nunca se envían los documentos subidos. Se invoca solo cuando el usuario lo pide.

Credenciales: `ant auth login` o la variable ANTHROPIC_API_KEY (nunca en el código).
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Literal

import anthropic
from pydantic import BaseModel, Field, ValidationError

MODEL = 'claude-opus-5-5'
DATA = Path(__file__).resolve().parent / 'data'


class AIServiceError(Exception):
    """Error del servicio de IA con el código HTTP que debe devolver la API."""

    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


# ---------- Contrato de salida (validado antes de devolverlo al frontend) ----------
class TechItem(BaseModel):
    titulo: str
    detalle: str
    prioridad: Literal['alta', 'media', 'baja']
    fundamento: str


class CitizenItem(BaseModel):
    titulo: str
    detalle: str


class Recommendations(BaseModel):
    resumen: str
    tecnico: list[TechItem] = Field(min_length=1)
    ciudadano: list[CitizenItem] = Field(min_length=1)
    datos_faltantes: list[str]
    limitaciones: list[str]


SCHEMA = {
    'type': 'object',
    'additionalProperties': False,
    'required': ['resumen', 'tecnico', 'ciudadano', 'datos_faltantes', 'limitaciones'],
    'properties': {
        'resumen': {'type': 'string'},
        'tecnico': {
            'type': 'array',
            'items': {
                'type': 'object',
                'additionalProperties': False,
                'required': ['titulo', 'detalle', 'prioridad', 'fundamento'],
                'properties': {
                    'titulo': {'type': 'string'},
                    'detalle': {'type': 'string'},
                    'prioridad': {'type': 'string', 'enum': ['alta', 'media', 'baja']},
                    'fundamento': {'type': 'string'},
                },
            },
        },
        'ciudadano': {
            'type': 'array',
            'items': {
                'type': 'object',
                'additionalProperties': False,
                'required': ['titulo', 'detalle'],
                'properties': {'titulo': {'type': 'string'}, 'detalle': {'type': 'string'}},
            },
        },
        'datos_faltantes': {'type': 'array', 'items': {'type': 'string'}},
        'limitaciones': {'type': 'array', 'items': {'type': 'string'}},
    },
}

SYSTEM = """Eres un asistente de apoyo a la decisión en ingeniería sísmica para Piura (Perú), integrado en SEISMOLAB.
Recibes en JSON: (1) el resultado de un cálculo elástico de un grado de libertad (SDOF) hecho por el backend con un registro de aceleración observado del IGP, y (2) el contexto geotécnico de Piura disponible en el backend (mapas 2018 de zonificación sísmica, suelos y capacidad portante), incluido el que corresponde al sitio de la estación cuando existe.

Reglas:
- Usa solo los datos entregados. No inventes magnitudes, profundidades, distancias, tiempos de llegada P/S, umbrales normativos ni valores que no estén en el JSON. Si algo sería útil y no está, inclúyelo en "datos_faltantes".
- El modelo SDOF es elástico y equivalente modal: no estima daño, derivas por piso, capacidad ni colapso. No afirmes que un edificio es seguro o inseguro.
- El contexto geotécnico es de escala urbana y no sustituye un estudio de mecánica de suelos del predio.
- Si el expediente es sintético, dilo.
- "tecnico": de 3 a 6 recomendaciones para ingenieros y la municipalidad de Piura (qué revisar, qué estudios pedir, qué priorizar), cada una con prioridad y con el dato concreto del JSON que la fundamenta.
- "ciudadano": de 3 a 5 recomendaciones en lenguaje muy sencillo para vecinos de Piura (qué significa el resultado y qué pueden hacer: preparación, a quién consultar). Sin tecnicismos ni alarmismo.
- "resumen": 2 o 3 frases sencillas.
- "limitaciones": límites concretos de este análisis.
- Escribe todo en español de Perú. La decisión final es siempre del profesional responsable."""


@lru_cache(maxsize=1)
def geotech_summary() -> dict:
    """Valores descriptivos de las capas geotécnicas de Piura (sin geometrías)."""
    layers = json.loads((DATA / 'geotech.json').read_text(encoding='utf-8'))
    keys = {'zonificacion_sismica_piura': 'zona', 'suelos_piura': 'tipo', 'capacidad_portante_piura': 'tipo'}
    out = {}
    for name, fc in layers.items():
        props = [f['properties'] for f in fc['features']]
        out[name] = sorted({str(p.get(keys.get(name, 'tipo')) or '') + (f" ({p['capac_port']})" if p.get('capac_port') else '') for p in props})
        out[name + '_fuente'] = sorted({f"{p.get('ciudad', '')} {p.get('fecha', '')}".strip() for p in props})
    return out


def _site_context(ctx: dict | None) -> dict:
    if not ctx:
        return {'estado': 'registro sin contexto geotécnico (registro histórico o fuera de cobertura)'}
    clean = {}
    for name, v in ctx.items():
        matches = [{k: val for k, val in m.items() if not k.startswith('st_')} for m in v.get('matches', [])]
        clean[name] = {'estado': v.get('status'), 'coincidencias': matches}
    return clean


def recommend(analysis: dict, site_context: dict | None, extraction_meta: dict | None, consulta: str | None) -> dict:
    payload = {
        'analisis': {k: analysis[k] for k in ['model', 'record', 'ground_motion', 'response', 'limitations', 'spectrum'] if k in analysis},
        'contexto_sitio_estacion': _site_context(site_context),
        'contexto_geotecnico_piura': geotech_summary(),
        'expediente': extraction_meta or {'origen': 'parámetros introducidos por el usuario'},
    }
    user = 'Datos del backend SEISMOLAB:\n' + json.dumps(payload, ensure_ascii=False)
    if consulta:
        user += '\n\nConsulta adicional del usuario (respóndela dentro de las recomendaciones, con las mismas reglas):\n' + consulta

    try:
        client = anthropic.Anthropic()
        response = client.beta.messages.create(
            model=MODEL,
            max_tokens=16000,
            system=SYSTEM,
            messages=[{'role': 'user', 'content': user}],
            output_config={'effort': 'medium', 'format': {'type': 'json_schema', 'schema': SCHEMA}},
            betas=['server-side-fallback-2026-07-01'],
            fallbacks='default',
        )
    except anthropic.AuthenticationError as e:
        raise AIServiceError(503, 'Servicio de IA no configurado: credenciales de Anthropic inválidas o ausentes (ant auth login o ANTHROPIC_API_KEY).') from e
    except anthropic.PermissionDeniedError as e:
        raise AIServiceError(503, 'La credencial de Anthropic no tiene permiso para este modelo.') from e
    except anthropic.RateLimitError as e:
        raise AIServiceError(429, 'Límite de uso del servicio de IA alcanzado. Intenta más tarde.') from e
    except anthropic.APIStatusError as e:
        raise AIServiceError(502, f'El servicio de IA respondió con error ({e.status_code}).') from e
    except anthropic.APIConnectionError as e:
        raise AIServiceError(503, 'No se pudo conectar con el servicio de IA (sin internet o bloqueado).') from e
    except TypeError as e:
        # El SDK lanza TypeError si no encuentra ninguna credencial; cualquier otro TypeError es un fallo real.
        if 'authentication' not in str(e).lower():
            raise
        raise AIServiceError(503, 'Servicio de IA no configurado: ejecuta "ant auth login" o define ANTHROPIC_API_KEY en el entorno del backend.') from e

    if response.stop_reason == 'refusal':
        raise AIServiceError(502, 'El modelo declinó generar recomendaciones para esta solicitud.')
    if response.stop_reason == 'max_tokens':
        raise AIServiceError(502, 'La respuesta de la IA quedó incompleta. Intenta de nuevo.')
    text = next((b.text for b in response.content if b.type == 'text'), None)
    if not text:
        raise AIServiceError(502, 'La IA no devolvió contenido.')
    try:
        rec = Recommendations.model_validate_json(text)
    except ValidationError as e:
        raise AIServiceError(502, 'La respuesta de la IA no cumple el formato esperado.') from e

    return {
        'recomendaciones': rec.model_dump(),
        'origen': {
            'proveedor': 'Anthropic',
            'modelo': response.model,
            'generado_por_ia': True,
            'aviso': 'Apoyo a la decisión; decide el profesional responsable.',
        },
        'datos_enviados': {
            'registro': analysis['record']['id'],
            'canal': analysis['record']['channel'],
            'contexto_sitio': bool(site_context),
            'documentos_enviados': False,
        },
    }
