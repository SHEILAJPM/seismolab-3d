"""Revisión de expedientes estructurales en 5 pasos (flujo principal de SEISMOLAB).

1. Carga: PDF con texto y/o CSV compatibles.
2. Extracción: lector determinista (`reader.py`) + IA (Claude lee el PDF). Cada valor de la IA trae
   página y texto literal, y aquí se COMPRUEBA que ese texto exista en esa página (pypdf).
3. Evaluación matemática: siempre en Python, nunca por la IA (recálculos, discrepancias, límites).
4. Priorización: reglas fijas y explicables.
5. Informe: redactado por la IA a partir de los hallazgos; si la IA no está disponible, por reglas.

La IA nunca decide si algo cumple: solo extrae (con verificación) y redacta. Decide el profesional.
"""
from __future__ import annotations

import base64
import csv
import io
import json
import math
import os
import re
import unicodedata
from typing import Callable

import anthropic
import numpy as np
from pypdf import PdfReader
from scipy.linalg import eigh

from reader import CSV_FIELDS, FIELDS, NUM, number

MODEL = 'claude-opus-5-5'
MAX_PDF_PAGES_AS_DOCUMENT = 100  # hasta aquí la IA ve el PDF (texto + tablas); por encima, solo el texto
MAX_REVIEW_PAGES = int(os.environ.get('SEISMOLAB_MAX_PAGES', '1000'))  # protege memoria y CPU del servidor
MAX_TEXT_CHARS_FOR_AI = 600_000  # ~150k tokens; si se supera se avisa explícitamente (no se trunca en silencio)

# Límites de deriva de referencia, Norma E.030 (2018) Tabla N.º 11. Se usan SOLO si el documento no declara su límite.
E030_DRIFT = {
    'concreto armado': 0.007,
    'acero': 0.010,
    'albañilería': 0.005,
    'albanileria': 0.005,
    'madera': 0.010,
    'ductilidad limitada': 0.005,
}

CANONICAL = {
    'period_s': ('Periodo fundamental T1', 's'),
    'period_2_s': ('Periodo segundo modo T2', 's'),
    'effective_mass_kg': ('Masa modal efectiva M1', 'kg'),
    'stiffness_N_m': ('Rigidez equivalente K1', 'N/m'),
    'damping_ratio': ('Amortiguamiento modal', 'fracción'),
    'damping_N_s_m': ('Amortiguamiento equivalente C1', 'N·s/m'),
    'mass_ratio_1': ('Participación de masa modo 1', 'fracción'),
    'Z': ('Factor de zona Z', '-'),
    'U': ('Factor de uso U', '-'),
    'C': ('Factor de amplificación sísmica C', '-'),
    'S': ('Factor de suelo S', '-'),
    'R': ('Coeficiente de reducción R', '-'),
    'Tp': ('Periodo Tp', 's'),
    'Tl': ('Periodo Tl', 's'),
    'peso_sismico_kN': ('Peso sísmico P', 'kN'),
    'cortante_basal_kN': ('Cortante basal V', 'kN'),
    'deriva': ('Deriva de entrepiso', 'fracción'),
    'desplazamiento_cm': ('Desplazamiento', 'cm'),
    'concrete_fc_MPa': ("f'c del concreto", 'MPa'),
    'steel_fy_MPa': ('fy del acero', 'MPa'),
    'concrete_E_MPa': ('Ec del concreto', 'MPa'),
    'steel_E_MPa': ('Es del acero', 'MPa'),
    'soil_vs30_m_s': ('Vs30', 'm/s'),
    'number_of_stories': ('Número de pisos', '-'),
}
for i in range(1, 41):
    CANONICAL[f'story_mass_{i}'] = (f'Masa nivel {i}', 'kg')
    CANONICAL[f'story_k_{i}'] = (f'Rigidez entrepiso {i}', 'N/m')

# Conversión determinista a la unidad canónica: (unidad canónica, unidad del documento) -> factor
G = 9.80665
UNIT = {
    ('s', 's'): 1, ('s', 'seg'): 1, ('s', 'ms'): 1e-3,
    ('kg', 'kg'): 1, ('kg', 't'): 1e3, ('kg', 'ton'): 1e3, ('kg', 'tn'): 1e3,
    ('N/m', 'n/m'): 1, ('N/m', 'kn/m'): 1e3, ('N/m', 'tonf/m'): G * 1e3, ('N/m', 't/m'): G * 1e3, ('N/m', 'kgf/cm'): G * 100,
    ('N·s/m', 'n·s/m'): 1, ('N·s/m', 'n*s/m'): 1, ('N·s/m', 'ns/m'): 1, ('N·s/m', 'kn·s/m'): 1e3,
    ('fracción', '%'): 0.01, ('fracción', ''): 1, ('fracción', '-'): 1, ('fracción', 'ratio'): 1, ('fracción', '‰'): 1e-3,
    ('kN', 'kn'): 1, ('kN', 'n'): 1e-3, ('kN', 'tonf'): G, ('kN', 'tnf'): G, ('kN', 't'): G, ('kN', 'ton'): G, ('kN', 'mn'): 1e3,
    ('cm', 'cm'): 1, ('cm', 'mm'): 0.1, ('cm', 'm'): 100,
    ('MPa', 'mpa'): 1, ('MPa', 'kg/cm2'): 0.0980665, ('MPa', 'kg/cm²'): 0.0980665, ('MPa', 'kgf/cm2'): 0.0980665, ('MPa', 'gpa'): 1e3,
    ('m/s', 'm/s'): 1,
    ('-', '-'): 1, ('-', ''): 1,
}


