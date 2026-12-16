import math,tempfile,unittest
import torch
import run as F

class FoundationChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):F.setup()
    def test_xor_representation_fold_and_distinct_failures(self):
        r=F.mlp();self.assertEqual(r['logits'],[-1,1,1,-1]);self.assertEqual(r['logits'],r['scalar_logits']);self.assertEqual(r['hidden'],[[0,0],[1,0],[1,0],[2,1]])
        self.assertEqual(r['linear_logits'],[3,1,1,-1]);self.assertEqual(r['linear_logits'],r['collapsed_logits'])
        self.assertEqual(r['tanh_zero_gradient'],[0.]*9);self.assertEqual(r['dead_relu_gradient'][:8],[0.]*8);self.assertNotEqual(r['dead_relu_gradient'][8],0)
        self.assertAlmostEqual(r['activations'][2]['sigmoid_derivative'],.25)
    def test_backprop_three_way_and_vjp_direction(self):
        r=F.backprop();self.assertEqual(r['loss'],.5);self.assertEqual(r['autograd'],[4,2,3,1])
        for a,b in zip(r['autograd'],r['finite_difference']):self.assertAlmostEqual(a,b,places=8)
        self.assertEqual(r['analytic'],[4,2,3,1]);self.assertEqual(r['shared']['missing_second_path'],3);self.assertEqual(r['shared']['correct_gradient'],7);self.assertEqual(r['vjp']['result'],[5,3])
        # Directional derivative of 2*x1*x2-(x1+x2) along d=(.2,-.7).
        def scalar(x,y):return 2*x*y-x-y
        eps=1e-5;directional=(scalar(2+.2*eps,3-.7*eps)-scalar(2-.2*eps,3+.7*eps))/(2*eps)
        self.assertAlmostEqual(directional,5*.2+3*(-.7),places=9)
    def test_batch_values_axes_and_effective_denominators(self):
        r=F.batch();self.assertEqual(r['predictions'],[[4.75],[-1.25],[5.25]]);self.assertEqual(r['per_sample_half_square'],[[3.78125],[.03125],[2.53125]])
        self.assertEqual(r['shapes']['bad_residual'],[3,3]);self.assertNotEqual(r['broadcast_loss'],r['loss'])
        for a,b in zip(r['gradient'],r['weighted_gradient']):self.assertAlmostEqual(a,b,places=12)
        self.assertGreater(max(abs(a-b) for a,b in zip(r['gradient'],r['wrong_equal_gradient'])),.1)
        self.assertEqual(r['valid_token_count'],3);self.assertEqual(r['token_mean'],7);self.assertNotEqual(r['wrong_padded_mean'],7)
    def test_seven_parameter_first_step_dataloader_and_new_process_load(self):
        with tempfile.TemporaryDirectory() as d:r=F.loop(d)
        for i,(a,b) in enumerate(zip(r['first_gradient'],r['analytic_gradient'])):
            self.assertAlmostEqual(a,b,places=12);self.assertAlmostEqual(r['first_sgd_after'][i],F.INITIAL[i]-.15*b,places=12)
        self.assertEqual(r['updates'],120);self.assertEqual(r['sample_reads'],240)
        for ids in r['epoch_ids']:self.assertEqual(sorted(ids),[0,1,2,3])
        self.assertTrue(r['reload']['new_process']);self.assertTrue(r['reload']['equal']);self.assertLess(r['logs'][-1]['fixed_train_loss'],r['first_loss'])
    def test_hook_moments_controlled_clipping_and_zero_denominators(self):
        rows=F.init_probe()
        for a,b in zip(rows[::2],rows[1::2]):
            self.assertEqual(a['raw_gradient_norm'],b['raw_gradient_norm']);self.assertEqual(a['layers'],b['layers']);self.assertLessEqual(b['used_gradient_norm'],.1+1e-12)
            norm=math.sqrt(sum(x['update_norm']**2 for x in b['updates']));self.assertLessEqual(norm,.005+1e-12)
            for layer in a['layers']:self.assertAlmostEqual(layer['activation_second_moment'],layer['activation_variance']+layer['activation_mean']**2,places=11)
        self.assertTrue(all(row['update_to_parameter'] is None for row in rows[0]['updates']))
        self.assertEqual(rows[0]['layers'][1]['activation_gradient_norm'],0)
    def test_normalization_values_state_axes_and_residual_cancellation(self):
        r=F.normalization();self.assertEqual(r['running_mean'],[1,2.5]);self.assertEqual(r['running_variance'],[1.5,4.5])
        self.assertAlmostEqual(r['train_bn'][0][0],-1/math.sqrt(2));self.assertAlmostEqual(r['train_bn'][0][1],-2/math.sqrt(5));self.assertTrue(r['eval_state_unchanged'])
        self.assertEqual(r['ln_train'],r['ln_eval']);self.assertEqual(r['changed_batch_first_ln'],r['ln_train'][0]);self.assertNotEqual(r['changed_batch_first_bn'],r['train_bn'][0])
        for actual,expected in zip(F.flat([F.tensor(r['bn3_BTD'])]),F.flat([F.tensor(r['bn3_manual'])])):self.assertAlmostEqual(actual.item(),expected.item(),places=12)
        self.assertIn('more than 1 value',r['bn_singleton_error']);self.assertEqual(r['cancel_input_gradient'],[0,0]);self.assertNotEqual(r['pre_ln_vjp'],r['post_ln_vjp'])

if __name__=='__main__':unittest.main()
