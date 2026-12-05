# SEISMOLAB — Backend 1.0

Motor local de cálculo de respuesta sísmica elástica. No incluye frontend. Reutiliza `engine.py` de v0.3; añade extracción documental, comprobación modal y REST API. El cálculo es físico, determinista y no utiliza LLM ni requiere una clave API. El expediente de ejemplo es sintético; la excitación procede de registros observados del IGP.

## Inicio rápido (Python 3.13, versión de prueba del entorno)

Descomprime el ZIP, entra a `SEISMOLAB_backend_v1` y ejecuta:

```bash
python -m venv .venv
```

Windows PowerShell: `.venv\Scripts\Activate.ps1` (si la política no lo permite, ejecuta directamente `.venv\Scripts\python.exe` en vez de `python`). Linux/macOS: `source .venv/bin/activate`.

```bash
python -m pip install -r requirements.txt
python run_demo.py
python -m unittest -v test_backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Abre http://127.0.0.1:8000/docs para utilizar Swagger UI, que FastAPI sirve como documentación interactiva (requiere acceso CDN para los recursos de Swagger). `run_demo.py` funciona sin navegador, sin servidor y sin conexión una vez instaladas las dependencias. Genera `resultado_demo.json`. Usa `--trace` si necesitas la serie temporal completa. No hace falta descargar los registros nuevamente.

## API para integrar otro frontend

URL base: `http://127.0.0.1:8000`.

| Método y ruta | Contrato |
|---|---|
| GET `/health` | Estado, versión, número de registros, ID por defecto. |
| GET `/records` | IDs de los 64 registros triaxiales y 30 canales históricos, canales compatibles, frecuencia de muestreo y rol. |
| POST `/demo` | JSON opcional: `record_id`, `channel`, `include_trace`, `spectrum`. Lee `demo/input/` y calcula sin que el cliente cargue archivos. |
| POST `/documents/analyze` | multipart/form-data: uno a cinco archivos en el campo repetido `files`, `record_id` opcional, `channel` (E por defecto), `spectrum` (true), `include_trace` (false). |
| POST `/analyze` | JSON con objeto `model` de tres parámetros y opciones del registro. |
| GET `/openapi.json` | Especificación OpenAPI completa. También está incluida como archivo. |
| POST `/ai/recomendaciones` | **Opcional, usa IA (Claude, Anthropic).** JSON con `model`, `record_id`, `channel`, `expediente` opcional y `consulta` opcional (≤ 500 caracteres). El servidor recalcula el análisis y devuelve recomendaciones técnicas y ciudadanas para Piura. Ver «Módulo de IA». |
| POST `/review` | **Flujo principal (`review.py`).** multipart/form-data: uno a cinco PDF/CSV en `files`, `use_ai` (true por defecto), `record_id`, `channel`. Ejecuta los 5 pasos: carga → extracción (lector determinista + IA opcional con verificación literal) → evaluación matemática → priorización → informe (qué revisar, por qué, dónde, acción). |
| POST `/review/demo` | JSON: `caso` (`VIV-03` con errores intencionales, `VIV-02` coherente), `use_ai`, `record_id`, `channel`. Ejecuta `/review` sobre los expedientes **sintéticos** de `demo/revision/` o `demo/input/`. |

Ejemplo para variar parámetros sin documentos:

```json
{"model":{"period_s":0.6,"effective_mass_kg":100000,"damping_ratio":0.05},"channel":"E","spectrum":true,"include_trace":false}
```

Ejemplo para probar desde terminal:

```bash
curl -X POST http://127.0.0.1:8000/demo -H 'Content-Type: application/json' -d '{"spectrum":false}'
```

En Windows, puedes usar Swagger o `Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/demo -ContentType application/json -Body '{"spectrum":false}'`.

**Contrato de salida**: `/demo` y `/documents/analyze` retornan `extraction` (modelo SI, variables reconocidas, evidencias por página/fila, comprobación modal y notas) y `analysis` (modelo, registro, métricas del suelo, respuesta, espectro opcional de 24 periodos y traza opcional). `/analyze` devuelve directamente `analysis`. Los errores de entrada retornan HTTP 422; solicitudes excesivas 413; falta Content-Length 411. En el frontend muestra explícitamente `synthetic`, `requires_review`, `limitations` y procedencia.

`POST /documents/analyze` soporta únicamente PDF con texto y las etiquetas implementadas en `reader.py`, además del CSV con columnas `variable,valor,unidad` y los nombres/unidades de `CSV_FIELDS`. No hay OCR ni lector de binarios nativos ETABS/SAP2000. No se leen planos gráficos para inferir rigidez. Se acepta la masa modal efectiva (no masa total como sustituto). Si hay discrepancias, la operación se rechaza; los parámetros de entrada no se inventan. El lector no usa `demo/reference/` ni `demo/resultado_ejecutado.json`; solo las pruebas consultan referencias. Los campos geotécnicos y materiales reconocidos son contexto y no alteran el acelerograma ni calculan rigidez global.

## Datos y prueba reproducible

`data/` conserva los registros procesados existentes de IGP ACELDAT (64 estaciones Sullana 30/07/2021) y 30 canales históricos IGP; incluye auditoría y hashes de archivos fuente previamente verificados, más contexto geotécnico de Piura. No se incluye el catálogo de eventos porque no alimenta este motor. Sullana no se utiliza para calibración. Las mediciones son excitaciones de entrada y las respuestas calculadas no son observaciones físicas del edificio. El material de IGP se entrega solo al usuario en el paquete de trabajo local; verificar derechos y autorización antes de redistribuirlo o publicar el API con sus datos. El ZIP contiene las fuentes procesadas; no acredita licencias de redistribución. No hay telemetría ni envío externo de documentos.

