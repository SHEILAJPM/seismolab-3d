# SEISMOLAB 3D · Revisión de expedientes estructurales con IA para Piura

**ConstruThon 2026 · Equipo CT-[COMPLETAR]**

> Sube la memoria de cálculo de un edificio. Obtienes, en minutos, la lista priorizada de lo que hay que revisar, con el porqué, la página exacta y la acción sugerida. Además ves cómo respondería ese edificio ante sismos reales registrados por el IGP en Piura.

### Checklist de entrega

- [x] Repositorio con código fuente, instrucciones de ejecución y demo reproducible (sección 2).
- [x] Sin claves, contraseñas ni datos personales en el repositorio (art. 7.5). La IA usa `ant auth login` o la variable `ANTHROPIC_API_KEY`, nunca un archivo del repo. `.env` solo contiene `VITE_API_URL`.
- [x] Solo datos de prueba o públicos en el repo (art. 2.7). Los expedientes de demo (`VIV-02`, `VIV-03`) son **sintéticos** y lo dicen en cada página. Los acelerogramas son públicos del IGP.
- [x] Uso de IA declarado (sección 3) y componentes reutilizados con licencias (sección 5).
- [ ] Enlace de prueba desplegado en Render: [COMPLETAR con la URL de `seismolab-web`] (ver «Despliegue en Render»).
- [ ] Video de hasta 3 minutos: [COMPLETAR] (sección 7).
- [ ] Integrantes y miembro AECODE: [COMPLETAR] (sección 6).
- [ ] Evidencias de los casos reales y métricas v1.4: [COMPLETAR] (ver «Datos y validación»).

---

## 1. Problema e impacto

**Problema.** En Piura, las municipalidades y los revisores de proyectos reciben expedientes estructurales de cientos de páginas: memorias de cálculo, salidas de ETABS, tablas de derivas. Revisarlos a mano es lento. Los errores típicos se escapan con facilidad: un periodo que no corresponde a la masa y la rigidez declaradas, un cortante basal mal multiplicado, una deriva que supera el límite de la Norma E.030 en un piso intermedio. Piura está en la zona sísmica 4 (Z = 0,45), sobre suelos arenosos y licuables. Un error no detectado en el expediente acaba en el edificio.

**Qué hace SEISMOLAB.** Convierte la revisión en un flujo de 5 pasos:

| Paso | Qué ocurre | Quién lo hace |
|---|---|---|
| 1. Carga | PDF de memoria de cálculo o expediente técnico (y CSV de tablas) | Usuario |
| 2. Extracción automática | Periodos, masas, rigideces, amortiguamiento, factores Z·U·C·S·R, peso sísmico, cortante basal, derivas, desplazamientos, límites declarados. Cada valor con archivo, página y texto literal | **IA (Claude)** + lector determinista |
| 3. Evaluación matemática | Recalcula lo compatible: T = 2π√(M/K), C = 2ζ√(KM), análisis modal de edificio de corte, V = ZUCS/R·P, C/R ≥ 0,11, derivas frente al límite declarado o el de la E.030. Compara valores entre documentos | Código determinista (sin IA) |
| 4. Priorización | Alta: excede un límite o difiere > 5 %. Media: difiere 1–5 %, no evaluable o valor de IA no verificado. Baja: faltan datos | Reglas fijas |
| 5. Informe técnico | Qué revisar, por qué, en qué página y qué acción tomar. Descargable en Markdown | **IA (Claude)**; respaldo por reglas |

Con el periodo, la masa y el amortiguamiento extraídos, calcula además la respuesta del edificio (modelo de un grado de libertad) ante **94 registros reales del IGP**: 64 del sismo de Sullana del 30-07-2021 y 30 canales históricos. Se ve en un mapa 3D de Piura con simulación animada.

