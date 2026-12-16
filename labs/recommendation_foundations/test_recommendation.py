import copy
import unittest
import numpy as np
import torch
import run

class RecommendationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):torch.set_num_threads(1)

    def test_event_binding_maturity_and_late_arrival(self):
        r=run.c01();lookup=lambda name,e:next(s for s in r[name]['samples'] if s['exposure']==e)
        self.assertEqual(lookup('unsafe_assumed_complete','E4')['label'],0)
        self.assertIsNone(lookup('delayed','E4')['label'])
        self.assertEqual(lookup('settled','E4')['label'],1)
        self.assertEqual(lookup('settled','E4')['support_event_ids'],['LATE'])
        self.assertEqual((r['clean_original']['positive_n'],r['clean_original']['mature_n']),(2,4))
        self.assertEqual(r['corrupt']['duplicates'],1)
        self.assertNotIn('E1',[s['exposure'] for s in r['corrupt']['samples']])
        self.assertIn('BAD',[s['id'] for s in r['corrupt']['issues']])
        self.assertTrue(all(s['status']=='no_valid_exposure_unknown' for s in r['settled']['unknown']))

    def test_complete_task_denominator_and_leakage(self):
        m=run.ranking_metrics(['B','D','A','E','C'],{'D':2,'E':1},3,['A','B','C','D','E'])
        self.assertEqual(m['recall'],.5);self.assertAlmostEqual(m['ndcg'],(3/np.log2(3))/(3+1/np.log2(3)))
        r=run.c02();self.assertNotIn('late-before-cut',r['training_ids'])
        self.assertEqual(r['full_test_summary']['scored_queries'],2);self.assertEqual(r['full_test_summary']['total_queries'],3)
        self.assertEqual(r['lost_positive']['within_candidate']['ndcg'],1)
        self.assertEqual(r['lost_positive']['end_to_end']['recall'],.5)
        self.assertAlmostEqual(r['lost_positive']['end_to_end']['ndcg'],1/(3+1/np.log2(3)))
        self.assertIsNone(run.ranking_metrics(['A'],{},1,['A'])['recall'])
        with self.assertRaises(ValueError):run.ranking_metrics(['A','A'],{'A':1},1,['A'])

    def test_baseline_profile_and_cold_start(self):
        r=run.c03();get=lambda u,m:next(x for x in r['rows'] if x['user']==u and x['method']==m)
        np.testing.assert_array_equal(get('u1','content')['profile'],[1,.5,0])
        self.assertEqual(get('u1','content')['ranking'],['F','E','B'])
        self.assertAlmostEqual(get('u1','content')['scores']['E'],1/np.sqrt(2.5))
        self.assertEqual(get('new','content')['fallback'],'new_user');self.assertEqual(get('u0','content')['fallback'],'zero_profile')
        self.assertEqual(get('new','content')['scores'],get('new','recent')['scores'])
        self.assertEqual(get('u0','content')['scores'],get('u0','recent')['scores'])
        self.assertNotIn('X',r['counts']);self.assertIn('Z',get('u1','content')['undefined_items'])
        self.assertEqual(get('u1','popular')['history'],get('u1','recent')['history'])

    def test_sparse_neighbor_graph_before_history(self):
        r=run.c04();s=2/np.sqrt(6)
        self.assertAlmostEqual(r['user'][2]['score'],s/(s+.5))
        self.assertAlmostEqual(r['item'][3]['score'],(1/np.sqrt(6))/(.5+1/np.sqrt(6)))
        self.assertEqual(r['wrong_history_first'][2]['score'],1.)
        self.assertEqual(r['user'][4]['status'],'no_support');self.assertEqual(r['item'][4]['status'],'no_neighbors')
        self.assertTrue(all(x['score'] is None for x in r['cold_user']))
        np.testing.assert_array_equal(r['torch_user_overlap'],np.array([[2,2,1,1,0],[2,3,1,2,0],[1,1,2,1,0],[1,2,1,3,0],[0,0,0,0,0]]))

    def test_explicit_mf_hand_gradient_mask_and_zero(self):
        r=run.c05();first=r['correct']['first']
        np.testing.assert_allclose(first['gp'],[[-.9,-67/60],[-29/120,-29/60]],atol=1e-12)
        np.testing.assert_allclose(first['gq'],[[-11/15,-19/60],[-.575,-.65],[.1,0]],atol=1e-12)
        np.testing.assert_allclose(first['gp'],r['analytic_gp'],atol=1e-12)
        np.testing.assert_allclose(first['gq'],r['analytic_gq'],atol=1e-12)
        self.assertAlmostEqual(first['loss'],2.05625)
        self.assertTrue(torch.equal(r['zero']['p'],torch.zeros_like(r['zero']['p'])))
        self.assertGreater(r['correct']['history'][-1]['holdout_rmse'],r['correct']['history'][0]['holdout_rmse'])
        self.assertFalse(torch.allclose(r['correct']['p'],r['missing_mask']['p']))
        with self.assertRaises(ValueError):run.mf_loss(first['p'],first['q'],[],.1)

    def test_shared_bpr_chain_rule_sampling_and_pairing(self):
        p=torch.tensor([[1.,2.]],dtype=run.DT,requires_grad=True);q=torch.tensor([[2.,1.],[1.,0.],[0.,1.]],dtype=run.DT,requires_grad=True)
        row=dict(user=0,positive=0,negative=[1,2]);loss=run.shared_objective(p,q,row,'bpr');gp,=torch.autograd.grad(loss,p)
        expected=.5*((np.array([1.,0.])-np.array([2.,1.]))/(1+np.exp(3))+(np.array([0.,1.])-np.array([2.,1.]))/(1+np.exp(2)))
        np.testing.assert_allclose(gp,[expected],atol=1e-12)
        self.assertAlmostEqual(loss.item(),.5*(np.log1p(np.exp(-3))+np.log1p(np.exp(-2))))
        r=run.c06();self.assertEqual(len(r['runs']),18);self.assertTrue(all(x['effective_updates']==100 and x['failure'] is None for x in r['runs']))
        for sampler,seq in r['sequences'].items():
            for row in seq:
                self.assertEqual(len(set(row['negative'])),2)
                self.assertTrue(all(r['matrix'][row['user'],i]==0 for i in row['negative']))
                for d in row['draws']:self.assertAlmostEqual(sum(d['probabilities']),1.)
            for seed in [11,22,33]:
                paired=[m for m in r['runs'] if m['sampler']==sampler and m['seed']==seed]
                self.assertEqual(len({m['initial_sha256'] for m in paired}),1);self.assertEqual(len({m['sampling_sha256'] for m in paired}),1)
        self.assertTrue(any(d['sampled_as_negative'] for d in r['false_negative_diagnostics']['uniform']))
        # Configured budget really controls sequence length; no copied hard-coded update ledger.
        changed=copy.deepcopy(run.PROTOCOL);changed['ranking']['gain']='linear'
        with self.assertRaises(ValueError):run.validate_protocol(changed)
        cfg=dict(run.PROTOCOL['objectives'],steps=3,negative_count=1)
        self.assertEqual(len(run.sampling_sequence(r['matrix'],'uniform',cfg)),3)

if __name__=='__main__':unittest.main()
