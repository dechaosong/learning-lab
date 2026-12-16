import json,math,unittest
from pathlib import Path
import torch
from tokenizers import Tokenizer
from .run import score
ROOT=Path(__file__).parent/'evidence'
class FoundationsTests(unittest.TestCase):
 def test_shared_score_independent_probability_path(self):
  p=torch.tensor([[2/3,1/3],[1/2,1/2],[3/4,1/4]],dtype=torch.float64)
  r=score(p.log(),torch.tensor([0,0,0]));self.assertAlmostEqual(r['nll_sum'],math.log(4));self.assertEqual(r['target_count'],3)
  r=score(p.log(),torch.tensor([0,0,0]),torch.tensor([True,False,True]));self.assertAlmostEqual(r['nll_sum'],math.log(2));self.assertEqual(r['target_count'],2)
 def test_byte_roundtrip_specials_and_serialization(self):
  t=Tokenizer.from_file(str(ROOT/'tokenizer.json'));n=Tokenizer.from_file(str(ROOT/'tokenizer-nfc.json'))
  for text in ['我喜欢猫','Hello  CPU\nnext line','👩\u200d💻','e\u0301','𠮷']:
   ids=t.encode(text,add_special_tokens=False).ids;self.assertNotIn(t.token_to_id('<unk>'),ids);self.assertEqual(t.decode(ids,skip_special_tokens=False),text)
  x=t.encode('<bos>hello');self.assertEqual(x.ids[:2],[t.token_to_id('<bos>')]*2);self.assertEqual(t.decode(x.ids),'hello')
  self.assertEqual(n.decode(n.encode('e\u0301',add_special_tokens=False).ids),'é')
  self.assertNotEqual(n.decode(n.encode('e\u0301',add_special_tokens=False).ids),'e\u0301')
 def test_embedding_gradient_independent_multiplicity(self):
  e=torch.nn.Embedding(4,3);e(torch.tensor([1,1,2])).sum().backward()
  torch.testing.assert_close(e.weight.grad,torch.tensor([[0.,0.,0.],[2.,2.,2.],[1.,1.,1.],[0.,0.,0.]]),atol=0,rtol=0)
  r=json.loads((ROOT/'report.json').read_text())['representations'];self.assertTrue(r['parameters_unchanged']);self.assertEqual(r['states'][0]['max_abs_context_difference'],0);self.assertGreater(r['states'][2]['max_abs_context_difference'],.01)
  self.assertTrue(all(s['future_change_past_max_abs']==0 for s in r['states']))
 def test_three_objectives_and_causal_matrix_not_just_shape(self):
  r=json.loads((ROOT/'report.json').read_text())['families']['cases']
  self.assertEqual(r['bert']['labels'],[-100,-100,7,8,-100]);self.assertEqual(r['t5']['decoder_input_ids'],[[0,30,7,8,31]])
  self.assertNotIn(7,r['t5']['input_ids']);self.assertNotIn(8,r['t5']['input_ids']);self.assertEqual(r['gpt']['supervised_targets'],6)
  for name in ['bert','t5','gpt']:
   self.assertLess(r[name]['manual_ce_error'],1e-6);self.assertAlmostEqual(r[name]['shared_score']['mean_nll'],r[name]['loss'],places=5)
  for matrix in [r['gpt']['attention_first_head'],r['t5']['decoder_attention_first_head']]:
   for i,row in enumerate(matrix):self.assertTrue(all(v==0 for v in row[i+1:]));self.assertAlmostEqual(sum(row),1,places=6)
  self.assertGreater(r['bert']['attention_first_head'][0][-1],0)
if __name__=='__main__':unittest.main()
