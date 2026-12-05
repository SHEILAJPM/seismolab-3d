import json, unittest, math, io, csv
from pathlib import Path
from fastapi.testclient import TestClient
import numpy as np
from main import app, DEFAULT, DATA, DEMO, records, signal
from reader import extract
from engine import sdof, reference_sdof
client=TestClient(app)
FILES=[(p.name,p.read_bytes()) for p in sorted(DEMO.iterdir()) if p.is_file()]
REF=json.loads((DEMO.parent/'reference'/'06_Referencia_extraccion.json').read_text())
ANSWER=json.loads((DEMO.parent/'reference'/'07_Resultado_backend.json').read_text())
class BackendTests(unittest.TestCase):
 def test_health_and_inventory(self):
  r=client.get('/health');self.assertEqual(r.status_code,200);self.assertEqual(r.json()['records'],94)
  items=client.get('/records').json();self.assertEqual(len(items),94);self.assertEqual(sum(x['id'].startswith('SULLANA2021:') for x in items),64);self.assertTrue(all((DATA/r['signal_file']).is_file() for r in records().values()))
 def test_extraction_without_reference(self):
  r=extract(FILES);self.assertTrue(r['synthetic']);self.assertEqual(r['case_id'],'VIV-02')
  for k in ['period_s','effective_mass_kg','stiffness_N_m','damping_ratio','damping_N_s_m']:self.assertTrue(math.isclose(r['model'][k],REF[k],rel_tol=1e-6),k)
  self.assertEqual(r['extracted']['floor_area_m2'],48);self.assertEqual(r['extracted']['soil_vs30_m_s'],300);self.assertEqual(r['extracted']['concrete_fc_MPa'],21);self.assertEqual(r['extracted']['steel_fy_MPa'],420);self.assertTrue(r['evidence']['effective_mass_kg']);self.assertAlmostEqual(r['modal_check']['mode_mass_fraction'],.9472135955)
 def test_pdf_only(self):
  r=extract([FILES[0]]);self.assertAlmostEqual(r['model']['period_s'],REF['period_s'],places=7)
 def test_csv_only(self):
  r=extract([FILES[-1]]);self.assertAlmostEqual(r['model']['effective_mass_kg'],REF['effective_mass_kg'],places=6)
 def test_full_demo_matches_reference(self):
  r=client.post('/demo',json={'spectrum':False,'include_trace':True});self.assertEqual(r.status_code,200,r.text[:1000]);v=r.json();a=v['analysis'];self.assertEqual(a['record']['samples'],6514)
  for k in ['sd_cm','psa_g','sa_absolute_g','equivalent_base_shear_kN']:self.assertTrue(math.isclose(a['response'][k],ANSWER[k],rel_tol=1e-6),k)
  self.assertEqual(len(a['trace']['time_s']),6514)
 def test_upload_integration(self):
  r=client.post('/documents/analyze',files=[('files',(name,b,'application/pdf' if name.endswith('.pdf') else 'text/csv')) for name,b in FILES],data={'spectrum':'false'});self.assertEqual(r.status_code,200,r.text[:1000]);self.assertAlmostEqual(r.json()['analysis']['response']['sd_cm'],ANSWER['sd_cm'],places=6)
 def test_input_changes_response(self):
  model={'period_s':.6,'effective_mass_kg':100000,'damping_ratio':.05};p={'model':model,'spectrum':False};r=client.post('/analyze',json=p);self.assertEqual(r.status_code,200);model['damping_ratio']=.15;s=client.post('/analyze',json=p);self.assertEqual(s.status_code,200);self.assertLess(s.json()['response']['sd_cm'],r.json()['response']['sd_cm'])
 def test_missing_parameters(self):
  r=client.post('/documents/analyze',files=[('files',('soil.pdf',FILES[2][1],'application/pdf'))],data={'spectrum':'false'});self.assertEqual(r.status_code,422);self.assertIn('Faltan parámetros',r.json()['detail'])
 def test_conflicting_documents(self):
  name,b=FILES[-1]; changed=b.replace(b'0.508320369231526',b'0.700000000000000');self.assertNotEqual(changed,b)
  r=client.post('/documents/analyze',files=[('files',('memory.pdf',FILES[0][1],'application/pdf')),('files',(name,changed,'text/csv'))],data={'spectrum':'false'});self.assertEqual(r.status_code,422);self.assertIn('Conflicto',r.json()['detail'])
 def test_wrong_unit(self):
  name,b=FILES[-1];changed=b.replace(b'50000,kg',b'50000,t');r=client.post('/documents/analyze',files=[('files',(name,changed,'text/csv'))]);self.assertEqual(r.status_code,422);self.assertIn('Unidad incorrecta',r.json()['detail'])
 def test_invalid_pdf(self):
  r=client.post('/documents/analyze',files=[('files',('bad.pdf',b'not pdf','application/pdf'))]);self.assertEqual(r.status_code,422)
 def test_invalid_record_or_channel(self):
  p={'model':{'period_s':.5,'effective_mass_kg':100000,'damping_ratio':.05},'spectrum':False,'record_id':'missing'};self.assertEqual(client.post('/analyze',json=p).status_code,422)
  p['record_id']=DEFAULT;p['channel']='recorded';self.assertEqual(client.post('/analyze',json=p).status_code,422)
 def test_historical_response_independent_solver(self):
  k=next(k for k in records() if k.startswith('HIST:'));r,a,fs=signal(k,'recorded');u=sdof(a,fs,.5,.05)['relative_displacement_cm'];np.testing.assert_allclose(u,reference_sdof(a,fs,.5,.05),atol=1e-8,rtol=0)
 def test_spectrum(self):
  r=client.post('/demo',json={'spectrum':True});self.assertEqual(r.status_code,200,r.text[:1000]);s=r.json()['analysis']['spectrum'];self.assertEqual(len(s),24);self.assertTrue(all(x['psa_g']>=0 for x in s));self.assertAlmostEqual(s[-1]['period_s'],5)
 def test_openapi(self):
  r=client.get('/openapi.json');self.assertEqual(r.status_code,200);self.assertIn('/documents/analyze',r.json()['paths'])
if __name__=='__main__':unittest.main(verbosity=2)
