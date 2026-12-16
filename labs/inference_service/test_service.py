import unittest
from .service import make_model,serve,workload,tokenize,Blocks
class ServiceTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):cls.model=make_model()
 def test_cache_output_parity_and_real_cache_growth(self):
  a=serve(self.model,use_cache=False);b=serve(self.model,use_cache=True)
  self.assertEqual([r['outputs'] for r in a['requests']],[r['outputs'] for r in b['requests']]);self.assertEqual(b['all_emitted_tokens'],36)
  for e in b['events']:
   if e['event']=='token':
    r=next(r for r in b['requests'] if r['id']==e['request']);self.assertEqual(e['cache_tokens'],len(r['prompt_ids'])+e['generated']-1)
 def test_cancel_and_cutoff_conserve_requests_and_release(self):
  w=workload();w[0]['cancel_after']=2;w.append({'id':'bad','prompt':'unknown','max_new':2});r=serve(self.model,w)
  self.assertEqual(r['counts'],{'completed':5,'cancelled':1,'rejected':1,'unfinished':0});self.assertEqual(r['final_free_blocks'],16)
  c=serve(self.model,max_dispatches=2);self.assertEqual(c['counts']['unfinished'],6);self.assertEqual(c['counts']['completed'],0);self.assertEqual(c['completed_request_tokens'],0);self.assertEqual(c['all_emitted_tokens'],2)
 def test_prefix_hit_and_token_timestamps(self):
  w=workload();w[1]['prompt']=w[0]['prompt'];r=serve(self.model,w,prefix_cache=True)
  self.assertTrue(any(e.get('prefix_hit') for e in r['events']));self.assertEqual(r['final_free_blocks'],16)
  for q in r['requests']:
   self.assertLessEqual(q['arrival_ns'],q['admit_ns']);self.assertLessEqual(q['admit_ns'],q['token_times_ns'][0]);self.assertLessEqual(q['token_times_ns'][-1],q['end_ns']);self.assertEqual(q['ttft_ns'],q['token_times_ns'][0]-q['arrival_ns'])
 def test_block_reservation_independent_integer_example(self):
  p=Blocks(n=3,size=4);self.assertTrue(p.reserve('a',5));self.assertEqual(len(p.free),1);self.assertFalse(p.reserve('b',5));p.release('a');self.assertEqual(p.free,[0,1,2]);self.assertEqual(tokenize('<BOS> step1 0'),[0,10,2])

class StoredEvidenceTests(unittest.TestCase):
 def test_all_stored_metrics_recompute_from_timestamps(self):
  import json,statistics
  from pathlib import Path
  r=json.loads((Path(__file__).parent/'evidence/report.json').read_text())
  self.assertEqual(len(r['trials']),42)
  for t in r['trials']:
   self.assertEqual(sum(t['counts'].values()),t['offered']);self.assertEqual(t['completed_request_tokens'],36)
   self.assertAlmostEqual(t['completed_token_throughput_per_s'],36e9/t['duration_ns'])
   for q in t['requests']:
    self.assertEqual(q['ttft_ns'],q['token_times_ns'][0]-q['arrival_ns'])
    self.assertEqual(q['e2e_ns'],q['end_ns']-q['arrival_ns'])
    self.assertEqual(q['tpot_ns'],(q['token_times_ns'][-1]-q['token_times_ns'][0])/(len(q['outputs'])-1))
  for s in r['summaries']:
   ts=[t for t in r['trials'] if t['slots']==s['slots'] and t['incremental_kv']==s['incremental_kv']]
   self.assertEqual(s['median_completed_tokens_per_s'],statistics.median(t['completed_token_throughput_per_s'] for t in ts))
 def test_proposal_tensor_budget_and_heldout_denominator(self):
  import json,math
  from pathlib import Path
  r=json.loads((Path(__file__).parent/'evidence/proposal.json').read_text());b=r['budget']
  self.assertEqual(b['weight_logical_bytes'],10336*4);self.assertEqual(b['optimizer_logical_bytes_after_training'],2*41344+15*4)
  self.assertEqual(b['weights_plus_reserved_kv'],41344+64*256)
  self.assertAlmostEqual(r['trained_validation']['accuracy'],46/60,places=6)
  values=sorted(q['e2e_ns'] for t in r['service_runs'] for q in t['requests']);self.assertEqual(len(values),42)
  self.assertEqual(r['service_pooled42_p95_e2e_ns'],values[math.ceil(.95*42)-1]);self.assertTrue(all(r['gates'].values()))

if __name__=='__main__':unittest.main()
