import tempfile
import unittest
import torch
import diagnose as D

class Checks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):D.base.setup()
    def test_single_batch_fit_is_finite_and_improves_without_holdout(self):
        result=D.single_batch_probe();first,last=result['trajectory'][0],result['trajectory'][-1]
        self.assertEqual(len(result['ids']),16);self.assertEqual(result['sample_gradient_reads'],3200)
        self.assertLess(last['loss'],first['loss']/5);self.assertEqual(last['accuracy'],1.)
    def test_label_identity_is_checked_independently_of_loss(self):
        clean=D.run_fault('clean',2);bad=D.run_fault('labels',2)
        self.assertTrue(all(not x['label_mismatches'] for x in clean['observations']))
        self.assertGreater(sum(len(x['label_mismatches']) for x in bad['observations']),0)
        self.assertEqual(clean['observations'][0]['ids'],bad['observations'][0]['ids'])
        self.assertNotEqual(clean['observations'][0]['loss'],bad['observations'][0]['loss'])
    def test_missing_zero_grad_matches_independent_fresh_plus_saved_buffer(self):
        rows=D.run_fault('accumulate',3)['observations']
        self.assertEqual(rows[0]['buffer_before_norm'],0)
        self.assertGreater(rows[1]['buffer_before_norm'],0)
        for row in rows:
            self.assertAlmostEqual(row['expected_used_gradient_norm'],row['actual_used_gradient_norm'],places=11)
            self.assertLess(row['clip_vector_max_abs_error'],1e-12)
            self.assertEqual(len(row['fresh_gradient']),49)
            for fresh,buffer,used in zip(row['fresh_gradient'],row['buffer_before'],row['expected_used_before_clip']):self.assertAlmostEqual(used,fresh+buffer,places=12)
        self.assertNotAlmostEqual(rows[1]['fresh_gradient_norm'],rows[1]['actual_used_gradient_norm'],places=6)
    def test_input_nan_rejects_before_update_but_counts_work(self):
        result=D.run_fault('nonfinite')
        self.assertEqual(result['failure']['first_nonfinite'],'input')
        failure=result['failure']
        self.assertEqual(failure['detected_at'],'loss_before_backward')
        self.assertIn('nonfinite loss before update 1',failure['error'])
        self.assertEqual(failure['batch_ids'],D.run_fault('clean',1)['observations'][0]['ids'])
        self.assertEqual(failure['nonfinite_inputs'],[{'id':failure['batch_ids'][0],'feature':0}])
        self.assertEqual(result['completed_updates'],0);self.assertEqual(result['attempts'],1);self.assertEqual(result['sample_gradient_reads'],16)
    def test_no_grad_does_not_replace_eval_and_tail_gradients_need_weighting(self):
        probe=D.mode_probe();self.assertGreater(probe['train_mode_repeat_max_abs'],0);self.assertEqual(probe['eval_mode_repeat_max_abs'],0)
        micro=D.accumulated_gradient_check();self.assertLess(micro['weighted_max_abs_error'],1e-12);self.assertGreater(micro['unweighted_max_abs_error'],1e-3)
    def test_new_process_full_resume_and_four_distinct_missing_state_failures(self):
        with tempfile.TemporaryDirectory() as folder:rows=D.compare_resume(folder)
        self.assertTrue(rows[0]['equal_complete_state']);self.assertEqual(rows[0]['max_parameter_abs_difference'],0)
        for row in rows[1:]:self.assertFalse(row['equal_complete_state']);self.assertGreater(row['max_parameter_abs_difference'],1e-6)
        self.assertNotEqual(rows[0]['first_resumed_ids'],rows[1]['first_resumed_ids'])
        self.assertEqual(rows[0]['first_resumed_ids'],rows[2]['first_resumed_ids'])
        for row in rows[2:]:
            self.assertEqual(rows[0]['first_resumed_lr'],row['first_resumed_lr'])
            self.assertEqual(rows[0]['first_resumed_ids'],row['first_resumed_ids'])
        self.assertEqual([r['mode'] for r in rows],['full','weights_only','optimizer_reset','step_reset','moments_reset'])
        for row,step,adam in zip(rows,[17,11,17,17,17],[17,11,11,11,17]):
            self.assertEqual(row['final_model_step'],step)
            self.assertEqual(row['final_adam_steps'],[adam]*4)

if __name__=='__main__':unittest.main()
