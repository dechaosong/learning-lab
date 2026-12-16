import json,hashlib,tempfile,unittest
from pathlib import Path
from .check_package import verify_files
ROOT=Path(__file__).parent
class Package(unittest.TestCase):
 def make(self,root):
  (root/'x.txt').write_bytes(b'original');m={'schema':'language-model-project-v1','files':{'x.txt':{'bytes':8,'sha256':hashlib.sha256(b'original').hexdigest()}}};(root/'package-manifest.json').write_text(json.dumps(m));return m
 def test_file_corruption_refused_before_any_model_loading(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d);self.make(p);self.assertEqual(len(verify_files(p)['files']),1);(p/'x.txt').write_bytes(b'tampered')
   with self.assertRaisesRegex(ValueError,'identity mismatch'):verify_files(p)
 def test_missing_and_escaping_paths_refused(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d);m=self.make(p);(p/'x.txt').unlink()
   with self.assertRaisesRegex(ValueError,'missing'):verify_files(p)
   m['files']={'../outside':{'bytes':0,'sha256':'x'}};(p/'package-manifest.json').write_text(json.dumps(m))
   with self.assertRaisesRegex(ValueError,'Unsafe'):verify_files(p)
 def test_recorded_restore_crosses_real_boundaries(self):
  r=json.loads((ROOT/'evidence/verification.json').read_text());self.assertEqual(r['checked_file_count'],45)
  for kind,n in [('synthetic',6*(11-1)),('text',168)]:
   for mode in ['head-only','full']:
    a=r['results'][kind][mode];self.assertEqual(a['validation']['tokens'],n);self.assertEqual(a['new_process_next_update_max_abs'],0);self.assertEqual(a['evaluation_max_abs'],0)
  e=r['results']['epoch'];self.assertEqual(e['effective_targets'],[2*10,8*10,8*10,2*10,8*10]);self.assertEqual(e['epochs'],[0,1,1,1,2]);self.assertEqual(e['lr_used'],[.003,.0015,.0015,.0015,.00075]);self.assertEqual(e['new_process_five_updates_max_abs'],0)
  self.assertGreater(r['negative_controls']['reset_optimizer_same_model_batch_step']['parameter_max_abs'],1e-4);self.assertTrue(r['negative_controls']['wrong_dataset_rejected'])
 def test_packet_manifest_is_consistent_not_a_quality_claim(self):
  m=json.loads((ROOT/'evidence/package-manifest.json').read_text());a=json.loads((ROOT/'evidence/artifact.json').read_text());self.assertIn('optional/requirements-labs.txt',m['files']);self.assertIn('optional/requirements-labs-pretrained.txt',m['files']);self.assertEqual(len(m['files']),a['package_files']);self.assertEqual(sum(v['bytes'] for v in m['files'].values()),a['package_payload_bytes'])
  r=json.loads((ROOT/'evidence/verification.json').read_text());self.assertGreater(r['results']['text']['full']['validation']['nll'],r['results']['text']['head-only']['validation']['nll'])
if __name__=='__main__':unittest.main()
