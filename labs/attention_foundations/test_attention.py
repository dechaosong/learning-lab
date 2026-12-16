import math
import unittest
import torch
from .run import explicit, rotary, tensor, gradients, multihead, mask_cases, rope_cases


class AttentionTests(unittest.TestCase):
    def test_hand_attention_and_nonempty_support(self):
        y,p=explicit(tensor([[1.,0.]]),tensor([[1.,0.],[0.,1.]]),tensor([[2.,-1.],[-1.,3.]]))
        probability=math.exp(1/math.sqrt(2))/(math.exp(1/math.sqrt(2))+1)
        self.assertAlmostEqual(p[0,0].item(),probability,places=14)
        torch.testing.assert_close(y,tensor([[3*probability-1,3-4*probability]]),atol=1e-14,rtol=0)
        with self.assertRaises(ValueError):
            explicit(tensor([[1.,0.]]),tensor([[1.,0.]]),tensor([[2.,-1.]]),torch.tensor([[False]]))
        r=gradients()
        self.assertLess(abs(r['finite_difference']-r['q_1_2_gradient']),1e-8)
        self.assertGreater(r['wrong_softmax_axis_output_error'],.7)

    def test_head_axis_is_not_a_shape_only_condition(self):
        x=torch.arange(24).reshape(2,3,4)
        correct=x.reshape(2,3,2,2).transpose(1,2)
        wrong=x.reshape(2,2,3,2)
        self.assertEqual(correct[0,1,0].tolist(),[2,3])
        self.assertEqual(wrong[0,1,0].tolist(),[6,7])
        r=multihead()
        self.assertEqual(r['attention_weight_shape'],[2,2,3,5])
        self.assertLess(r['loop_official_max_abs'],1e-12)
        self.assertGreater(r['wrong_reshape_max_abs'],.01)

    def test_document_and_absolute_position_boundaries(self):
        r=mask_cases()
        self.assertEqual(r['cache_allowed'],[[True,True,True,True,False],[True]*5])
        self.assertEqual(r['packed_allowed'][2],[False,False,True,False,False])
        self.assertEqual(r['packed_other_document_change'],0)
        self.assertGreater(r['plain_other_document_change'],1)
        self.assertEqual(r['packed_effective_shifted_targets'],3)
        self.assertGreater(r['padding_query_norm'],0)
        self.assertFalse(r['naive_fully_blocked_is_finite'])

    def test_rotary_pairing_and_cache(self):
        # Independent 90-degree rotation on first plane, second plane zero.
        actual=rotary(tensor([1.,2.,0.,0.]),math.pi/2)
        torch.testing.assert_close(actual,tensor([-2.,1.,0.,0.]),atol=1e-14,rtol=0)
        r=rope_cases()
        self.assertAlmostEqual(r['norm_before'],math.sqrt(30),places=14)
        self.assertAlmostEqual(r['common_shift_dot'],r['relative_dot'],places=12)
        self.assertLess(r['cache_full_max_abs'],1e-12)
        self.assertGreater(r['reset_position_error'],.25)
        with self.assertRaises(ValueError):rotary(tensor([1.,2.,3.]),1)


if __name__=='__main__':
    torch.set_num_threads(1)
    unittest.main()
