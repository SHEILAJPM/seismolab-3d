"""Deterministic reader for supported text PDF labels and structured CSV. Never uses reference answers."""
import csv, io, math, re, unicodedata
from pypdf import PdfReader
import numpy as np
from scipy.linalg import eigh

NUM=r'[-+]?(?:\d{1,3}(?:[ \u00a0]\d{3})+|\d+)(?:[.,]\d+)?(?:[eE][-+]?\d+)?'
FIELDS={
 'period_s':(r'Periodo fundamental T1','s'),
 'effective_mass_kg':(r'Masa modal efectiva M1','kg'),
 'stiffness_N_m':(r'Rigidez equivalente K1','N/m'),
 'damping_ratio':(r'Amortiguamiento modal','%'),
 'damping_N_s_m':(r'Amortiguamiento equivalente C1','N·s/m'),
 'story_mass_1':(r'Masa nivel 1','kg'), 'story_mass_2':(r'Masa nivel 2','kg'),
 'story_k_1':(r'Rigidez entre base y nivel 1','N/m'), 'story_k_2':(r'Rigidez entre niveles 1 y 2','N/m'),
 'soil_vs30_m_s':(r'Vs30 supuesto','m/s'),
 'concrete_fc_MPa':(r'Resistencia a compresión del concreto f[’\']c','MPa'),
 'steel_fy_MPa':(r'Fluencia nominal del acero fy','MPa'),
 'concrete_E_MPa':(r'Módulo elástico del concreto Ec','MPa'),
 'steel_E_MPa':(r'Módulo elástico del acero Es','MPa'),
}
CSV_FIELDS={'period_mode_1':('period_s','s'),'effective_mass_mode_1':('effective_mass_kg','kg'),'stiffness':('stiffness_N_m','N/m'),'damping_ratio':('damping_ratio','ratio'),'damping_coefficient':('damping_N_s_m','N*s/m'),'mass_story_1':('story_mass_1','kg'),'mass_story_2':('story_mass_2','kg'),'story_k_1':('story_k_1','N/m'),'story_k_2':('story_k_2','N/m'),'number_of_stories':('number_of_stories','-'),'story_height':('story_height_m','m')}

def number(s):
 v=float(s.replace(' ','').replace('\u00a0','').replace(',','.'))
 if not math.isfinite(v):raise ValueError('Valor no finito')
 return v