def to_si(variable: str, value: float, unit: str) -> float | None:
    canon = CANONICAL.get(variable, (None, None))[1]
    if canon is None:
        return None
    f = UNIT.get((canon, (unit or '').strip().lower().replace(' ', '')))
    return None if f is None else value * f


def norm(t: str) -> str:
    t = unicodedata.normalize('NFKC', t or '').lower()
    t = t.replace(' ', ' ').replace('’', "'")
    return re.sub(r'\s+', ' ', t).strip()


def digits(t: str) -> str:
    return re.sub(r'[^0-9]', '', t or '')


# ---------------------------------------------------------------- 1. Carga
def load_documents(files: list[tuple[str, bytes]]) -> list[dict]:
    docs = []
    for name, raw in files:
        low = name.lower()
        if low.endswith('.pdf'):
            pdf = PdfReader(io.BytesIO(raw), strict=False)
            if pdf.is_encrypted:
                raise ValueError(f'{name}: PDF cifrado')
            if len(pdf.pages) > MAX_REVIEW_PAGES:
                raise ValueError(f'{name}: {len(pdf.pages)} páginas; el máximo por PDF es {MAX_REVIEW_PAGES}')
            pages = [unicodedata.normalize('NFC', p.extract_text() or '') for p in pdf.pages]
            docs.append({'archivo': name, 'tipo': 'pdf', 'raw': raw, 'paginas': pages})
        elif low.endswith('.csv'):
            docs.append({'archivo': name, 'tipo': 'csv', 'raw': raw, 'paginas': [raw.decode('utf-8-sig')]})
        else:
            raise ValueError(f'{name}: formato no soportado (solo PDF con texto o CSV)')
    return docs


# ---------------------------------------------------------------- 2a. Extracción determinista (tolerante)
def deterministic_values(docs: list[dict]) -> list[dict]:
    """Mismas etiquetas que reader.py, pero sin abortar: los conflictos se convierten en hallazgos."""
    out = []
    for d in docs:
        if d['tipo'] == 'pdf':
            for i, t in enumerate(d['paginas'], 1):
                for k, (label, unit) in FIELDS.items():
                    pattern = r'^\s*' + label + r'\s+(' + NUM + r')\s*' + re.escape(unit) + r'\s*$'
                    for m in re.finditer(pattern, t, re.M):
                        v = number(m.group(1))
                        out.append(_val(k, v, unit, v / 100 if unit == '%' else v, d['archivo'], f'página {i}', i, m.group(0).strip(), 'lector', True))
        else:
            rows = csv.DictReader(io.StringIO(d['paginas'][0]))
            if not {'variable', 'valor', 'unidad'}.issubset(rows.fieldnames or []):
                continue
            for i, r in enumerate(rows, 2):
                if r['variable'] not in CSV_FIELDS:
                    continue
                k, unit = CSV_FIELDS[r['variable']]
                try:
                    v = number(r['valor'])
                except ValueError:
                    continue
                ok_unit = r['unidad'] == unit
                out.append(_val(k, v, r['unidad'], v if ok_unit else None, d['archivo'], f'fila {i}', None, f"{r['variable']}={r['valor']} {r['unidad']}", 'lector', ok_unit))
    return out


# Lectura determinista de parámetros E.030, derivas por piso y límites declarados (formato «X = valor»).
E030_LINE = re.compile(r'\b(Z|U|C|S|R)\s*=\s*(' + NUM + r')\s*$', re.M)
PV_LINE = re.compile(r'\b(P|V)\s*=\s*(' + NUM + r')\s*(kN|tonf|tnf|t)\s*$', re.M | re.I)
DRIFT_ROW = re.compile(r'^\s*(?:piso|nivel)\s+(\d+)\s+([XY])\s+(' + NUM + r')\s*$', re.M | re.I)
DRIFT_LIMIT = re.compile(r'deriva\s+m[aá]xima\s+(?:permitida|admisible)[^:\n]*:\s*(' + NUM + r')', re.I)
SYSTEMS = ('concreto armado', 'albañilería', 'acero', 'madera', 'ductilidad limitada')


