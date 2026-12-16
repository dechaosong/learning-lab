import unittest
import math
from data import ROWS
from rewards import strict_reward,bad_reward
from oracle import correct,group_advantages,objective
from foundations import estimate,gae,experiment

class RLVRMathTests(unittest.TestCase):
    def test_trajectory_and_gae_independent_values(self):
        self.assertEqual(estimate([[(0,0,4.2),(1,1,4)]],'value'),[-.8500000000000001,.8,0])
        self.assertAlmostEqual(gae([0,1],[.4,.6])[0],.428)
        self.assertAlmostEqual(gae([0,1],[.4,.6],lam=1)[0],.5)
        report=experiment();self.assertIsNone(report['support_failure']['importance_weight_for_action_1'])
        for row in report['root_gradient_variance']:self.assertEqual(row['baselines']['return_dependent']['mean'],0)
    def test_reward_independent_and_adversarial(self):
        task=ROWS[0]
        for text in ['5',' 5\n']:self.assertEqual(strict_reward(task,text),1);self.assertTrue(correct('T1',text))
        for text in ['05','5 5','15','5 or 6','<answer>5</answer><answer>6</answer>','５','NaN','']:
            self.assertEqual(strict_reward(task,text),0);self.assertFalse(correct('T1',text))
        self.assertGreater(bad_reward(task,'<answer>15</answer>'*4),1)
    def test_population_variance_zero_and_group_bias_boundary(self):
        r=group_advantages([0,1,1,1]);self.assertAlmostEqual(r['std'],math.sqrt(3)/4)
        self.assertAlmostEqual(r['advantages'][0],-math.sqrt(3))
        self.assertTrue(group_advantages([1,1,1,1])['zero_variance'])
        self.assertEqual(group_advantages([0,0,0,0])['advantages'],[0,0,0,0])
    def test_positive_negative_clip_and_response_reduction(self):
        rows=[{'old_logps':[math.log(.2)],'reference_logps':[math.log(.2)],'response_mask':[1],'advantage':2},
              {'old_logps':[math.log(.2)]*3,'reference_logps':[math.log(.2)]*3,'response_mask':[1]*3,'advantage':-2}]
        result=objective(rows,[[math.log(.3)],[math.log(.1)]*3],beta=0)
        self.assertAlmostEqual(result['loss'],(-2.4+1.6)/2)
        self.assertEqual(result['clipped_tokens'],4)
        # Global-token mean would be (-2.4+3*1.6)/4 = .6, not this response mean -.4.
        self.assertNotAlmostEqual(result['loss'],.6)
    def test_prompt_padding_and_shape_failures(self):
        row={'old_logps':[0,math.log(.5)],'reference_logps':[0,math.log(.5)],'response_mask':[0,1],'advantage':1}
        self.assertAlmostEqual(objective([row],[[999,math.log(.5)]])['loss'],-1)
        with self.assertRaises(ValueError):objective([row],[[0]])
        row['response_mask']=[0,0]
        with self.assertRaises(ValueError):objective([row],[[0,0]])

if __name__=='__main__':unittest.main()