Prueba VIV-02: 2 masas de 50 t, rigideces de 20 MN/m por entrepiso, amortiguamiento 5 %. Se comprueba la reducción del primer modo mediante `scipy.linalg.eigh`. T1 ~0.50832037 s; masa modal efectiva ~94721.36 kg. SULL componente E, 6514 muestras a 100 Hz: desplazamiento equivalente máximo ~0.817682 cm, aceleración absoluta ~0.128193 g, cortante equivalente ~119.079 kN. Las referencias se verifican por tolerancia relativa 1e-6; la comparación del integrador histórico usa `scipy.signal.lsim` (tolerancia absoluta 1e-8 cm). Ver `tests.log`, `http_smoke.log` y `demo/resultado_ejecutado.json`.

## Alcance y seguridad

Modelo SDOF elástico con excitación de base, integración exacta en instantes de muestreo para aceleración interpolada linealmente y condición inicial nula. Periodos 0.1–5 s, amortiguamiento 0–30 %, al menos diez muestras por periodo. Cortante equivalente = masa modal efectiva × aceleración absoluta máxima. Las salidas no son derivas por piso, capacidad, daño, colapso, certificación ni verificación normativa. PGV es provisional. La prueba documental es sintética, no validación de edificios reales.

Se prueba como servicio **local**; no hay autenticación, aislamiento de parser PDF, control de concurrencia o auditoría para producción. No exponer a Internet sin implementar dichos controles, autorización de datos y pruebas adicionales. Límite de 8 MiB por archivo, 24 MiB por solicitud, cinco archivos y 80 páginas por PDF; no admitir PDFs de terceros no confiables en esta demo local. CORS por defecto para localhost:5173/3000. Si el frontend local usa otro origen, configura `SEISMOLAB_CORS` como lista de orígenes permitidos separados por comas. No publicar directamente en Vercel; para pruebas locales basta Uvicorn. El entorno no instala GSTACK; se consultaron sus skills oficiales /review y /qa como guía metodológica, sin ejecutar scripts ni revisión externa. Las pruebas se ejecutaron localmente.


## Revisión de expedientes en 5 pasos (`review.py`, flujo principal)

1. **Carga:** PDF con texto (pypdf, página por página) o CSV `variable,valor,unidad`. Las páginas escaneadas sin texto se avisan; no hay OCR.
2. **Extracción:** el lector determinista reconoce las etiquetas de `reader.py`, los factores E.030 en formato `Z = 0.45`, `P`/`V` en kN o tonf, filas de deriva `Piso N X valor` y la frase «Deriva máxima permitida…: valor». Con `use_ai=true`, Claude lee el PDF (hasta 100 páginas como documento; por encima, el texto de las páginas) y devuelve cada valor con archivo, página y **texto literal**. El backend solo usa un valor de la IA si ese texto aparece en la página citada y contiene sus dígitos; si no, queda «no verificado» y genera un hallazgo.
3. **Evaluación (determinista, sin IA):** coherencia del mismo valor entre documentos (1 %), T = 2π√(M/K), C = 2ζ√(KM), análisis modal de edificio de corte desde masas y rigideces por nivel, V = Z·U·C·S/R·P (2 %), C/R ≥ 0,11, derivas frente al límite declarado o, si falta, el de la Tabla 11 de la E.030 (2018) según el sistema estructural, y otros límites declarados. Con T, M y ζ calcula además la respuesta ante el registro IGP elegido.
4. **Priorización (reglas):** excede un límite o difiere más de 5 % → alta; 1–5 % o no evaluable o valor de IA no verificado → media; faltan T/M/ζ → baja.
5. **Informe:** la IA redacta qué revisar, por qué, dónde y qué acción para **exactamente** los hallazgos calculados (si no coincide, se descarta). Sin IA, el informe se arma por reglas con las mismas cifras.

`demo/revision/VIV-03_Memoria_con_observaciones.pdf` es un expediente **sintético** de 2 páginas con tres errores intencionales (periodo incoherente con M y K, cortante basal mal calculado, deriva del piso 3 sobre 0,007). Sin IA, `/review/demo` lo detecta con 3 hallazgos de prioridad alta; `VIV-02` da 13 comprobaciones que cumplen y 0 hallazgos.

## Módulo de IA (opcional, `ai.py` y `review.py`)

`POST /ai/recomendaciones` y `POST /review` (con `use_ai=true`) son las únicas partes del backend que usan un LLM y las únicas que envían datos fuera de la máquina. En `/review` **sí se envía el documento** (PDF o su texto) a Anthropic; desactiva «Usar IA» en la interfaz para no enviarlo. No subas expedientes con datos personales o confidenciales sin autorización.

- **Qué se envía a Anthropic:** las cifras que calcula `calculate()` (modelo, registro, movimiento del suelo, respuesta, espectro, limitaciones), el contexto geotécnico de Piura de `data/geotech.json` y el del sitio de la estación (`site_context`), los metadatos del expediente (ID, sintético) y la consulta opcional del usuario. **No se envían documentos subidos ni la traza completa.**
- **Credenciales (nunca en el código):** `ant auth login` (recomendado) o la variable de entorno `ANTHROPIC_API_KEY` en la terminal donde corre Uvicorn. Sin credenciales, el endpoint responde 503 y el resto del backend funciona igual.
- **Modelo:** `claude-opus-5-5`, con salida JSON validada contra un esquema fijo y fallback del servidor ante rechazos. Cada llamada tiene coste según la tarifa de Anthropic.
- La respuesta se marca como generada por IA y como apoyo a la decisión: decide el profesional.
- En Windows, arranca Uvicorn con `PYTHONUTF8=1` (o `python -X utf8`) para que los nombres con tildes de `data/*.json` se lean correctamente.