def deterministic_e030(docs: list[dict]) -> tuple[list[dict], list[dict], str]:
    vals, lims, system = [], [], ''
    for d in docs:
        if d['tipo'] != 'pdf':
            continue
        for i, t in enumerate(d['paginas'], 1):
            for m in E030_LINE.finditer(t):
                v = number(m.group(2))
                vals.append(_val(m.group(1), v, '-', v, d['archivo'], f'página {i}', i, m.group(0).strip(), 'lector', True))
            for m in PV_LINE.finditer(t):
                var = 'peso_sismico_kN' if m.group(1).upper() == 'P' else 'cortante_basal_kN'
                v = number(m.group(2))
                vals.append(_val(var, v, m.group(3), to_si(var, v, m.group(3)), d['archivo'], f'página {i}', i, m.group(0).strip(), 'lector', True))
            for m in DRIFT_ROW.finditer(t):
                v = number(m.group(3))
                vals.append(_val('deriva', v, '-', v, d['archivo'], f'página {i}', i, m.group(0).strip(), 'lector', True,
                                 descripcion=f'piso {m.group(1)} dirección {m.group(2).upper()}'))
            for m in DRIFT_LIMIT.finditer(t):
                v = number(m.group(1))
                lims.append({'variable': 'deriva', 'tipo': 'maximo', 'valor': v, 'unidad': '-', 'archivo': d['archivo'], 'pagina': i,
                             'texto_literal': m.group(0).strip(), 'verificado': True, 'valor_si': v, 'fuente': 'lector'})
            low = t.lower()
            if not system and 'sistema estructural' in low:
                system = next((k for k in SYSTEMS if k in low), '')
    return vals, lims, system

def _val(variable, valor, unidad, valor_si, archivo, ubicacion, pagina, texto, fuente, verificado, descripcion=None, categoria=None):
    name, unit_si = CANONICAL.get(variable, (descripcion or variable, unidad))
    return {
        'variable': variable,
        'descripcion': descripcion or name,
        'categoria': categoria or _category(variable),
        'valor': valor,
        'unidad': unidad,
        'valor_si': valor_si,
        'unidad_si': unit_si,
        'archivo': archivo,
        'ubicacion': ubicacion,
        'pagina': pagina,
        'texto': texto,
        'fuente': fuente,
        'verificado': verificado,
    }


def _category(v: str) -> str:
    if v.startswith('period') or v in ('Tp', 'Tl'):
        return 'periodo'
    if v in ('Z', 'U', 'C', 'S', 'R'):
        return 'parametro_sismico'
    if v.startswith('deriva'):
        return 'deriva'
    if v.startswith('desplazamiento'):
        return 'desplazamiento'
    if v.endswith('MPa') or v.startswith('soil'):
        return 'propiedad_mecanica'
    if 'mass' in v or 'peso' in v:
        return 'masa_peso'
    if 'k_' in v or 'stiffness' in v:
        return 'rigidez'
    if 'damping' in v:
        return 'amortiguamiento'
    if 'cortante' in v:
        return 'cortante'
    return 'otro'


# ---------------------------------------------------------------- 2b. Extracción con IA (verificada)
EXTRACT_SCHEMA = {
    'type': 'object',
    'additionalProperties': False,
    'required': ['valores', 'limites', 'sistema_estructural'],
    'properties': {
        'sistema_estructural': {'type': 'string'},
        'valores': {
            'type': 'array',
            'items': {
                'type': 'object',
                'additionalProperties': False,
                'required': ['variable', 'descripcion', 'valor', 'unidad', 'archivo', 'pagina', 'texto_literal'],
                'properties': {
                    'variable': {'type': 'string'},
                    'descripcion': {'type': 'string'},
                    'valor': {'type': 'number'},
                    'unidad': {'type': 'string'},
                    'archivo': {'type': 'string'},
                    'pagina': {'type': 'integer'},
                    'texto_literal': {'type': 'string'},
                },
            },
        },
        'limites': {
            'type': 'array',
            'items': {
                'type': 'object',
                'additionalProperties': False,
                'required': ['variable', 'tipo', 'valor', 'unidad', 'archivo', 'pagina', 'texto_literal'],
                'properties': {
                    'variable': {'type': 'string'},
                    'tipo': {'type': 'string', 'enum': ['maximo', 'minimo']},
                    'valor': {'type': 'number'},
                    'unidad': {'type': 'string'},
                    'archivo': {'type': 'string'},
                    'pagina': {'type': 'integer'},
                    'texto_literal': {'type': 'string'},
                },
            },
        },
    },
}

EXTRACT_SYSTEM = (
    'Eres un extractor de datos de expedientes estructurales peruanos (memorias de cálculo, salidas de ETABS/SAP, '
    'estudios de suelos). Extrae SOLO valores escritos en los documentos; nunca calcules ni completes datos.\n'
    'Para cada valor: "variable" debe ser una de estas claves si aplica: '
    + ', '.join(k for k in CANONICAL if not re.match(r'story_(mass|k)_([4-9]|\d\d)$', k))
    + ' (story_mass_N y story_k_N para cualquier nivel N); si no aplica ninguna, usa una clave corta en snake_case.\n'
    '"valor" y "unidad" exactamente como aparecen en el documento (no conviertas unidades; porcentajes con unidad "%"). '
    'Para derivas, una entrada por nivel y dirección, con la variable "deriva" y el nivel y la dirección en "descripcion". '
    '"pagina" es el número de página del PDF (1 = primera) y "archivo" el nombre del archivo. '
    '"texto_literal" es un fragmento copiado tal cual de esa página que contiene el número (máx. 200 caracteres).\n'
    '"limites": límites o criterios de aceptación declarados en el propio documento (p. ej. deriva máxima permitida). '
    '"sistema_estructural": el sistema declarado (p. ej. "concreto armado - muros estructurales") o "" si no se declara.'
)