**Impacto esperado.**
- Pasar de horas de lectura a una lista priorizada de observaciones con página. El revisor dedica su tiempo a decidir, no a buscar.
- Detectar errores aritméticos y de límites normativos que pasan inadvertidos en una lectura manual.
- Explicar el riesgo en lenguaje simple a vecinos y autoridades: la pantalla «IA Piura» separa recomendaciones técnicas y ciudadanas.

**Lo que NO hace.** No predice sismos. No reemplaza la evaluación ni la firma del profesional responsable. No certifica expedientes. No emite alertas en vivo. No calcula daño ni colapso. Todo esto se muestra en la interfaz.

## 2. Cómo probar

### Opción rápida (5 minutos, sin credenciales)

1. Arranca backend y frontend (abajo).
2. Abre http://localhost:5173. La primera pestaña es **Revisión IA**.
3. Pulsa **«VIV-03 · con errores de prueba»**. Es un expediente sintético de 2 páginas con 3 errores intencionales. Resultado esperado:
   - 14 valores extraídos con página y 6 comprobaciones matemáticas.
   - **3 hallazgos de prioridad alta:** cortante basal 650 kN declarado frente a 516,8 kN calculado (20,5 %); periodo 0,62 s frente a 0,568 s calculado con M y K (8,3 %); deriva del piso 3 de 0,0075, que supera el límite de 0,007.
   - Un informe con qué revisar, por qué, dónde y qué hacer, más el botón «Descargar (.md)».
4. Pulsa **«VIV-02 · expediente coherente»**: 13 comprobaciones que cumplen y 0 hallazgos.
5. Sube tu propio PDF con **«Elegir archivos» → «Revisar expediente»**. Puedes probar con `SEISMOLAB_backend_v1/demo/revision/VIV-03_Memoria_con_observaciones.pdf`.
6. Desde el informe, **«Ver la simulación de este edificio»** lleva el modelo extraído a la simulación con un registro real.

Sin credenciales de IA, el flujo funciona completo con el lector determinista y el informe por reglas, y la interfaz lo indica («Extracción: IA no disponible»). Con credenciales, la IA extrae también lo que el lector no reconoce (tablas, formatos libres) y redacta el informe.

### Ejecución local

**Backend (terminal 1)**, Python 3.13 o superior:

```powershell
cd SEISMOLAB_backend_v1
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:PYTHONUTF8 = "1"            # Windows: lee bien las tildes de data/*.json

# Para activar la IA (opcional), en esta misma terminal:
#   ant auth login                       # inicio de sesión en el navegador (recomendado)
#   $env:ANTHROPIC_API_KEY = "..."       # o una clave de API, solo en la terminal; nunca en el repo

.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Linux/macOS: `source .venv/bin/activate`, `export PYTHONUTF8=1` y el mismo `uvicorn`. Compruébalo en http://127.0.0.1:8000/health. Pruebas: `python -m unittest -v test_backend` (15 pruebas).

**Frontend (terminal 2)**, Node 20 o superior:

```powershell
cd frontend
npm install
copy .env.example .env           # VITE_API_URL=http://127.0.0.1:8000
npm run dev                      # http://localhost:5173
```

Si el backend no responde en 4 s, la interfaz ofrece «Continuar con datos de demostración»: respuestas capturadas del backend real, con la etiqueta «DATOS DE DEMOSTRACIÓN». La revisión de expedientes y la IA **no** se simulan en ese modo.

### Despliegue en Render

El archivo `render.yaml` crea los dos servicios en un solo paso.

1. Sube esta carpeta a un repositorio de GitHub. El `.gitignore` excluye `node_modules`, `.venv`, `dist` y `.env`.
2. En Render: **New → Blueprint** y elige el repositorio. Se crean:
   - `seismolab-api`: Python, `uvicorn main:app --host 0.0.0.0 --port $PORT`, chequeo en `/health`.
   - `seismolab-web`: sitio estático con `npm ci && npm run build`, publica `frontend/dist`.
3. Render pide las variables marcadas `sync: false`:
   - `VITE_API_URL` (en `seismolab-web`): la URL de `seismolab-api`, p. ej. `https://seismolab-api.onrender.com`, **sin barra final**.
   - `SEISMOLAB_CORS` (en `seismolab-api`): la URL de `seismolab-web`, p. ej. `https://seismolab-web.onrender.com`.
   - `ANTHROPIC_API_KEY` (opcional): activa la IA. Queda como secreto en Render, nunca en el repositorio. Sin ella, todo funciona con el lector determinista y el informe por reglas.