def extract(files):
 values={}; evidence={}; notes=[]; synthetic=False; case_ids=set()
 def add(k,v,source,where,raw):
  if not math.isfinite(v) or v<0 or (v==0 and k!='damping_ratio' and k!='damping_N_s_m'):
   raise ValueError(f'Valor inválido: {k}')
  if k in values and not math.isclose(values[k],v,rel_tol=1e-6,abs_tol=1e-8):
   raise ValueError(f'Conflicto de documentos: {k}: {values[k]} vs {v}; revisar unidades y origen')
  values[k]=v if k not in values else values[k]
  evidence.setdefault(k,[]).append({'file':source,'location':where,'raw':raw,'value_si':v})
 for name,raw in files:
  if name.lower().endswith('.pdf'):
   p=PdfReader(io.BytesIO(raw),strict=False)
   if p.is_encrypted or len(p.pages)>80:raise ValueError('PDF cifrado o supera 80 páginas')
   for i,page in enumerate(p.pages,1):
    t=unicodedata.normalize('NFC',page.extract_text() or '')
    if not t.strip():notes.append(f'{name} p.{i}: sin texto extraíble; no OCR');continue
    synthetic |= 'SINTÉTICO' in t.upper()
    case_ids.update(re.findall(r'EXPEDIENTE DEMO\s*/\s*(VIV-\d+)',t))
    for k,(label,unit) in FIELDS.items():
     pattern=r'^\s*'+label+r'\s+('+NUM+r')\s*'+re.escape(unit)+r'\s*$'
     for m in re.finditer(pattern,t,re.M):
      v=number(m.group(1));add(k,v/100 if unit=='%' else v,name,f'página {i}',m.group(0).strip())
    if 'Plano estructural esquemático' in t:
     m=re.search(r'planta rectangular\s+('+NUM+r')\s*×\s*('+NUM+r')\s*m',t)
     if m:add('plan_width_m',number(m.group(1)),name,f'página {i}',m.group(0));add('plan_length_m',number(m.group(2)),name,f'página {i}',m.group(0))
     m=re.search(r'Área\s+por piso:\s*('+NUM+r')\s*m²',t)
     if m:add('floor_area_m2',number(m.group(1)),name,f'página {i}',m.group(0))
  elif name.lower().endswith('.csv'):
   rows=csv.DictReader(io.StringIO(raw.decode('utf-8-sig')))
   if not {'variable','valor','unidad'}.issubset(rows.fieldnames or []):raise ValueError('CSV no compatible: requiere variable,valor,unidad')
   for i,r in enumerate(rows,2):
    synthetic |= r.get('origen','').lower()=='synthetic'
    if r['variable'] not in CSV_FIELDS:continue
    k,unit=CSV_FIELDS[r['variable']]
    if r['unidad']!=unit:raise ValueError(f'Unidad incorrecta en fila {i}: {k}, se esperaba {unit}')
    add(k,number(r['valor']),name,f'fila {i}',f"{r['variable']}={r['valor']} {unit}")
  else:raise ValueError('Formato no soportado: solo PDF con texto y CSV compatible')
 if len(case_ids)>1:raise ValueError('Se detectaron expedientes distintos')
 # The demonstration uses two floors. Derive first modal equivalent from floor masses and stiffnesses independently.
 floor_keys=['story_mass_1','story_mass_2','story_k_1','story_k_2']
 modal=None
 if all(k in values for k in floor_keys) and values.get('number_of_stories',2)==2:
  m1,m2,k1,k2=[values[k] for k in floor_keys]
  M=np.diag([m1,m2]); K=np.array([[k1+k2,-k2],[-k2,k2]])
  eig,vec=eigh(K,M); w=float(np.sqrt(eig[0])); phi=vec[:,0]; one=np.ones(2); eff=float((phi@M@one)**2/(phi@M@phi));modal={'period_s':2*math.pi/w,'effective_mass_kg':eff,'stiffness_N_m':eff*w*w}
  for k,v in modal.items():add(k,v,'cálculo modal','primer modo de M y K','eigh(K,M)')
  modal.update({'mode_mass_fraction':eff/(m1+m2),'mode_shape_roof_normalized':(phi/phi[-1]).tolist()})
 required=['period_s','effective_mass_kg','damping_ratio']
 if 'period_s' not in values and {'effective_mass_kg','stiffness_N_m'}<=values.keys():add('period_s',2*math.pi*math.sqrt(values['effective_mass_kg']/values['stiffness_N_m']),'derivado','T=2π√(m/k)','')
 missing=[k for k in required if k not in values]
 if missing:raise ValueError('Faltan parámetros obligatorios: '+', '.join(missing))
 T,m,z=[values[k] for k in required]
 if not .1<=T<=5 or not 0<=z<=.3 or not 0<m<=1e10:raise ValueError('Parámetros fuera de dominio SDOF')
 k=m*(2*math.pi/T)**2; c=2*z*math.sqrt(k*m)
 add('stiffness_N_m',k,'derivado','k=m(2π/T)²','');add('damping_N_s_m',c,'derivado','c=2ζ√(km)','')
 return {'case_id':next(iter(case_ids),None),'synthetic':synthetic,'model':{k:values[k] for k in ['period_s','effective_mass_kg','stiffness_N_m','damping_ratio','damping_N_s_m']},'extracted':values,'evidence':evidence,'modal_check':modal,'notes':notes,'requires_review':True}