def ai_extract(client: anthropic.Anthropic, docs: list[dict], avisos: list[str]) -> dict:
    content: list[dict] = []
    total_pages = sum(len(d['paginas']) for d in docs if d['tipo'] == 'pdf')
    as_document = total_pages <= MAX_PDF_PAGES_AS_DOCUMENT
    budget = MAX_TEXT_CHARS_FOR_AI
    for d in docs:
        if d['tipo'] == 'pdf' and as_document:
            content.append({'type': 'text', 'text': f'Archivo: {d["archivo"]} ({len(d["paginas"])} páginas)'})
            content.append({'type': 'document', 'source': {'type': 'base64', 'media_type': 'application/pdf', 'data': base64.b64encode(d['raw']).decode()}})
        else:
            parts = [f'=== Archivo: {d["archivo"]} ===']
            for i, t in enumerate(d['paginas'], 1):
                chunk = f'\n--- página {i} ---\n{t}' if d['tipo'] == 'pdf' else f'\n{t}'
                if len(chunk) > budget:
                    avisos.append(f'{d["archivo"]}: por tamaño, la IA solo recibió hasta la página {i - 1}. El lector determinista sí leyó todas las páginas.')
                    break
                budget -= len(chunk)
                parts.append(chunk)
            content.append({'type': 'text', 'text': ''.join(parts)})
    if not as_document:
        avisos.append(f'Expediente de {total_pages} páginas: la IA recibió el texto de las páginas (sin imágenes de tablas).')
    content.append({'type': 'text', 'text': 'Extrae los valores y límites según las instrucciones.'})

    with client.beta.messages.stream(
        model=MODEL,
        max_tokens=64000,
        system=EXTRACT_SYSTEM,
        messages=[{'role': 'user', 'content': content}],
        output_config={'effort': 'medium', 'format': {'type': 'json_schema', 'schema': EXTRACT_SCHEMA}},
        betas=['server-side-fallback-2026-07-01'],
        fallbacks='default',
    ) as stream:
        msg = stream.get_final_message()
    _check_stop(msg)
    text = next((b.text for b in msg.content if b.type == 'text'), '')
    return {'data': json.loads(text), 'modelo': msg.model}


def verify_ai_value(item: dict, docs: list[dict]) -> bool:
    """El texto literal debe estar en esa página y contener las cifras del valor."""
    doc = next((d for d in docs if d['archivo'] == item.get('archivo')), None)
    if doc is None:
        return False
    page = item.get('pagina') or 1
    idx = page - 1 if doc['tipo'] == 'pdf' else 0
    if not 0 <= idx < len(doc['paginas']):
        return False
    lit = norm(item.get('texto_literal', ''))
    hay = norm(doc['paginas'][idx])
    if len(lit) < 2 or lit not in hay:
        return False
    v = float(item['valor'])
    candidates = {digits(f'{v:g}'), digits(f'{v:.0f}'), digits(f'{v:.1f}'), digits(f'{v:.2f}'), digits(f'{v:.3f}'), digits(f'{v:.4f}')}
    lit_digits = digits(lit)
    return any(c and c.strip('0') and c.strip('0') in lit_digits for c in candidates)


# ---------------------------------------------------------------- 3. Evaluación matemática (determinista)
def pick(values: list[dict], var: str) -> dict | None:
    """Valor de referencia de una variable: verificado y del lector primero."""
    cands = [v for v in values if v['variable'] == var and v['valor_si'] is not None]
    cands.sort(key=lambda v: (not v['verificado'], v['fuente'] != 'lector'))
    return cands[0] if cands else None


def rel(a: float, b: float) -> float:
    return abs(a - b) / max(abs(a), abs(b), 1e-12)


