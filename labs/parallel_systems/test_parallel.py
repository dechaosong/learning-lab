import unittest,torch,json
from pathlib import Path
from .accounting import ledger
from .tensor_pipeline import schedule,groups
class ParallelTests(unittest.TestCase):
 def test_state_formula(self):
  r=ledger();self.assertEqual([r[x] for x in ['DDP','ZeRO1','ZeRO2','ZeRO3']],[480,360,300,240]);self.assertEqual(ledger(world=1)['ZeRO3'],480)
 def test_pipeline_no_overlap_and_dependencies(self):
  s=schedule(4,2);self.assertEqual(s['makespan_units'],10);self.assertEqual(s['idle_device_units'],4)
  events={(e['kind'],e['stage'],e['microbatch']):e for e in s['events']}
  for stage in range(2):
   ts=sorted([e for e in s['events'] if e['stage']==stage],key=lambda e:e['start'])
   for a,b in zip(ts,ts[1:]):self.assertLessEqual(a['end'],b['start'])
   for m in range(4):
    self.assertLessEqual(events['F',stage,m]['end'],events['B',stage,m]['start'])
    if stage:self.assertLessEqual(events['F',stage-1,m]['end'],events['F',stage,m]['start'])
    if stage<1:self.assertLessEqual(events['B',stage+1,m]['end'],events['B',stage,m]['start'])
 def test_groups_partition_world_and_overlay(self):
  g=groups()
  for key in ['DP','TP','PP']:self.assertEqual(sorted(sum(g[key],[])),list(range(8)))
  self.assertEqual(g['EP_overlay'],g['DP']);self.assertEqual(g['world_size'],8)
 def test_independent_column_row_hand_example(self):
  x=torch.tensor([[1.,2.]]);w1=torch.tensor([[1.,0.,1.,0.],[0.,1.,0.,1.]]);w2=torch.tensor([[1.,0.],[0.,1.],[1.,0.],[0.,1.]])
  a=torch.relu(x@w1[:,:2])@w2[:2];b=torch.relu(x@w1[:,2:])@w2[2:]
  torch.testing.assert_close(a+b,torch.tensor([[2.,4.]]))
  self.assertNotEqual(max(0,1-2),max(0,1)+max(0,-2))
if __name__=='__main__':unittest.main()
