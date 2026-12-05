"""SEISMOLAB observation and elastic SDOF engine (SI internally). No predictive claims."""
from pathlib import Path
import argparse, csv, hashlib, io, json, math, re, zipfile
from datetime import datetime, timezone
import numpy as np
from scipy.integrate import cumulative_trapezoid
from scipy.linalg import expm
from scipy.signal import detrend, lsim
from shapely.geometry import shape, Point
G=9.80665
COMP=('Z','N','E')
ZIPS=('01_Catalogos_sismicos.zip','02_Acelerogramas.zip','04_Geotecnia.zip','16_Datos_procesados.zip')
def digest(b): return hashlib.sha256(b).hexdigest()
def readcsv(b): return list(csv.DictReader(io.StringIO(b.decode('utf-8-sig'))))
def audit(root):
    inv={r['ruta_relativa']:r for r in readcsv((root/'inventario_maestro.csv').read_bytes())}; files={}; hashes=[]
    for name in ZIPS:
        with zipfile.ZipFile(root/name) as z:
            if z.testzip() is not None: raise ValueError('ZIP CRC invalid: '+name)
            for f in z.namelist():
                if f.endswith('/'): continue
                b=z.read(f); meta=inv.get(f)
                if not meta or digest(b)!=meta['sha256'] or len(b)!=int(meta['tamano_bytes']): raise ValueError('Integrity failure '+f)
                if f in files: raise ValueError('Duplicate '+f)
                files[f]=b; hashes.append({'file':f,'sha256':digest(b),'bytes':len(b)})
    return files,hashes,len(inv)
def number(v):
    try:
        n=float(v);return n if math.isfinite(n) else None
    except (ValueError,TypeError): return None
def read_catalog(b,source):
    j=json.loads(b); out=[]; bad=0
    for f in j['features']:
        p=f['properties']; xy=f['geometry']['coordinates']; lon,lat=map(number,xy[:2]);
        if lon is None or lat is None or not -180<=lon<=180 or not -90<=lat<=90: bad+=1;continue
        if source=='USGS':
            mags={str(p.get('magType') or 'sin escala'):number(p.get('mag'))}; depth=number(xy[2]); date=datetime.fromtimestamp(p['time']/1000,timezone.utc).isoformat() if p.get('time') is not None else None;label=p.get('place')
        else:
            mags=({'Mw':number(p.get('magnitudmw')),'Ms':number(p.get('magnitudms')),'mb':number(p.get('magnitudmb'))} if source=='IGP histórico' else {'escala no indicada':number(p.get('magnitud'))}); depth=number(p.get('profundidad'));date=p.get('fecha_utc');label=p.get('epicentro')
            if date:
                try: date=datetime.strptime(date,'%d/%m/%Y').date().isoformat()
                except ValueError: pass
            if depth==0: depth=None # zero ambiguous in legacy source; raw field retained
        mags={k:v for k,v in mags.items() if v is not None and v>0}
        out.append({'id':str(f['id']),'source':source,'lon':lon,'lat':lat,'date':date,'depth_km':depth,'magnitudes':mags,'label':label,'original_depth':p.get('profundidad') if source!='USGS' else xy[2],'original_time':p.get('hora_utc') if source!='USGS' else p.get('time')})
    return out,bad
def header(h,k):
    m=re.search(r'^'+re.escape(k)+r'\s*:\s*([^\r\n]+)',h,re.M)
    if not m: raise ValueError('Missing '+k)
    return m[1].strip()
def parse_station(b):
    t=b.decode('utf-8-sig',errors='strict')
    h,data=re.split(r'^\s*Z\s+N\s+E\s*$',t,maxsplit=1,flags=re.M)
    a=np.loadtxt(io.StringIO(data),ndmin=2); n=int(header(h,'NUMERO DE MUESTRAS')); fs=float(header(h,'MUESTREO').split()[0]); unit=header(h,'UNIDADES')
    if unit!='cm/s2' or not math.isfinite(fs) or fs<=0 or n<2 or a.shape!=(n,3) or not np.isfinite(a).all(): raise ValueError('Invalid record')
    st=h.split('2. SISMO')[0]; pga=np.array([float(x) for x in header(h,'PGA').split()]);
    if pga.shape!=(3,) or not np.isfinite(pga).all(): raise ValueError('Invalid PGA')
    m={'code':header(st,'CODIGO'),'name':header(st,'NOMBRE'),'lat':float(header(st,'LATITUD')),'lon':float(header(st,'LONGITUD')),'sample_rate_hz':fs,'samples':n,'start_utc':header(h,'TIEMPO DE INICIO'),'baseline_source':header(h,'CORRECCION POR LINEA BASE'),'pga_header_cm_s2':pga.tolist(),'event_id':'IGP:20210445','role':'holdout_candidate_observations_only'}
    if not -90<=m['lat']<=90 or not -180<=m['lon']<=180: raise ValueError('Invalid coordinates')
    return m,a/100