def evaluate(values: list[dict], limits: list[dict], system: str, response_fn: Callable[[float, float, float], dict | None]) -> tuple[list[dict], dict | None]:
    ev: list[dict] = []

    def add(titulo, formula, entradas, calculado, declarado, estado, ubicacion, unidad='', nota=''):
        dif = rel(calculado, declarado) * 100 if calculado is not None and declarado is not None else None
        ev.append({'id': f'E{len(ev) + 1}', 'titulo': titulo, 'formula': formula, 'entradas': entradas, 'calculado': calculado,
                   'declarado': declarado, 'unidad': unidad, 'diferencia_pct': dif, 'estado': estado, 'ubicacion': ubicacion, 'nota': nota})

    def src(v):
        return f"{v['archivo']} · {v['ubicacion']}" if v else ''

    # 3.1 Coherencia entre fuentes
    by_var: dict[str, list[dict]] = {}
    for v in values:
        if v['valor_si'] is not None and v['verificado'] and v['variable'] != 'deriva':
            by_var.setdefault(v['variable'], []).append(v)
    for var, vs in by_var.items():
        uniq: dict[tuple, dict] = {}
        for x in vs:
            uniq.setdefault((x['archivo'], x['ubicacion']), x)
        vs = list(uniq.values())
        if len(vs) < 2:
            continue
        lo, hi = min(vs, key=lambda x: x['valor_si']), max(vs, key=lambda x: x['valor_si'])
        d = rel(lo['valor_si'], hi['valor_si'])
        estado = 'cumple' if d <= 0.01 else 'discrepancia'
        add(f'Coherencia de {CANONICAL.get(var, (var,))[0]} entre documentos', 'mismo valor en todas las fuentes (tolerancia 1 %)',
            [f"{x['valor']} {x['unidad']} ({src(x)})" for x in vs], lo['valor_si'], hi['valor_si'], estado,
            '; '.join(sorted({src(x) for x in vs})), CANONICAL.get(var, ('', ''))[1])

    T, M, K = pick(values, 'period_s'), pick(values, 'effective_mass_kg'), pick(values, 'stiffness_N_m')
    Z, Cd = pick(values, 'damping_ratio'), pick(values, 'damping_N_s_m')

    # 3.2 T = 2π√(M/K)
    if T and M and K:
        t = 2 * math.pi * math.sqrt(M['valor_si'] / K['valor_si'])
        add('Periodo coherente con masa y rigidez', 'T = 2π·√(M₁/K₁)', [src(M), src(K)], t, T['valor_si'],
            'cumple' if rel(t, T['valor_si']) <= 0.01 else 'discrepancia', src(T), 's')
    # 3.3 C = 2ζ√(KM)
    if Cd and Z and M and K:
        c = 2 * Z['valor_si'] * math.sqrt(K['valor_si'] * M['valor_si'])
        add('Amortiguamiento equivalente', 'C₁ = 2ζ·√(K₁·M₁)', [src(Z), src(M), src(K)], c, Cd['valor_si'],
            'cumple' if rel(c, Cd['valor_si']) <= 0.01 else 'discrepancia', src(Cd), 'N·s/m')
    # 3.4 Análisis modal desde masas y rigideces por nivel (edificio de corte)
    n = 0
    while pick(values, f'story_mass_{n + 1}') and pick(values, f'story_k_{n + 1}'):
        n += 1
    if n >= 1:
        ms = [pick(values, f'story_mass_{i}')['valor_si'] for i in range(1, n + 1)]
        ks = [pick(values, f'story_k_{i}')['valor_si'] for i in range(1, n + 1)]
        Mm = np.diag(ms)
        Kk = np.zeros((n, n))
        for i in range(n):
            Kk[i, i] += ks[i]
            if i + 1 < n:
                Kk[i, i] += ks[i + 1]
                Kk[i, i + 1] = Kk[i + 1, i] = -ks[i + 1]
        w2, phi = eigh(Kk, Mm)
        p = phi[:, 0]
        one = np.ones(n)
        t1 = 2 * math.pi / math.sqrt(w2[0])
        meff = float((p @ Mm @ one) ** 2 / (p @ Mm @ p))
        ins = [src(pick(values, f'story_mass_{i}')) for i in range(1, n + 1)]
        if T:
            add(f'Periodo del primer modo con {n} nivel(es)', 'eig(K, M) de edificio de corte', ins, t1, T['valor_si'],
                'cumple' if rel(t1, T['valor_si']) <= 0.01 else 'discrepancia', src(T), 's')
        if M:
            add('Masa modal efectiva del primer modo', '(φᵀM·1)² / (φᵀMφ)', ins, meff, M['valor_si'],
                'cumple' if rel(meff, M['valor_si']) <= 0.01 else 'discrepancia', src(M), 'kg')
    # 3.5 Norma E.030: V = Z·U·C·S/R·P y C/R ≥ 0.11
    zf, uf, cf, sf, rf = (pick(values, k) for k in ('Z', 'U', 'C', 'S', 'R'))
    P, V = pick(values, 'peso_sismico_kN'), pick(values, 'cortante_basal_kN')
    if all((zf, uf, cf, sf, rf, P)):
        vcalc = zf['valor_si'] * uf['valor_si'] * cf['valor_si'] * sf['valor_si'] / rf['valor_si'] * P['valor_si']
        if V:
            add('Cortante basal estático (E.030)', 'V = Z·U·C·S / R · P', [src(x) for x in (zf, uf, cf, sf, rf, P)], vcalc, V['valor_si'],
                'cumple' if rel(vcalc, V['valor_si']) <= 0.02 else 'discrepancia', src(V), 'kN')
        else:
            add('Cortante basal estático (E.030)', 'V = Z·U·C·S / R · P', [src(x) for x in (zf, uf, cf, sf, rf, P)], vcalc, None,
                'info', src(P), 'kN', 'El documento no declara V para comparar.')
    if cf and rf:
        cr = cf['valor_si'] / rf['valor_si']
        add('Relación C/R mínima (E.030)', 'C / R ≥ 0.11', [src(cf), src(rf)], cr, 0.11, 'cumple' if cr >= 0.11 - 1e-9 else 'excede',
            src(cf), '-', 'Referencia normativa E.030 (2018); verificar la versión vigente.')
    # 3.6 Derivas frente a límites
    seen: dict[tuple, dict] = {}
    for v in values:  # lector e IA pueden leer la misma fila: se evalúa una vez (prioridad al lector)
        if v['variable'] == 'deriva' and v['valor_si'] is not None and v['verificado']:
            seen.setdefault((v['archivo'], v['ubicacion'], round(v['valor_si'], 9)), v)
    drifts = list(seen.values())
    doc_limit = next((l for l in limits if l['variable'].startswith('deriva') and l['tipo'] == 'maximo' and l['valor_si'] is not None), None)
    ref_limit, ref_src = None, ''
    if doc_limit:
        ref_limit, ref_src = doc_limit['valor_si'], f"límite declarado en {doc_limit['archivo']} · página {doc_limit['pagina']}"
    else:
        s = (system or '').lower()
        for key, lim in E030_DRIFT.items():
            if key in s:
                ref_limit, ref_src = lim, f'E.030 (2018) Tabla 11 para «{key}» (el documento no declara su límite)'
                break
    for d in drifts:
        if ref_limit is None:
            add(f"Deriva {d['descripcion']}", 'deriva ≤ límite', [src(d)], d['valor_si'], None, 'no_evaluable', src(d), '',
                'Sin límite declarado en el documento ni sistema estructural identificable.')
        else:
            add(f"Deriva {d['descripcion']}", 'deriva ≤ límite', [src(d), ref_src], d['valor_si'], ref_limit,
                'cumple' if d['valor_si'] <= ref_limit + 1e-12 else 'excede', src(d), '')
    # 3.7 Otros límites declarados por el documento
    for l in limits:
        if l['variable'].startswith('deriva') or l['valor_si'] is None:
            continue
        for v in [x for x in values if x['variable'] == l['variable'] and x['valor_si'] is not None]:
            ok = v['valor_si'] <= l['valor_si'] if l['tipo'] == 'maximo' else v['valor_si'] >= l['valor_si']
            add(f"{v['descripcion']} frente a límite declarado", f"{'≤' if l['tipo'] == 'maximo' else '≥'} {l['valor']} {l['unidad']}",
                [src(v), f"{l['archivo']} · página {l['pagina']}"], v['valor_si'], l['valor_si'], 'cumple' if ok else 'excede', src(v))
    # 3.8 Respuesta ante el registro observado (motor existente)
    resp = None
    if T and M and Z:
        resp = response_fn(T['valor_si'], M['valor_si'], Z['valor_si'])
    return ev, resp