4. Si Render asigna otra URL (con sufijo), corrige esas dos variables. Luego **Manual Deploy** en `seismolab-web`: `VITE_API_URL` se fija al compilar.

**Al ser público:**
- `SEISMOLAB_AI_DAILY_LIMIT` (30 por defecto) limita los usos diarios de IA de todo el servidor, para que nadie agote tu crédito. Al llegar al tope, la revisión sigue sin IA y lo avisa.
- Cada PDF admite como máximo 1000 páginas (`SEISMOLAB_MAX_PAGES`).
- El plan gratuito duerme tras 15 min sin uso y tarda alrededor de un minuto en despertar. La interfaz muestra «Reintentando automáticamente…» y se conecta sola. Abre el enlace un minuto antes de presentar.
- No hay usuarios ni contraseñas: comparte el enlace solo con el jurado y usa únicamente los expedientes sintéticos o documentos autorizados.

### Pantallas y endpoints

| Pantalla | Endpoint | Contenido |
|---|---|---|
| **Revisión IA** (principal) | `POST /review`, `POST /review/demo` | Flujo de 5 pasos: carga, extracción con evidencia, evaluación, hallazgos priorizados, informe |
| Monitoreo | `GET /health`, `GET /records`, `POST /analyze` | Mapa 3D de Piura, 94 registros IGP, indicadores y resumen «En palabras simples» |
| Detalle | `POST /analyze` | Acelerograma, desplazamiento, espectro, línea de tiempo y limitaciones |
| Simulación | `POST /analyze` | Cambia periodo, masa y amortiguamiento; reproduce la respuesta |
| IA Piura | `POST /ai/recomendaciones` | Recomendaciones para ingenieros y municipio, y para vecinos |
| Documentos | `POST /documents/analyze`, `POST /demo` | Lector original del backend 1.0 |

## 3. Uso de IA

### IA dentro de la solución

| Dónde | Modelo | Qué hace | Qué recibe |
|---|---|---|---|
| Paso 2 · Extracción | Claude Opus 5.5 (`claude-opus-5-5`, Anthropic) | Lee el PDF (texto y tablas) y devuelve cada valor y límite con archivo, página y texto literal, en JSON validado contra un esquema | El documento: el PDF completo hasta 100 páginas; por encima, el texto de las páginas |
| Paso 5 · Informe | Claude Opus 5.5 | Redacta qué revisar, por qué, dónde y qué acción, **solo** sobre los hallazgos ya calculados | Hallazgos y evaluaciones (cifras), no el documento |
| IA Piura | Claude Opus 5.5 | Recomendaciones técnicas y ciudadanas para Piura | Cifras calculadas y contexto geotécnico de Piura; no documentos |

**Cómo se controla la IA (no se confía a ciegas):**
1. **Verificación literal:** un valor de la IA solo entra a los cálculos si su texto citado aparece en la página indicada y contiene los mismos dígitos. Si no, se marca «No verificado» y se convierte en un hallazgo de prioridad media.
2. **La IA no calcula ni prioriza.** Las fórmulas, tolerancias y prioridades son código determinista y auditable (`review.py`).
3. **Informe atado a los hallazgos.** Si la IA omite o inventa un hallazgo, su informe se descarta y se usa el de reglas.
4. **Respaldo sin IA.** Sin credenciales, o ante un error o rechazo de la IA, el flujo sigue con el lector determinista y la interfaz lo muestra.
5. **Transparencia.** Cada valor indica su fuente (Lector o IA). El informe indica si lo redactó la IA o las reglas. Desactivar «Usar IA» evita enviar el documento fuera de la máquina.

