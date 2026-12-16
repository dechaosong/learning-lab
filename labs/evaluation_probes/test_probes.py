import json,unittest,math
from pathlib import Path
import torch
from .protocol import matrix,reliability,retrieve,PROTOCOL,sha
from .metrics import selective,threshold,audit,bootstrap
from .vision import preprocess,experiment
from .diagnose import diagnose
ROOT=Path(__file__).parent
class Probes(unittest.TestCase):
 def test_retriever_no_answer_oracle(self):
  for r in matrix():
   a=retrieve(r);r['answer']='WRONG';r['evidence_record_indices']=[];self.assertEqual(a,retrieve(r));self.assertEqual(len(a),len(r['query_keys']))
   self.assertFalse(any('TARGET_old' in x for x in a))
 def test_selective_denominators(self):
  rows=[{'confidence_proxy':.9,'audit':{'strict_correct':True}},{'confidence_proxy':.8,'audit':{'strict_correct':False}},{'confidence_proxy':.1,'audit':{'strict_correct':True}}]
  s=selective(rows,.85);self.assertEqual(s['accepted'],1);self.assertEqual(s['false_rejections'],1);self.assertEqual(s['risk'],0);self.assertAlmostEqual(s['brier_all'],(0.01+.64+.81)/3)
  self.assertIsNone(selective(rows,1.1)['risk']);self.assertEqual(threshold(rows),.9)
 def test_citation_is_not_support(self):
  r=reliability()[1];a=audit(r,'RED [S1]');self.assertTrue(a['citation_exists_pass']);self.assertFalse(a['strict_correct']);self.assertEqual(a['claims'][0]['current_truth_status'],'contradicted')
 def test_pixel_units_and_crop(self):
  p=torch.zeros(3,16,24,dtype=torch.uint8);a=preprocess(p);self.assertAlmostEqual(float(a[0,0,0]),-.48145466/.26862954,places=6)
  p[:,:,:4]=255;self.assertTrue(torch.equal(a,preprocess(p)))
 def test_real_official_tensor_path(self):
  r=experiment();self.assertEqual(r['results']['original']['shapes']['language_input'],[1,19,12]);self.assertEqual(r['logit_max_differences']['cropped_border_changed'],0);self.assertGreater(r['logit_max_differences']['center_occluded'],1e-5);self.assertLess(r['independent_unfold_linear_vs_conv_error'],1e-5)
 def test_saved_results_complete_and_locked(self):
  r=json.loads((ROOT/'evidence/report.json').read_text());lock=r['locked'];self.assertEqual(lock['protocol_sha256'],sha(PROTOCOL));self.assertEqual(lock['dataset_sha256'],sha(lock['dataset']));self.assertEqual(len(r['matrix']),24);self.assertEqual(len(r['reliability']['rows']),16)
  for row in r['matrix']:
   for m in ['full','retrieved']:
    a=row[m];self.assertEqual(a['correct'],a['text']==row['answer']);self.assertEqual(len(a['output_ids']),len(a['selected_log_probabilities']));self.assertEqual(a['prompt_tokens'],len(a['prompt_ids']));self.assertTrue(set(PROTOCOL['schema_required']).issubset(a))
  validation=[x for x in r['reliability']['rows'] if x['split']=='validation'];self.assertEqual(threshold(validation),r['reliability']['chosen_threshold']);self.assertEqual(r['paired'],bootstrap(r['matrix']))
  self.assertEqual(json.loads((ROOT/'evidence/diagnostic.json').read_text()),json.loads(json.dumps(diagnose(r))));self.assertTrue(r['identity']['weights_unchanged'])
if __name__=='__main__':unittest.main()