# ---------------------------------------------------------------- 4. Priorización (reglas)
def prioritize(ev: list[dict], values: list[dict]) -> list[dict]:
    out = []
    for e in ev:
        if e['estado'] in ('cumple', 'info'):
            continue
        dif = e['diferencia_pct'] or 0
        if e['estado'] == 'excede':
            pr, why = 'alta', 'Supera el límite de referencia.'
        elif e['estado'] == 'discrepancia':
            pr, why = ('alta', 'Diferencia mayor al 5 %.') if dif > 5 else ('media', 'Diferencia entre 1 % y 5 %.')
        else:
            pr, why = 'media', 'No se puede evaluar con los datos del documento.'
        out.append({'prioridad': pr, 'titulo': e['titulo'], 'detalle': why + (f" Diferencia {dif:.2f} %." if e['diferencia_pct'] is not None else ''),
                    'ubicacion': e['ubicacion'], 'evaluacion_id': e['id'], 'orden': dif})
    unverified = [v for v in values if v['fuente'] == 'ia' and not v['verificado']]
    if unverified:
        out.append({'prioridad': 'media', 'titulo': f'{len(unverified)} valor(es) de la IA no verificados en el texto',
                    'detalle': 'La IA citó un texto que no se encontró en la página indicada. No se usaron en los cálculos.',
                    'ubicacion': '; '.join(sorted({f"{v['archivo']} · p. {v['pagina']}" for v in unverified})[:6]), 'evaluacion_id': None, 'orden': 0})
    keys = {'period_s': 'periodo fundamental', 'effective_mass_kg': 'masa modal efectiva', 'damping_ratio': 'amortiguamiento'}
    missing = [n for k, n in keys.items() if not pick(values, k)]
    if missing:
        out.append({'prioridad': 'baja', 'titulo': 'Datos no encontrados: ' + ', '.join(missing),
                    'detalle': 'Sin ellos no se calcula la respuesta con registros sísmicos observados.', 'ubicacion': '—', 'evaluacion_id': None, 'orden': 0})
    rank = {'alta': 0, 'media': 1, 'baja': 2}
    out.sort(key=lambda h: (rank[h['prioridad']], -h['orden']))
    for i, h in enumerate(out, 1):
        h['id'] = f'H{i}'
        h.pop('orden')
    return out