def signal_metrics(a,fs):
    a=np.asarray(a,float)
    if a.ndim!=1 or len(a)<2 or not np.isfinite(a).all() or not math.isfinite(fs) or fs<=0: raise ValueError('Invalid signal')
    dt=1/fs; v=cumulative_trapezoid(a,dx=dt,initial=0); energy=cumulative_trapezoid(a*a,dx=dt,initial=0)
    if energy[-1]>0:
        t=np.arange(len(a))*dt; d=float(np.interp(.95*energy[-1],energy,t)-np.interp(.05*energy[-1],energy,t))
    else: d=None
    return {'pga_cm_s2':float(np.abs(a).max()*100),'pga_g':float(np.abs(a).max()/G),'pgv_integrated_cm_s_provisional':float(np.abs(v).max()*100),'terminal_velocity_cm_s':float(v[-1]*100),'arias_intensity_m_s':float(np.pi/(2*G)*energy[-1]),'duration_5_95_s':d,'record_duration_s':(len(a)-1)*dt}

def sdof(a,fs,T,zeta):
    """Exact state propagation at samples for piecewise-linear input; zero initial relative state."""
    a=np.asarray(a,float)
    if a.ndim!=1 or len(a)<2 or not np.isfinite(a).all() or not all(map(math.isfinite,[fs,T,zeta])) or fs<=0 or not .1<=T<=5 or not 0<=zeta<=.3: raise ValueError('Outside supported SDOF domain')
    if fs*T<10: raise ValueError('Fewer than ten samples per natural period')
    w=2*np.pi/T; dt=1/fs
    A=np.array([[0,1,0,0],[-w*w,-2*zeta*w,-1,0],[0,0,0,1],[0,0,0,0]],float); E=expm(A*dt)
    x=np.zeros((len(a),2)); slopes=np.diff(a)/dt
    for i in range(len(a)-1): x[i+1]=E[:2,:2]@x[i]+E[:2,2]*a[i]+E[:2,3]*slopes[i]
    u=x[:,0]; v=x[:,1]; aa=-w*w*u-2*zeta*w*v
    return {'period_s':T,'damping_ratio':zeta,'sd_cm':float(np.abs(u).max()*100),'psa_g':float(w*w*np.abs(u).max()/G),'sa_absolute_g':float(np.abs(aa).max()/G),'relative_displacement_cm':u*100}
def reference_sdof(a,fs,T,zeta):
    w=2*np.pi/T; t=np.arange(len(a))/fs
    _,u,_=lsim(([[0,1],[-w*w,-2*zeta*w]],[[0],[-1]],[[1,0]],[[0]]),a,t,interp=True)
    return np.asarray(u)*100

def context_at(lon,lat,layers):
    if not all(map(math.isfinite,[lon,lat])) or not -180<=lon<=180 or not -90<=lat<=90: raise ValueError('Invalid point')
    p=Point(lon,lat); result={}
    for name,fc in layers.items():
        hits=[]
        for f in fc['features']:
            g=shape(f['geometry']);
            if not g.is_valid: continue
            if g.covers(p): hits.append(f['properties'])
        result[name]={'status':'multiple_matches' if len(hits)>1 else 'observed_context' if hits else 'no_coverage','matches':hits}
    return result

