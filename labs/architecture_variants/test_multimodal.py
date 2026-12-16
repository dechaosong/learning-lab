import unittest,numpy as np
from .multimodal import load,process,Inventory,run
class MultimodalTests(unittest.TestCase):
 def test_crop_and_normalize_independent_pixel(self):
  c,p=load();a=np.zeros((336,504,3),dtype=np.uint8);a[:,84,0]=255
  out,origin=process(a,p);self.assertEqual(origin,(0,84));self.assertEqual(out.shape,(1,3,336,336));self.assertAlmostEqual(float(out[0,0,0,0]),(1-.48145466)/.26862954,places=5)
  self.assertAlmostEqual(float(out[0,1,0,0]),-.4578275/.26130258,places=5)
 def test_unsupported_resize_rejected(self):
  _,p=load()
  with self.assertRaises(ValueError):process(np.zeros((224,224,3),dtype=np.uint8),p)
 def test_stage_flags_and_independent_parameter_count(self):
  c,_=load();m=Inventory(c);a=m.stage('alignment');self.assertEqual(a['projector']['trainable'],1024*4096+4096+4096*4096+4096);self.assertEqual(a['language']['trainable'],0);b=m.stage('instruction');self.assertEqual(b['language']['trainable'],6738939904);self.assertEqual(b['vision']['trainable'],0)
 def test_actual_patch_grid_and_crop_loss(self):
  r=run();self.assertEqual(r['selected_tokens'],24*24);self.assertEqual(r['merged_positions'],596);self.assertTrue(r['crop_loses_red_blue_edge_markers']);self.assertTrue(r['all_inventory_tensors_meta'])
if __name__=='__main__':unittest.main()
