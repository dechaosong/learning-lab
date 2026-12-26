import math,unittest
from fractions import Fraction
import run as F

class MathChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):F.setup()
    def test_formula_reductions_and_product_representation(self):
        r=F.notation();self.assertEqual(r['squared_errors'],[1,0,1]);self.assertEqual(r['loop_mean'],2/3);self.assertEqual(r['array_mean'],2/3)
        self.assertEqual(r['masked_mean'],5);self.assertEqual(r['weighted_mean'],6.5);self.assertEqual(r['power'],0);self.assertEqual(r['loop_product'],2*math.ulp(0.0));self.assertTrue(math.isfinite(r['log_product']));self.assertAlmostEqual(r['log_product'],5000*math.log(4/5))
    def test_high_dimensional_projection_reverses_neighbors(self):
        r=F.geometry();self.assertEqual(r['same_dot'],[1,1]);self.assertEqual(r['different_cosine'][0],1);self.assertAlmostEqual(r['different_cosine'][1],1/math.sqrt(2));self.assertEqual(r['original_nearest'],1);self.assertEqual(r['projected_nearest'],0);self.assertAlmostEqual(r['original_distances'][1],math.sqrt(.02));self.assertEqual(r['rotated_dot'],1)
    def test_rectangular_projection_against_hand_rows_and_square_failure(self):
        r=F.matrices();expected=[[-1.5,3.5,5.,6.],[-2.5,-2.5,5.,1.]]
        for key in ['scalar','numpy','torch_linear','column_sample_result']:self.assertEqual(r[key],expected)
        self.assertIsNotNone(r['wrong_non_square_error']);self.assertEqual(r['square_correct'],[[1,3]]);self.assertEqual(r['square_wrong'],[[1,2]])
    def test_difference_scan_local_direction_and_large_step_counterexample(self):
        r=F.differences();self.assertAlmostEqual(r['analytic'],3.07);errors=[v['central_abs_error'] for v in r['scan']]
        self.assertLess(min(errors),1e-7);self.assertGreater(errors[-1],min(errors)*100)
        self.assertAlmostEqual(r['directional_derivative'],1.);self.assertEqual(r['loss_before'],2)
        self.assertLess(r['steps'][0]['actual_loss'],2);self.assertGreater(r['steps'][1]['actual_loss'],2);self.assertEqual(r['relu_zero']['ordinary_derivative'],'undefined')
    def test_api_jvp_vjp_and_seed_against_expanded_polynomial(self):
        r=F.products();self.assertEqual(r['h'],[-2,1,3]);self.assertEqual(r['jvp'],[3,3,6]);self.assertEqual(r['vjp'],[9,3]);self.assertEqual(r['duality_left'],15);self.assertEqual(r['duality_right'],15)
        for a,b in zip(r['vjp'],r['independent_expanded_gradient']):self.assertAlmostEqual(a,b,places=8)
        self.assertEqual([s['forward'] for s in r['seed_results']],[2.5]*3);self.assertEqual(r['seed_results'][0]['gradient'],[0,0]);self.assertEqual(r['seed_results'][2]['gradient'],[-18,-6])
    def test_condition_directions_base_rates_and_chain_no_independence(self):
        r=F.probability();self.assertEqual(r['R_given_S'],float(Fraction(18,25)));self.assertEqual(r['S_given_R'],float(Fraction(18,30)));self.assertAlmostEqual(r['sequence_probability'],float(Fraction(1,2)*Fraction(1,4)*Fraction(4,5)));self.assertAlmostEqual(r['posteriors'][1]['posterior'],float(Fraction(2,35)));self.assertFalse(r['causal_claim'])
    def test_real_embedding_repeat_gradient_training_and_cold_id_limits(self):
        r=F.embedding();self.assertEqual(r['lookup_one_hot_max_error'],0)
        for i,row in enumerate(r['repeated_id_gradient']):self.assertEqual(row,[4,6] if i==2 else [-1,.5] if i==5 else [0,0])
        for actual,expected in zip(r['first_gradient'],r['manual_gradient']):
            for a,b in zip(actual,expected):self.assertAlmostEqual(a,b,places=12)
        self.assertLess(r['logs'][-1]['loss'],r['initial_loss']);self.assertLess(r['rotation_dot_max_error'],1e-12);self.assertLess(r['rotation_loss_difference'],1e-12)
        self.assertIsNotNone(r['unseen_id']['lookup_error']);self.assertTrue(r['unseen_id']['known_same_topic_encoding_equal']);self.assertEqual(r['after']['holdout_size'],8)

if __name__=='__main__':unittest.main()