### IA usada para construir el proyecto

- **Claude Code** (Anthropic) asistió en el código del frontend (React/TypeScript), los módulos `review.py` y `ai.py`, las pruebas end-to-end con Playwright y esta documentación. El equipo revisó y probó el resultado.
- [COMPLETAR: otras herramientas de IA usadas por el equipo, si las hubo].

## 4. Viabilidad

**Coste estimado de la IA por revisión** (tarifa de Claude Opus 5.5: USD 4 por millón de tokens de entrada y USD 20 por millón de salida). *Son estimaciones, no mediciones:*

| Expediente | Entrada aprox. | Salida aprox. | Coste estimado |
|---|---|---|---|
| Memoria de 10–20 páginas | 20–60 mil tokens | 5–15 mil tokens | USD 0,20–0,50 |
| Expediente de ~800 páginas (solo texto, tope de 600 mil caracteres) | ~150 mil tokens | 10–30 mil tokens | USD 0,80–1,20 |

Sin IA, el coste marginal es cero: corre en una laptop.

**Operación.** Backend FastAPI y frontend estático. Corre en local o en un servidor de la municipalidad. El lector determinista, los cálculos y las simulaciones no requieren Internet.

**Límites actuales (declarados):**
- PDF con texto: sin OCR para páginas escaneadas, que se avisan.
- Máximo 5 archivos, 8 MiB cada uno, 24 MiB por solicitud.
- La evaluación cubre las comprobaciones listadas en el paso 3. No revisa diseño de elementos (acero, secciones), cimentaciones ni planos gráficos.
- La respuesta sísmica es elástica, de un grado de libertad: sirve de referencia, no da derivas por piso ni daño.
- Servicio local, sin autenticación: no exponer a Internet sin añadir control de acceso.

**Para un piloto con la municipalidad de Piura:**
1. Validar con 10–20 expedientes reales **anonimizados y autorizados**, comparando con la revisión de un ingeniero.
2. Agregar OCR y lectura de salidas ETABS/SAP en formato nativo.
3. Desplegar con autenticación y registro de auditoría.

## 5. Componentes y licencias

| Componente | Uso | Licencia |
|---|---|---|
| React, Vite, Tailwind CSS, Framer Motion, Zustand, TanStack Query, zod, Recharts | Interfaz | MIT |
| lucide-react | Íconos | ISC |
| MapLibre GL JS | Mapa 3D | BSD-3-Clause |
| Inter, JetBrains Mono | Tipografías | SIL OFL 1.1 |
| FastAPI, Pydantic, Uvicorn | API | MIT / BSD-3-Clause |
| NumPy, SciPy, pypdf | Cálculo y lectura de PDF | BSD-3-Clause |
| shapely | Geometría (backend 1.0) | BSD-3-Clause |
| anthropic (SDK de Python) | Llamadas a Claude | MIT |
| Datos de mapa: OpenStreetMap vía OpenFreeMap | Teselas y edificios 3D | ODbL (© colaboradores de OpenStreetMap) |
| Acelerogramas IGP (ACELDAT / archivo histórico) | Registros sísmicos | Datos públicos del Instituto Geofísico del Perú. [CONFIRMAR condiciones de uso y cita] |
| Claude Opus 5.5 (Anthropic) | Servicio de IA (API de pago) | Términos comerciales de Anthropic |

**Código previo.** `SEISMOLAB_backend_v1` (motor SDOF, lector `reader.py`, datos IGP, 15 pruebas) [CONFIRMAR: indicar si existía antes del 5 de diciembre de 2026 y quién lo escribió]. Durante la ConstruThon se añadieron:
- el frontend completo;
- `review.py` (flujo de 5 pasos) y los endpoints `/review` y `/review/demo`;
- `ai.py` y `/ai/recomendaciones`;
- el caso sintético VIV-03.

