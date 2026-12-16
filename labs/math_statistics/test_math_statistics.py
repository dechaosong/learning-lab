import math,unittest
import numpy as np
import run as F

class StatisticsChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):F.setup()
    def test_exact_gradient_sample_mean_variance_and_copies(self):
        r=F.moments();self.assertEqual(r['mean'],2);self.assertEqual(r['second_moment'],5.25);self.assertEqual(r['variance'],1.25);self.assertEqual(r['exact_independent_mean_variance'],.25);self.assertEqual(r['copied_observation_mean_variance'],1)
        self.assertAlmostEqual(r['sample_variance'],5/3);self.assertEqual(r['descriptive_variance'],1.25);self.assertAlmostEqual(r['ema'][-1]['corrected_ema'],7/3)
    def test_likelihood_bce_beta_density_and_regularizer_scaling(self):
        r=F.likelihood();self.assertAlmostEqual(r['sum_nll'],-math.log(.75**3*.25));self.assertAlmostEqual(r['mean_nll'],r['sum_nll']/4);self.assertAlmostEqual(r['posterior_density'][2],560/243);self.assertEqual(r['posterior_predictive'],5/8)
        q=r['regularization'];self.assertEqual(q['sum_objective']/4,q['equivalent_mean_objective']);self.assertEqual(q['sum_gradient']/4,q['equivalent_mean_gradient']);self.assertNotEqual(q['wrong_mean_gradient'],q['equivalent_mean_gradient'])
    def test_kl_order_reductions_support_and_extreme_logit_gradient(self):
        r=F.information();self.assertAlmostEqual(r['entropy_per_row'][0],1.5*math.log(2));self.assertAlmostEqual(r['cross_entropy_per_row'][0],1.75*math.log(2));self.assertAlmostEqual(r['kl_batchmean'],.25*math.log(2));self.assertAlmostEqual(r['kl_sum'],2*r['kl_batchmean']);self.assertAlmostEqual(r['kl_element_mean'],r['kl_batchmean']/3)
        self.assertNotAlmostEqual(r['asymmetric_forward'],r['asymmetric_reverse']);self.assertEqual(r['stable_extreme_ce'],750);self.assertEqual(r['display_probability'][0][-1],0);self.assertEqual(r['stable_log_softmax'][0][-1],-2000)
        for actual,expected in zip(r['logit_gradient'][0],[-1/6,1/12,1/12]):self.assertAlmostEqual(actual,expected)
    def test_rectangular_svd_tail_error_rank_bound_and_tolerance(self):
        r=F.low_rank();self.assertEqual(r['U_shape'],[3,2]);self.assertEqual(r['Vh_shape'],[2,2]);self.assertEqual(r['S'],[3,1]);self.assertEqual(r['BA_rank'],1);self.assertEqual(r['numerical_ranks'],[2,1])
        for row,expected in zip(r['truncations'],[math.sqrt(10),1,0]):self.assertAlmostEqual(row['frobenius_error'],expected);self.assertAlmostEqual(row['frobenius_error']**2,row['tail_squared_sum'])
        self.assertEqual(r['BA'],[[2,-1],[4,-2],[6,-3]])
    def test_hessian_direction_scale_and_non_descent_newton(self):
        r=F.curvature();self.assertEqual(r['hessian'],[[1,0],[0,100]]);self.assertEqual(r['condition_number'],100);self.assertAlmostEqual(r['direction_curvature'],64.36);self.assertAlmostEqual(r['direction_second_difference'],64.36,places=5)
        scaled=r['trajectories'][1]['rows'];self.assertEqual(scaled[1]['point'],[.5,.5]);self.assertEqual(scaled[2]['point'],[.25,.25]);self.assertGreater(r['trajectories'][2]['rows'][-1]['loss'],50.5)
        self.assertEqual(r['newton_failure']['g_dot_p'],3);self.assertGreater(r['newton_failure']['after'],r['newton_failure']['before'])
    def test_paired_units_duplication_and_real_seed_results(self):
        original=F.paired_interval([2,3,4,7],[1,1,1,1],repeats=1000);shift=F.paired_interval([102,103,104,107],[101,101,101,101],repeats=1000);self.assertEqual(original,shift)
        with self.assertRaises(ValueError):F.paired_interval([1],[0])
        r=F.statistics();a=r['fixed_model_task_bootstrap'];b=r['four_copies_source_group_bootstrap'];self.assertEqual(a,b);self.assertAlmostEqual(a['effect_mean_loss_A_minus_B'],sum(a['differences'])/16);self.assertLess(r['four_copies_wrong_row_bootstrap']['standard_error_bootstrap'],a['standard_error_bootstrap'])
        self.assertEqual([q['seed'] for q in r['seed_runs']],[11,22,33]);self.assertEqual(r['user_mean_loss_bootstrap']['units'],8);self.assertEqual(r['wrong_session_bootstrap']['units'],24)

if __name__=='__main__':unittest.main()
