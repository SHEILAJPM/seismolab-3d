"""Local REST API for SEISMOLAB. No frontend, no external model service."""
from pathlib import Path
from typing import Literal
import json, math, os
from functools import lru_cache
from fastapi import FastAPI, File, Form, HTTPException, UploadFile, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import numpy as np
from engine import sdof, signal_metrics, G
from reader import extract
ROOT=Path(__file__).resolve().parent; DATA=ROOT/'data'; DEMO=ROOT/'demo'/'input'
app=FastAPI(title='SEISMOLAB Backend',version='1.0.0',description='Análisis elástico SDOF de registros observados. Uso experimental local.')
origins=os.environ.get('SEISMOLAB_CORS','http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000').split(',')
app.add_middleware(CORSMiddleware,allow_origins=origins,allow_methods=['GET','POST'],allow_headers=['Content-Type'])
MAX_FILE=8*1024*1024; MAX_TOTAL=24*1024*1024
@app.middleware('http')
async def request_limit(request:Request,call_next):
 # This is a local-only server. Require Content-Length for request bodies; no chunked upload.
 if request.method=='POST':
  try:n=int(request.headers.get('content-length','-1'))
  except ValueError:n=-1
  if n<0:return JSONResponse({'detail':'Content-Length requerido'},status_code=411)
  if n>MAX_TOTAL:return JSONResponse({'detail':'Solicitud demasiado grande'},status_code=413)
 return await call_next(request)
@lru_cache(maxsize=1)
def records():
 out={}
 for fname,prefix in [('stations.json','SULLANA2021'),('historical_signals.json','HIST')]:
  for r in json.loads((DATA/fname).read_text()):
   id=prefix+':'+Path(r['signal_file']).stem
   if id in out:raise RuntimeError('Registro duplicado')
   out[id]=r
 return out
DEFAULT=next(k for k,r in records().items() if k.startswith('SULLANA2021:') and r['code']=='SULL')
@lru_cache(maxsize=8)
def signal(record_id,channel):
 r=records().get(record_id)
 if r is None:raise ValueError('Registro no encontrado')
 obj=json.loads((DATA/r['signal_file']).read_text()); a=np.asarray(obj['accel_m_s2'],float)
 if a.ndim==2:
  if channel not in ['Z','N','E']:raise ValueError('Canal válido: Z, N, E')
  a=a[:,['Z','N','E'].index(channel)]
 elif channel!='recorded':raise ValueError('Canal histórico: recorded')
 return r,a,float(r['sample_rate_hz'])
class Model(BaseModel):
 period_s:float=Field(ge=.1,le=5,allow_inf_nan=False)
 effective_mass_kg:float=Field(gt=0,le=1e10,allow_inf_nan=False)
 damping_ratio:float=Field(ge=0,le=.3,allow_inf_nan=False)
class Analysis(BaseModel):
 model:Model
 record_id:str=DEFAULT
 channel:Literal['Z','N','E','recorded']='E'
 include_trace:bool=False
 spectrum:bool=True
class DemoOptions(BaseModel):
 record_id:str=DEFAULT
 channel:Literal['Z','N','E','recorded']='E'
 include_trace:bool=False
 spectrum:bool=True

