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
 def test_forward_positions_for_the_same_output_budget(self):
  for incremental, expected in [(True, 53), (False, 238)]:
   calls = []
   hook = self.model.register_forward_pre_hook(lambda _, args: calls.append(args[0].numel()))
   try:
    result = serve(self.model, use_cache=incremental)
   finally:
    hook.remove()
   self.assertEqual(result['all_emitted_tokens'], 36)
   self.assertEqual(sum(calls), expected)

 def test_cancel_and_cutoff_conserve_requests_and_release(self):
  w=workload();w[0]['cancel_after']=2;w.append({'id':'bad','prompt':'unknown','max_new':2});r=serve(self.model,w)
  self.assertEqual(r['counts'],{'completed':5,'cancelled':1,'rejected':1,'unfinished':0});self.assertEqual(r['final_free_blocks'],16)
  c=serve(self.model,max_dispatches=2);self.assertEqual(c['counts']['unfinished'],6);self.assertEqual(c['counts']['completed'],0);self.assertEqual(c['completed_request_tokens'],0);self.assertEqual(c['all_emitted_tokens'],2)
 def test_prefix_hit_and_token_timestamps(self):
  w=workload();w[1]['prompt']=w[0]['prompt'];r=serve(self.model,w,prefix_cache=True)
  self.assertTrue(any(e.get('prefix_hit') for e in r['events']));self.assertEqual(r['final_free_blocks'],16)
  for q in r['requests']:
   self.assertLessEqual(q['arrival_ns'],q['admit_ns']);self.assertLessEqual(q['admit_ns'],q['token_times_ns'][0]);self.assertLessEqual(q['token_times_ns'][-1],q['end_ns']);self.assertEqual(q['ttft_ns'],q['token_times_ns'][0]-q['arrival_ns'])
 def test_duplicate_request_ids_fail_before_admission(self):
  item = workload()[0]
  with self.assertRaisesRegex(ValueError, 'duplicate request id'):
   serve(self.model, [item, item])
  same_prompt = serve(self.model, [item, {**item, 'id': 'other'}], prefix_cache=True)
  self.assertEqual(same_prompt['counts']['completed'], 2)
  self.assertEqual(same_prompt['final_free_blocks'], 16)
  self.assertEqual([e['request'] for e in same_prompt['events'] if e.get('prefix_hit')], ['other'])

 def test_prefill_views_and_shared_prefix_storage(self):
  import torch
  with torch.inference_mode():
   _, cache = self.model(torch.tensor([tokenize(workload()[0]['prompt'])]))
   k, v = cache[0]
   self.assertFalse(k.is_contiguous())
   self.assertFalse(v.is_contiguous())
   clone = (k.clone(), v.clone())
   refs = (k, v) + clone + clone
   self.assertEqual(sum(t.numel()*t.element_size() for t in refs), 2304)
   self.assertEqual(sum(t.numel()*t.element_size() for t in set(refs)), 1536)
   stores = {t.untyped_storage().data_ptr(): t.untyped_storage().nbytes() for t in refs}
   self.assertEqual(sorted(stores.values()), [384, 384, 1152])
   self.assertEqual(sum(stores.values()), 1920)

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
 def test_validation_tasks(self):
  import hashlib, json, torch
  from pathlib import Path
  from labs.transformer.decoder_lab import batch, dataset, optimizer, update, baseline, evaluate
  report = json.loads((Path(__file__).parent/'evidence/proposal.json').read_text())
  model, data = make_model(), dataset()
  opt, rng = optimizer(model, 'full'), torch.Generator().manual_seed(2026)
  for step in range(200):
   update(model, opt, rng, step, data['train'])
  weights = b''.join(p.detach().numpy().tobytes() for p in model.parameters())
  self.assertEqual(hashlib.sha256(weights).hexdigest(), report['weights_sha256'])
  rows = data['validation']
  self.assertAlmostEqual(baseline(data['train'], rows)['nll'], 1.86946933)
  self.assertAlmostEqual(evaluate(model, rows)['nll'], 1.14233065)
  with torch.inference_mode():
   x, y = batch(rows)
   hits = model(x)[0].argmax(-1) == y
   self.assertEqual(hits.sum(0).tolist(), [2,0,5,5,5,6,6,6,5,6])
   prefix = x[:, :3]
   for _ in range(7):
    token = model(prefix)[0][:, -1].argmax(-1, keepdim=True)
    prefix = torch.cat([prefix, token], 1)
   self.assertEqual((prefix == x).all(1).tolist(), [False, True, True, True, False, True])
   self.assertEqual(prefix[0, 3].item(), tokenize('6')[0])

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