### Datos y validación

| Dato o métrica | Estado en este repositorio |
|---|---|
| IGP: 64 registros del sismo de Sullana 2021 + 30 canales históricos | ✅ Incluidos (`data/`), servidos por `/records` |
| VIV-02 (5 documentos sintéticos) y VIV-03 (2 páginas, 3 errores intencionales) | ✅ Incluidos y reproducibles con `/review/demo` |
| 15 pruebas del backend | ✅ `python -m unittest test_backend`: 15/15 |
| Flujo de revisión con IA | ✅ Probado con respuestas simuladas de la API. ⏳ Pendiente: ejecución con credenciales reales |
| Residencial Capri (32 p., 20 pisos, 4 sótanos, comparado con ETABS) | ⏳ [COMPLETAR evidencia]: no está en el repo |
| I.E. 966 Piura (796 p.) y CISMID Comas (1 p.) | ⏳ [COMPLETAR evidencia]: no está en el repo |
| Benchmark de 48 anotaciones de referencia | ⏳ [COMPLETAR evidencia]: no está en el repo |
| Métricas v1.4: 100 % recuperación (48/48), 58/58 pruebas, 99,76 % de cobertura de texto (827/829 p.), 796 p. en 7,513 s | ⏳ [COMPLETAR]: corresponden a una versión v1.4 cuyo código y registros no están en este repositorio. Adjuntar el script y la salida, o retirar la cifra |

> Los expedientes reales de profesionales (Capri, I.E. 966, CISMID) **no deben subirse al repositorio** salvo que sean públicos o se cuente con autorización escrita (art. 2.7). Se puede publicar solo el benchmark (valor esperado, página) y el script de evaluación.

## 6. Equipo

| Integrante | Rol | Contacto |
|---|---|---|
| [COMPLETAR] | [COMPLETAR] | [COMPLETAR] |
| [COMPLETAR] | [COMPLETAR] | [COMPLETAR] |

Miembro AECODE: [COMPLETAR]

## 7. Demo

- **Video (hasta 3 min):** [COMPLETAR enlace]
- **Guion sugerido:**
  - 0:00–0:20: el problema en Piura.
  - 0:20–1:40: «Revisión IA» con VIV-03. Recorrer los 5 pasos y mostrar el informe con página y acción.
  - 1:40–2:20: «Ver la simulación de este edificio» con el registro de Sullana 2021.
  - 2:20–2:50: «IA Piura», pestaña para vecinos.
  - 2:50–3:00: límites y «decide el profesional».
- **Enlace de prueba:** [COMPLETAR con la URL de Render]

---

<details>
<summary>Estructura del repositorio</summary>

```
SEISMOLAB_backend_v1/
  main.py            API FastAPI (endpoints originales + /review, /review/demo, /ai/recomendaciones)
  review.py          flujo de revisión en 5 pasos (extracción, evaluación, priorización, informe)
  ai.py              recomendaciones con IA para Piura
  engine.py reader.py ...  motor SDOF y lector del backend 1.0
  data/              registros IGP y contexto geotécnico de Piura
  demo/input/        expediente sintético VIV-02
  demo/revision/     expediente sintético VIV-03 (con errores intencionales)
frontend/src/
  api/               cliente tipado, esquemas zod, hooks
  features/revision/ flujo principal (5 pasos)
  features/          monitoreo (mapa 3D), evento, simulación, ia, documentos, alerta
  design/tokens.ts   colores, vidrio, movimiento, cámara
  mocks/             respuestas capturadas del backend real (modo demostración)
```

Accesibilidad: navegación por teclado, foco visible, `aria-label` en controles, color siempre con ícono y texto, y `prefers-reduced-motion` respetado.
</details>