# ---------------------------------------------------------------- 5. Informe
REPORT_SCHEMA = {
    'type': 'object',
    'additionalProperties': False,
    'required': ['resumen', 'items'],
    'properties': {
        'resumen': {'type': 'string'},
        'items': {
            'type': 'array',
            'items': {
                'type': 'object',
                'additionalProperties': False,
                'required': ['hallazgo_id', 'que_revisar', 'por_que', 'pagina', 'accion'],
                'properties': {
                    'hallazgo_id': {'type': 'string'},
                    'que_revisar': {'type': 'string'},
                    'por_que': {'type': 'string'},
                    'pagina': {'type': 'string'},
                    'accion': {'type': 'string'},
                },
            },
        },
    },
}

REPORT_SYSTEM = (
    'Redactas informes de revisión de expedientes estructurales para ingenieros en Perú. Recibes hallazgos ya '
    'calculados y priorizados por un programa determinista. No cambies prioridades, cifras ni conclusiones: '
    'explícalos. Para cada hallazgo escribe: qué revisar (concreto), por qué (con la cifra y la fórmula recibidas), '
    'en qué página (tal como viene en la ubicación) y qué acción debe realizar el especialista. Un item por hallazgo, '
    'mismo hallazgo_id. "resumen": 3 frases para el jefe de proyecto. No declares cumplimiento normativo; la decisión '
    'es del profesional responsable. Español de Perú.'
)


def rules_report(hallazgos: list[dict], ev: list[dict]) -> dict:
    by = {e['id']: e for e in ev}
    items = []
    for h in hallazgos:
        e = by.get(h['evaluacion_id'])
        porque = h['detalle']
        if e and e['calculado'] is not None and e['declarado'] is not None:
            porque += f" Calculado {e['calculado']:.6g} {e['unidad']} con {e['formula']}; declarado o límite {e['declarado']:.6g} {e['unidad']}."
        items.append({'hallazgo_id': h['id'], 'que_revisar': h['titulo'], 'por_que': porque, 'pagina': h['ubicacion'],
                      'accion': 'Verificar el valor en el documento y en el modelo de origen; corregir o justificar la diferencia.'
                      if e else 'Completar o verificar manualmente la información indicada.'})
    n = {p: sum(h['prioridad'] == p for h in hallazgos) for p in ('alta', 'media', 'baja')}
    return {'resumen': f"Se registraron {len(hallazgos)} hallazgos: {n['alta']} de prioridad alta, {n['media']} media y {n['baja']} baja. "
                       f"Se ejecutaron {len(ev)} comprobaciones matemáticas.", 'items': items}


def ai_report(client: anthropic.Anthropic, hallazgos: list[dict], ev: list[dict], docs_meta: list[dict]) -> tuple[dict, str]:
    payload = {'documentos': docs_meta, 'hallazgos': hallazgos, 'evaluaciones': ev}
    with client.beta.messages.stream(
        model=MODEL,
        max_tokens=32000,
        system=REPORT_SYSTEM,
        messages=[{'role': 'user', 'content': json.dumps(payload, ensure_ascii=False, default=float)}],
        output_config={'effort': 'medium', 'format': {'type': 'json_schema', 'schema': REPORT_SCHEMA}},
        betas=['server-side-fallback-2026-07-01'],
        fallbacks='default',
    ) as stream:
        msg = stream.get_final_message()
    _check_stop(msg)
    rep = json.loads(next((b.text for b in msg.content if b.type == 'text'), '{}'))
    ids = {h['id'] for h in hallazgos}
    if {i['hallazgo_id'] for i in rep.get('items', [])} != ids:
        raise ValueError('El informe de la IA no cubre exactamente los hallazgos')
    return rep, msg.model


class AIUnavailable(Exception):
    pass


def _check_stop(msg):
    if msg.stop_reason == 'refusal':
        raise AIUnavailable('El modelo declinó la solicitud.')
    if msg.stop_reason == 'max_tokens':
        raise AIUnavailable('La respuesta de la IA quedó incompleta.')


def _ai_error(e: Exception) -> str:
    if isinstance(e, TypeError) and 'authentication' in str(e).lower():
        return 'IA no configurada: ejecuta "ant auth login" o define ANTHROPIC_API_KEY en el backend.'
    if isinstance(e, anthropic.AuthenticationError):
        return 'Credenciales de Anthropic inválidas.'
    if isinstance(e, anthropic.RateLimitError):
        return 'Límite de uso de la IA alcanzado.'
    if isinstance(e, anthropic.APIStatusError):
        return f'El servicio de IA respondió con error ({e.status_code}).'
    if isinstance(e, anthropic.APIConnectionError):
        return 'Sin conexión con el servicio de IA.'
    if isinstance(e, (AIUnavailable, ValueError, json.JSONDecodeError)):
        return str(e) or 'Respuesta de la IA no válida.'
    raise e


