import json,unittest
from pathlib import Path
import torch
from .run import model,RMS,SwiGLU
class DecoderTests(unittest.TestCase):
 def test_independent_budget_and_shared_initialization(self):
  a=model(2,'ln_pre');b=model(2,'swiglu_pre');c=model(2,'rms_pre')
  # 2VD+CD+2*(4D²+576+4D)+2D = 2928
  self.assertEqual(sum(p.numel() for p in a.parameters()),2928);self.assertEqual(sum(p.numel() for p in b.parameters()),2928);self.assertEqual(sum(p.numel() for p in c.parameters()),2928-5*12)
  for i in range(2):self.assertTrue(torch.equal(a.blocks[i].attn.qkv.weight,b.blocks[i].attn.qkv.weight))
 def test_rms_constant_and_finite_difference(self):
  n=RMS(3).double();x=torch.tensor([[2.,2.,2.]],dtype=torch.float64,requires_grad=True);y=n(x)
  torch.testing.assert_close(y,torch.full_like(x,2/(4+1e-5)**.5),atol=1e-15,rtol=0)
  loss=(y*torch.tensor([[1.,2.,4.]])).sum();loss.backward();h=1e-5
  xp=x.detach().clone();xm=x.detach().clone();xp[0,0]+=h;xm[0,0]-=h
  numerical=((n(xp)*torch.tensor([[1.,2.,4.]])).sum()-(n(xm)*torch.tensor([[1.,2.,4.]])).sum())/(2*h)
  self.assertAlmostEqual(x.grad[0,0].item(),numerical.item(),places=8)
 def test_all_twelve_runs_keep_failure_and_coverage(self):
  r=json.loads((Path(__file__).parent/'evidence/report.json').read_text());self.assertEqual(len(r['variants']),12)
  for v in r['variants']:
   self.assertEqual(v['gradient_covered_tensors'],v['trainable_tensors']);self.assertEqual(v['changed_tensors'],v['trainable_tensors']);self.assertEqual(v['checks']['past_logits_change'],0);self.assertLess(v['checks']['cache_max_abs'],2e-5)
  z={v['variant']:v for v in r['variants'] if v['seed']==7};self.assertGreater(z['swiglu_pre']['validation']['nll'],z['ln_pre']['validation']['nll'])
if __name__=='__main__':unittest.main()