def calculate(q:Analysis):
 r,a,fs=signal(q.record_id,q.channel); T=q.model.period_s; z=q.model.damping_ratio; m=q.model.effective_mass_kg
 res=sdof(a,fs,T,z); trace=res.pop('relative_displacement_cm'); k=m*(2*math.pi/T)**2; c=2*z*math.sqrt(k*m)
 result={'model':{**q.model.model_dump(),'stiffness_N_m':k,'damping_N_s_m':c},'record':{'id':q.record_id,'station':r['code'],'name':r['name'],'channel':q.channel,'samples':len(a),'sample_rate_hz':fs,'role':r['role'],'source_file':r.get('source_file'),'source':'IGP ACELDAT / archivo histórico IGP'},'ground_motion':signal_metrics(a,fs),'response':{**res,'equivalent_base_shear_kN':m*G*res['sa_absolute_g']/1000},'limitations':['Respuesta lineal elástica de un grado de libertad, equivalente modal. No es cálculo de desplazamiento por piso ni daño.','Resultados máximos en instantes muestreados, condiciones iniciales nulas.','PGV por integración directa, provisional por posibles derivas de línea base.','Sullana se usa como excitación observada, no para calibrar parámetros.']}
 if q.spectrum:
  spec=[]
  for t in np.geomspace(max(.1,10/fs),5,24):
   s=sdof(a,fs,float(t),z); spec.append({k:s[k] for k in ['period_s','sd_cm','psa_g','sa_absolute_g']})
  result['spectrum']=spec
 if q.include_trace:
  result['trace']={'time_s':(np.arange(len(a))/fs).tolist(),'ground_acceleration_m_s2':a.tolist(),'relative_displacement_cm':trace.tolist()}
 return result

def analyze_docs(files,opts):
 e=extract(files);q=Analysis(model=Model(**e['model']),**opts.model_dump());return {'extraction':e,'analysis':calculate(q)}

@app.get('/health')
def health():return {'status':'ok','version':app.version,'records':len(records()),'default_record_id':DEFAULT,'local_only':not os.environ.get('RENDER')}
@app.get('/records')
def list_records():
 return [{'id':k,'code':r['code'],'name':r['name'],'sample_rate_hz':r['sample_rate_hz'],'samples':r['samples'],'channels':['Z','N','E'] if k.startswith('SULLANA2021:') else ['recorded'],'role':r['role']} for k,r in records().items()]
@app.post('/analyze')
def analyze(q:Analysis):
 try:return calculate(q)
 except ValueError as e:raise HTTPException(422,str(e)) from e
@app.post('/demo')
def demo(q:DemoOptions=DemoOptions()):
 try:return analyze_docs([(p.name,p.read_bytes()) for p in sorted(DEMO.iterdir()) if p.is_file()],q)
 except ValueError as e:raise HTTPException(422,str(e)) from e
@app.post('/documents/analyze')
def documents_analyze(files:list[UploadFile]=File(...),record_id:str=Form(DEFAULT),channel:Literal['Z','N','E','recorded']=Form('E'),include_trace:bool=Form(False),spectrum:bool=Form(True)):
 if not 1<=len(files)<=5:raise HTTPException(422,'Cargue de uno a cinco documentos PDF/CSV')
 try:
  batch=[]; total=0; names=set()
  for doc in files:
   name=Path(doc.filename or '').name
   if not name or name in names:raise ValueError('Nombre vacío o documento duplicado')
   names.add(name); raw=doc.file.read(MAX_FILE+1);total+=len(raw)
   if len(raw)>MAX_FILE or total>MAX_TOTAL:raise HTTPException(413,'Documentos demasiado grandes')
   if not raw:raise ValueError('Documento vacío')
   batch.append((name,raw))
  return analyze_docs(batch,DemoOptions(record_id=record_id,channel=channel,include_trace=include_trace,spectrum=spectrum))
 except HTTPException:raise
 except (ValueError,UnicodeError) as e:raise HTTPException(422,str(e)) from e
 except Exception as e:
  from pypdf.errors import PdfReadError
  if isinstance(e,PdfReadError):raise HTTPException(422,'PDF inválido o no legible') from e
  raise
 finally:
  for doc in files:doc.file.close()

# ---------- IA (opcional): recomendaciones de apoyo a la decisión con Claude ----------
# El análisis se recalcula aquí con calculate(): la IA solo recibe cifras del propio backend.
from ai import recommend, AIServiceError
import quota
class CaseMeta(BaseModel):
 case_id:str|None=Field(None,max_length=40)
 synthetic:bool|None=None
 origen:str|None=Field(None,max_length=200)
class AIRequest(BaseModel):
 model:Model
 record_id:str=DEFAULT
 channel:Literal['Z','N','E','recorded']='E'
 expediente:CaseMeta|None=None
 consulta:str|None=Field(None,max_length=500)