# ---------------------------------------------------------------- Orquestación
def review(files: list[tuple[str, bytes]], use_ai: bool, response_fn: Callable[[float, float, float], dict | None]) -> dict:
    avisos: list[str] = []
    docs = load_documents(files)
    docs_meta = [{'archivo': d['archivo'], 'tipo': d['tipo'], 'paginas': len(d['paginas']) if d['tipo'] == 'pdf' else None,
                  'paginas_con_texto': sum(bool(t.strip()) for t in d['paginas']) if d['tipo'] == 'pdf' else None} for d in docs]
    for m in docs_meta:
        if m['tipo'] == 'pdf' and m['paginas_con_texto'] < m['paginas']:
            avisos.append(f"{m['archivo']}: {m['paginas'] - m['paginas_con_texto']} página(s) sin texto extraíble (escaneadas). El lector no usa OCR.")
    synthetic = any('SINTÉTICO' in t.upper() for d in docs for t in d['paginas'])
    if synthetic:
        avisos.append('El expediente se declara SINTÉTICO: resultados solo para prueba del software.')

    values = deterministic_values(docs)
    e_vals, limits, system = deterministic_e030(docs)
    values += e_vals
    ia = {'extraccion': {'usada': False, 'estado': 'no_solicitada', 'mensaje': '', 'modelo': None},
          'informe': {'usada': False, 'estado': 'no_solicitada', 'mensaje': '', 'modelo': None}}
    client = anthropic.Anthropic() if use_ai else None

    if use_ai:
        try:
            r = ai_extract(client, docs, avisos)
            data = r['data']
            system = data.get('sistema_estructural', '') or system
            nv = nok = 0
            for it in data.get('valores', []):
                ok = verify_ai_value(it, docs)
                var = it['variable']
                vsi = to_si(var, float(it['valor']), it.get('unidad', '')) if ok else None
                values.append(_val(var, it['valor'], it.get('unidad', ''), vsi, it['archivo'], f"página {it['pagina']}", it['pagina'],
                                   it['texto_literal'], 'ia', ok, descripcion=it.get('descripcion')))
                nv += 1
                nok += ok
            for l in data.get('limites', []):
                ok = verify_ai_value(l, docs)
                lvar = 'deriva' if l['variable'].startswith('deriva') else l['variable']
                limits.append({**l, 'verificado': ok, 'valor_si': to_si(lvar, float(l['valor']), l.get('unidad', '')) if ok else None})
            ia['extraccion'] = {'usada': True, 'estado': 'ok', 'modelo': r['modelo'],
                                'mensaje': f'{nv} valores extraídos por la IA; {nok} verificados literalmente en la página citada.'}
        except Exception as e:  # noqa: BLE001 - _ai_error re-lanza lo que no es un fallo de la IA
            ia['extraccion'] = {'usada': False, 'estado': 'error', 'modelo': None, 'mensaje': _ai_error(e)}
            avisos.append('Extracción con IA no disponible: se continúa solo con el lector determinista. ' + ia['extraccion']['mensaje'])

    for i, v in enumerate(values, 1):
        v['id'] = f'V{i}'
    ev, resp = evaluate(values, limits, system, response_fn)
    hallazgos = prioritize(ev, values)

    informe = rules_report(hallazgos, ev)
    informe_por = 'reglas'
    # Sin credenciales no tiene sentido una segunda llamada; con otros fallos de extracción sí se intenta el informe.
    ai_blocked = ia['extraccion']['estado'] == 'error' and 'no configurada' in ia['extraccion']['mensaje']
    if use_ai and hallazgos and not ai_blocked:
        try:
            rep, model = ai_report(client, hallazgos, ev, docs_meta)
            informe, informe_por = rep, 'ia'
            ia['informe'] = {'usada': True, 'estado': 'ok', 'modelo': model, 'mensaje': 'Informe redactado por la IA a partir de los hallazgos calculados.'}
        except Exception as e:  # noqa: BLE001
            ia['informe'] = {'usada': False, 'estado': 'error', 'modelo': None, 'mensaje': _ai_error(e)}
            avisos.append('Informe redactado por reglas (IA no disponible). ' + ia['informe']['mensaje'])
    elif use_ai and not hallazgos:
        ia['informe'] = {'usada': False, 'estado': 'sin_hallazgos', 'modelo': None, 'mensaje': 'No hubo hallazgos que redactar.'}
    elif use_ai:
        ia['informe'] = {'usada': False, 'estado': 'error', 'modelo': None, 'mensaje': ia['extraccion']['mensaje']}

    pr = {h['id']: h['prioridad'] for h in hallazgos}
    for it in informe['items']:
        it['prioridad'] = pr.get(it['hallazgo_id'], 'baja')
    informe['generado_por'] = informe_por

    for v in values:
        v.pop('pagina', None)
    return {
        'documentos': docs_meta,
        'sintetico': synthetic,
        'extraccion': {'valores': values, 'limites': limits, 'sistema_estructural': system},
        'evaluacion': ev,
        'hallazgos': hallazgos,
        'informe': informe,
        'respuesta_sismica': resp,
        'ia': ia,
        'avisos': avisos,
        'aviso_profesional': 'Apoyo a la revisión; no reemplaza la evaluación ni la firma del profesional responsable.',
    }
