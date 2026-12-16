import json,math,unittest
from pathlib import Path
import torch
from .generation import filter_probs
from .distill_quant import mixed_loss
from .gqa_cache import build
from .router import forward,X,Y
E=Path(__file__).parent/'evidence'
class InferenceTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):torch.set_num_threads(1);cls.r=json.loads((E/'report.json').read_text())
 def test_top_p_crossing_token_and_saved_inverse_cdf(self):
  p,q=filter_probs(torch.tensor([.6,.3,.1],dtype=torch.float64).log(),1,3,.8);torch.testing.assert_close(q,torch.tensor([2/3,1/3,0.],dtype=torch.float64),atol=1e-15,rtol=0)
  for t in self.r['generation']['trials']:
   for e in t['events']:
    if t['mode']=='sample':
     c=0;found=None
     for i,p in enumerate(e['processed_prob']):
      c+=p
      if e['uniform']<c:found=i;break
     self.assertEqual(found,e['selected']);self.assertGreater(e['processed_prob'][found],0)
    self.assertEqual(e['cache_length'],len(t['prompt'])+e['step'])
 def test_gqa_intermediate_wrong_mapping_and_memory(self):
  rows=self.r['gqa_cache']['rows'];self.assertEqual([r['kv_bytes_actual'] for r in rows],[3072,1536,768]);self.assertGreater(rows[1]['wrong_repeat_error'],.1);self.assertEqual(rows[0]['wrong_repeat_error'],0);self.assertEqual(rows[2]['wrong_repeat_error'],0)
  for r in rows:self.assertLess(r['cache_max_abs'],1e-12);self.assertLess(r['chunk_decode_max_abs'],1e-12)
  for x in self.r['gqa_cache']['failures'].values():self.assertGreater(x,.001)
  self.assertEqual(self.r['gqa_cache']['variable_batch']['per_sample_mask_error'],0)
 def test_router_top1_zero_gate_gradient_and_conservation(self):
  torch.manual_seed(83);r=torch.nn.Linear(2,3,bias=False);out,*_=forward(r,X,1);((out-Y)**2).mean().backward();self.assertEqual(r.weight.grad.abs().max().item(),0)
  for run in self.r['router']['runs']:
   z=run['final'];self.assertEqual(sum(z['pre_capacity_load']),16);self.assertEqual(len(z['dropped_branches']),7);self.assertEqual(z['queue_rounds'],3);self.assertGreater(z['drop_task_mse'],z['task_mse'])
 def test_distillation_exact_temperature_and_mixed_gradient(self):
  teacher=torch.tensor([[[2*math.log(3),0.]]],dtype=torch.float64,requires_grad=True);student=torch.zeros(1,1,2,dtype=torch.float64,requires_grad=True);y=torch.tensor([[1]])
  loss,hard,kl=mixed_loss(student,teacher,y,T=2,alpha=.25);loss.backward();torch.testing.assert_close(student.grad,torch.tensor([[[.25,-.25]]],dtype=torch.float64),atol=1e-15,rtol=0);self.assertIsNone(teacher.grad)
  # Duplicating positions must not double the mean loss/total tied-logit gradient.
  s=torch.zeros(1,1,2,dtype=torch.float64,requires_grad=True);loss2,*_=mixed_loss(s.expand(1,3,2),teacher.expand(1,3,2),y.expand(1,3),2,.25);loss2.backward();self.assertAlmostEqual(loss2.item(),loss.item());torch.testing.assert_close(s.grad,student.grad,atol=1e-15,rtol=0)
 def test_quantized_execution_and_all_paired_timings(self):
  q=self.r['quantization'];self.assertEqual(q['status'],'executed');self.assertIn('quantized::linear_dynamic',q['operators']);self.assertEqual(len(q['repeats']),7)
  for m in q['modules']:
   self.assertEqual(m['axis'],0);self.assertEqual(m['dtype'],'torch.qint8');self.assertTrue(all(z==0 for z in m['zero_points']));self.assertLess(m['dequantization_reference_max_abs'],2e-7)
  self.assertEqual(q['float_validation']['tokens'],q['quant_validation']['tokens']);self.assertEqual(len(q['truth']),6)
 def test_all_icl_outputs_and_verifier_false_accepts_are_preserved(self):
  r=json.loads((E/'icl-report.json').read_text());self.assertEqual(len(r['rows']),8);self.assertEqual(sum(len(x['trials']) for x in r['rows']),24);self.assertTrue(r['parameters_unchanged'])
  few=[x for x in r['rows'] if x['few_shot']];self.assertEqual(sum(x['format_selected_correct'] is True for x in few),1);self.assertEqual(sum(x['format_selected'] is not None for x in few),4)
 def test_sequence_target_interface_has_own_vocab_and_single_shift_boundary(self):
  r=json.loads((E/'sequence-targets.json').read_text());z=r['encoded'];self.assertFalse(r['student_training_executed']);self.assertNotEqual(len(r['teacher_vocab']),r['student_vocab_size']);self.assertTrue(all(x==-100 for x in z['labels'][:z['prefix_length']]));self.assertEqual(sum(x!=-100 for x in z['labels'][1:]),z['effective_targets_after_shift'])
if __name__=='__main__':unittest.main()
