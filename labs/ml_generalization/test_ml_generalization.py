"""Hand-derived values, label interference, projector and partition invariants."""
import copy
import unittest
import numpy as np
import torch
import run
from trees import grow,predict,prune_path,torch_split_scores

class GeneralizationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):torch.set_num_threads(1)

    def test_l1_proximal_step_and_budget_gap(self):
        x=np.array([-1.,1.]);y=np.array([-1.,1.])
        r=run.polyfit(x,y,x,y,1,'l1',.1,.2,1)
        np.testing.assert_allclose(r['theta'],[0,.18],atol=1e-12)
        a=run.a07();self.assertEqual(len(a['members']),162)
        self.assertEqual(len(a['failure_members']),6);self.assertFalse(a['failure_aggregate_allowed'])
        self.assertTrue(all(r['status']=='failed' and r['accepted_steps']<200 for r in a['failure_members']))
        gaps=[r['optimization_gap'] for r in a['optimization_probe']]
        self.assertTrue(gaps[0]>gaps[1]>gaps[2]>=-1e-12)
        xx=np.linspace(-.9,.9,8);yy=run.truth(xx)+run.noise(11,8)
        expected=[-yy.mean()]+[-np.mean(yy*xx**j) for j in [1,2,3]]
        np.testing.assert_allclose(a['torch_first_gradient'],expected,atol=1e-12)

    def test_error_report_keeps_denominators_and_independent_audit(self):
        r=run.a08();self.assertEqual(len(r['error_records']),20)
        self.assertEqual([t['validation']['errors'] for t in r['trials']],[20,20,10,0])
        self.assertTrue(all(t['validation']['n']==40 for t in r['trials']))
        self.assertEqual(r['budget']['candidates_used'],3);self.assertEqual(r['final_test']['n'],40)
        self.assertEqual(r['changed_training_ids'],['T9','T10'])
        train,val,test=run.error_data();before=run.count_fit(train,True,True)
        for row in test:row['reviewed']=1-row['reviewed']
        self.assertEqual(before,run.count_fit(train,True,True))
        future=copy.deepcopy(train);future[0]['input_at']=999
        with self.assertRaises(ValueError):run.count_fit(future,True,True)
        # Fixed observed-vs-reviewed disagreement is not derived from the model's errors.
        self.assertEqual([v['id'] for v in val if v['observed']!=v['reviewed']],['V03','V04'])

    def test_tree_hand_split_pruning_and_two_feature_boundary(self):
        r=run.a09();path=r['pruning_path']
        self.assertEqual(r['tree']['feature'],0);self.assertEqual(r['tree']['threshold'],4.5)
        self.assertEqual([q['leaves'] for q in path],[4,2,1])
        self.assertAlmostEqual(path[1]['alpha'],7/96);self.assertAlmostEqual(path[2]['alpha'],49/144)
        self.assertEqual([q['validation_errors'] for q in path],[2,0,4])
        scores=r['torch_root_candidates'];best=min(scores,key=lambda q:(round(q['weighted_gini'],12),q['feature'],q['threshold']))
        self.assertEqual((best['feature'],best['threshold']),(0,4.5))
        self.assertAlmostEqual(best['weighted_gini'],7/48)
        np.testing.assert_array_equal(r['and_predictions'],[0,0,0,1]);self.assertEqual(r['xor_errors'],2)
        self.assertIsNone(r['xor_no_gain_tree']['feature'])

    def test_boosting_first_round_and_oob_unknown(self):
        r=run.a10();boost=next(m for m in r['members'] if m['mode']=='boosting' and m['depth']==1)
        x,y,_,_=run.ensemble_data();h=boost['history'][0]
        np.testing.assert_allclose(h['first_residual'],y-y.mean())
        self.assertAlmostEqual(h['train_mse'],np.mean((y.mean()+.3*np.array(h['first_tree_prediction'])-y)**2))
        for m in r['members']:
            self.assertEqual(m['cost']['root_training_reads'],16*m['trees'])
            if m['mode'] in ['bagging','forest']:
                count=np.array(m['oob_counts']);self.assertEqual(sum(p is not None for p in m['oob_predictions']),int((count>0).sum()))
                expected_counts=np.array([sum(i not in set(h['draw_indices']) for h in m['history']) for i in range(16)])
                np.testing.assert_array_equal(count,expected_counts)
            else:self.assertIsNone(m['history'][-1]['oob_mse'])
        bag=next(m for m in r['members'] if m['mode']=='bagging' and m['depth']==1)
        forest=next(m for m in r['members'] if m['mode']=='forest' and m['depth']==1 and m['max_features']==1)
        for b,f in zip(bag['history'],forest['history']):np.testing.assert_array_equal(b['draw_indices'],f['draw_indices'])
        self.assertEqual(r['identical_tree_averaging_max_difference'],0.)

    def test_lloyd_paper_step_and_probability_mass(self):
        r=run.a11();h=r['original']['history']
        self.assertEqual(h[0]['sse'],19.);self.assertAlmostEqual(r['original']['sse'],26/3)
        np.testing.assert_allclose(r['original']['centers'],[[5/3,2],[8,6]])
        self.assertAlmostEqual(r['rectangle_bad']['sse'],36.)
        for member in r['runs']+r['scaled']['runs']:
            for draw in member['init']['trace']:
                self.assertAlmostEqual(np.sum(draw['probability']),1.)
                np.testing.assert_allclose(draw['probability'],draw['d2']/draw['total'])
            values=[p['sse'] for p in member['result']['history']]
            self.assertTrue(all(a>=b-1e-12 for a,b in zip(values,values[1:])))
        self.assertEqual(r['empty']['sse'],0.);self.assertEqual(r['empty']['history'][-1]['empty'].tolist(),[1])
        self.assertTrue(r['duplicate_pp']['trace'][0]['degenerate']);self.assertTrue(r['permutation_coassignment_equal'])
        raw=r['runs'][r['selected_by_training_sse']]['result']['labels'];scaled=r['scaled']['runs'][r['scaled']['selected_by_training_sse']]['result']['labels']
        self.assertFalse(np.array_equal(raw[:,None]==raw,scaled[:,None]==scaled))

    def test_pca_low_variance_signal_and_sign_invariance(self):
        r=run.a12();self.assertAlmostEqual(r['pca']['explained_ratio'][0],100/104.01)
        self.assertAlmostEqual(r['train_reconstruction_mse'],4.01/3)
        self.assertEqual((r['full_correct'],r['reduced_correct']),(8,4))
        self.assertLess(r['projector_difference'],1e-12)
        np.testing.assert_array_equal(r['flipped_predictions'],r['reduced_predictions'])
        self.assertLess(r['flipped_reconstruction_difference'],1e-12)
        self.assertTrue(r['standardized_spectrum_tied']);self.assertIsNone(r['constant_data_explained_ratio'])
        p=run.fit_pca(r['train_x'],1);old=copy.deepcopy(p)
        run.pca_transform(r['validation_x']+1000,p)
        np.testing.assert_array_equal(p['mean'],old['mean']);np.testing.assert_array_equal(p['components'],old['components'])

if __name__=='__main__':unittest.main()