@app.post('/ai/recomendaciones')
def ai_recommendations(q:AIRequest):
 try:a=calculate(Analysis(model=q.model,record_id=q.record_id,channel=q.channel,include_trace=False,spectrum=True))
 except ValueError as e:raise HTTPException(422,str(e)) from e
 if not quota.take():raise HTTPException(429,quota.MESSAGE)
 meta=q.expediente.model_dump() if q.expediente else None
 try:return recommend(a,records()[q.record_id].get('site_context'),meta,(q.consulta or '').strip() or None)
 except AIServiceError as e:raise HTTPException(e.status,e.detail) from e

# ---------- Flujo principal: revisión de expedientes en 5 pasos (review.py) ----------
from review import review as run_review
def guarded_review(batch,use_ai,response_fn):
 if use_ai and not quota.take():
  r=run_review(batch,False,response_fn)
  for k in ('extraccion','informe'):r['ia'][k]={'usada':False,'estado':'error','mensaje':quota.MESSAGE,'modelo':None}
  r['avisos'].append('IA no usada: '+quota.MESSAGE)
  return r
 return run_review(batch,use_ai,response_fn)
@app.post('/review')
def review_documents(files:list[UploadFile]=File(...),use_ai:bool=Form(True),record_id:str=Form(DEFAULT),channel:Literal['Z','N','E','recorded']=Form('E')):
 if not 1<=len(files)<=5:raise HTTPException(422,'Cargue de uno a cinco documentos PDF/CSV')
 if record_id not in records():raise HTTPException(422,'Registro no encontrado')
 try:
  batch=[];total=0;names=set()
  for doc in files:
   name=Path(doc.filename or '').name
   if not name or name in names:raise ValueError('Nombre vacío o documento duplicado')
   names.add(name);raw=doc.file.read(MAX_FILE+1);total+=len(raw)
   if len(raw)>MAX_FILE or total>MAX_TOTAL:raise HTTPException(413,'Documentos demasiado grandes')
   if not raw:raise ValueError('Documento vacío')
   batch.append((name,raw))
  def response_fn(T,m,z):
   try:a=calculate(Analysis(model=Model(period_s=T,effective_mass_kg=m,damping_ratio=z),record_id=record_id,channel=channel,spectrum=False))
   except (ValueError,Exception) as e:return {'error':str(e)}
   return {'record':a['record'],'ground_motion':a['ground_motion'],'response':a['response'],'limitations':a['limitations']}
  return guarded_review(batch,use_ai,response_fn)
 except HTTPException:raise
 except (ValueError,UnicodeError) as e:raise HTTPException(422,str(e)) from e
 except Exception as e:
  from pypdf.errors import PdfReadError
  if isinstance(e,PdfReadError):raise HTTPException(422,'PDF inválido o no legible') from e
  raise
 finally:
  for doc in files:doc.file.close()

class ReviewDemo(BaseModel):
 caso:Literal['VIV-03','VIV-02']='VIV-03'
 use_ai:bool=True
 record_id:str=DEFAULT
 channel:Literal['Z','N','E','recorded']='E'
@app.post('/review/demo')
def review_demo(q:ReviewDemo):
 """Ejecuta el flujo de revisión sobre un expediente SINTÉTICO del servidor (VIV-03 con observaciones o VIV-02 base)."""
 if q.record_id not in records():raise HTTPException(422,'Registro no encontrado')
 folder=Path(__file__).parent/'demo'/('revision' if q.caso=='VIV-03' else 'input')
 batch=[(p.name,p.read_bytes()) for p in sorted(folder.iterdir()) if p.suffix.lower() in ('.pdf','.csv')]
 def response_fn(T,m,z):
  try:a=calculate(Analysis(model=Model(period_s=T,effective_mass_kg=m,damping_ratio=z),record_id=q.record_id,channel=q.channel,spectrum=False))
  except Exception as e:return {'error':str(e)}
  return {'record':a['record'],'ground_motion':a['ground_motion'],'response':a['response'],'limitations':a['limitations']}
 return guarded_review(batch,q.use_ai,response_fn)