def compact_json(path,data): path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf-8')
def build(root,out):
    files,hashes,total=audit(root); out.mkdir(parents=True,exist_ok=True); (out/'signals').mkdir(exist_ok=True)
    cats=[]; count={}; excluded={}
    for basename,src in [('igp_historico_1471_1959.geojson','IGP histórico'),('igp_instrumental_catalogo.geojson','IGP instrumental'),('usgs_peru_bbox_m4_5_1900_2026.geojson','USGS')]:
        path='01_Catalogos_sismicos/'+basename; rows,bad=read_catalog(files[path],src); cats+=rows; count[src]=len(rows);excluded[src]=bad
    layers={};invalid={}
    for name in ['zonificacion_sismica_piura','suelos_piura','capacidad_portante_piura']:
        j=json.loads(files['04_Geotecnia/IGP_Piura/'+name+'.geojson']); invalid[name]=sum(not shape(f['geometry']).is_valid for f in j['features']);layers[name]=j
    compact_json(out/'geotech.json',layers);compact_json(out/'catalog.json',cats)
    stations=[]; discrepancies=[]; refs=[]; samples=0
    for path,b in sorted(files.items()):
        if not path.startswith('02_Acelerogramas/IGP_ACELDAT_') or not path.endswith('.txt'):continue
        meta,a=parse_station(b); samples+=len(a); metrics={c:signal_metrics(a[:,i],meta['sample_rate_hz']) for i,c in enumerate(COMP)}
        rec=[metrics[c]['pga_cm_s2'] for c in COMP]; diff=np.abs(np.array(rec)-np.array(meta['pga_header_cm_s2']));meta['pga_recomputed_cm_s2']=rec;meta['pga_max_abs_diff_cm_s2']=float(diff.max());meta['discrepancy_gt_0_01']=bool(diff.max()>.01);meta['metrics']=metrics;meta['sha256']=digest(b);meta['source_file']=path;meta['site_context']=context_at(meta['lon'],meta['lat'],layers)
        key=Path(path).stem;meta['signal_file']='signals/'+key+'.json';compact_json(out/meta['signal_file'],{'metadata':meta,'accel_m_s2':a.tolist()});stations.append(meta);discrepancies.append(float(diff.max()))
    # Historical records used only for development; metadata rows with nonnumeric code ignored explicitly.
    hist=readcsv(files['16_Datos_procesados/igp_sismos_historicos_catalogo.csv']); wide=readcsv(files['16_Datos_procesados/igp_sismos_historicos_acelerogramas_wide.csv']);histrows=[]
    time=np.array([float(r['time_s']) for r in wide]);fs=1/float(np.median(np.diff(time)))
    if not np.allclose(np.diff(time),1/fs,rtol=0,atol=1e-8):raise ValueError('Historical dt irregular')
    for row in hist:
        code=number(row['record_code']);
        if code is None:continue
        key=f'accel_{int(code)}_cm_seg2'; vals=[number(r.get(key)) for r in wide]; good=[i for i,x in enumerate(vals) if x is not None]
        if not good: continue
        end=good[-1]+1
        if len(good)!=end: raise ValueError('Internal missing sample: '+key)
        a=np.asarray(vals[:end],float)/100; m=signal_metrics(a,fs); path='signals/historical_'+str(int(code))+'.json'; h={'code':str(int(code)),'name':row['record_label'] or 'Registro histórico','date':row['date_source_excel_serial_converted'],'component':row['component_type'],'sample_rate_hz':round(fs,8),'samples':len(a),'declared_samples':number(row['sample_count_source']),'pga_source_signed_cm_s2':number(row['pga_source']),'role':'development_only','signal_file':path,'metrics':m}; histrows.append(h);compact_json(out/path,{'metadata':h,'accel_m_s2':a.tolist()})
    compact_json(out/'stations.json',stations);compact_json(out/'historical_signals.json',histrows)
    result={'version':'0.2.1','inventory_total':total,'verified_files':len(hashes),'archive_crc_failures':0,'sha256_mismatches':0,'catalog_counts':count,'catalog_excluded_invalid_coords':excluded,'catalog_records_not_unique_events':len(cats),'stations':len(stations),'station_sample_rates':{str(int(f)):sum(s['sample_rate_hz']==f for s in stations) for f in sorted(set(s['sample_rate_hz'] for s in stations))},'triaxial_rows':samples,'station_pga_discrepancies_gt_0_01_cm_s2':sum(s['discrepancy_gt_0_01'] for s in stations),'max_pga_discrepancy_cm_s2':max(discrepancies),'historic_channels':len(histrows),'historic_sample_count_mismatch':sum(r['declared_samples']!=r['samples'] for r in histrows),'geotech_feature_counts':{k:len(v['features']) for k,v in layers.items()},'invalid_geometries':invalid,'holdout_status':'reserved; descriptive processing only; no model trained or fitted','warnings':['PGV provisional by direct integration of supplied acceleration; inspect drift and official corrections.','Catalog sources overlap; not deduplicated; magnitudes remain scale-specific.','No Vs30, no verified fragility, no damage prediction.','Geotechnical context only; not site certification.']}
    compact_json(out/'audit.json',result);compact_json(out/'verified_hashes.json',hashes);return result

def main():
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest='cmd',required=True);b=sub.add_parser('build');b.add_argument('--input',type=Path,required=True);b.add_argument('--output',type=Path,required=True);s=sub.add_parser('response');s.add_argument('file',type=Path);s.add_argument('--channel',choices=COMP,default='N');s.add_argument('--period',type=float,required=True);s.add_argument('--damping',type=float,default=.05)
    args=p.parse_args()
    if args.cmd=='build': print(json.dumps(build(args.input,args.output),ensure_ascii=False,indent=2))
    else:
        d=json.loads(args.file.read_text());a=np.asarray(d['accel_m_s2']);a=a[:,COMP.index(args.channel)] if a.ndim==2 else a;fs=d['metadata']['sample_rate_hz'];res=sdof(a,fs,args.period,args.damping);res.pop('relative_displacement_cm');print(json.dumps(res,indent=2))
if __name__=='__main__':main()
