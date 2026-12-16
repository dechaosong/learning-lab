import copy
import json
import math
from pathlib import Path
import tempfile
import unittest
import numpy as np
import torch
from torch.nn import functional as F
from models import FM, Towers, SequenceModel, sequence_loss, build_index, load_index, rank, clusters, approximate
from run import dataset, tensor, fm_gradient_probe, sequence_probes, rerank, ips_estimate, fit_candidates


class IndependentChecks(unittest.TestCase):
    def setUp(self):
        torch.set_default_dtype(torch.float64); torch.set_num_threads(1)

    def test_fm_explicit_pairs_and_finite_difference(self):
        torch.manual_seed(4); m=FM(); x=tensor([[1,2,0,-1.]])
        expected=m.linear(x).squeeze(-1)
        for i in range(4):
            for j in range(i+1,4): expected=expected+(m.v[i]*m.v[j]).sum()*x[0,i]*x[0,j]
        torch.testing.assert_close(m(x),expected)
        m(x).sum().backward(); actual=float(m.v.grad[1,0]); old=float(m.v.data[1,0]); eps=1e-6
        with torch.no_grad():
            m.v[1,0]=old+eps;plus=float(m(x));m.v[1,0]=old-eps;minus=float(m(x))
        self.assertAlmostEqual(actual,(plus-minus)/(2*eps),places=8)
        probe=fm_gradient_probe();self.assertLess(probe['max_gradient_error'],1e-12);self.assertEqual(probe['zero_factor_gradient_norm'],0)

    def test_exact_index_full_probe_and_identity(self):
        torch.manual_seed(1);m=Towers();items=tensor(dataset(4)['tower_items'])
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'i.npz';build_index(m,items,path);v=load_index(m,items,path)
            q=np.array([.3,-.2,.8,.1]);scores=[sum(float(a)*float(b) for a,b in zip(row,q)) for row in v]
            expected=sorted(range(len(v)),key=lambda i:(-scores[i],i))[:5]
            centers,labels=clusters(v);self.assertEqual(approximate(q,v,centers,labels,5,4)[0],expected)
            changed=items.clone();changed[0,0]+=.1
            with self.assertRaises(ValueError):load_index(m,changed,path)
            with torch.no_grad():m.item.weight[0,0]+=.1
            with self.assertRaises(ValueError):load_index(m,items,path)

    def test_sequence_visibility_padding_and_loss_denominator(self):
        torch.manual_seed(3);m=SequenceModel();p=sequence_probes(m)
        self.assertEqual(p['causal_future_max_difference'],0);self.assertEqual(p['inserted_padding_max_difference'],0)
        self.assertGreater(p['unmasked_future_max_difference'],1e-5)
        a=tensor([[1,2,3]],True);y=tensor([[2,3,4]],True)
        padded=tensor([[1,2,3,0,0]],True);target=tensor([[2,3,4,0,0]],True)
        torch.testing.assert_close(sequence_loss(m,a,y),sequence_loss(m,padded,target))
        with self.assertRaises(ValueError):sequence_loss(m,tensor([[0]],True),tensor([[0]],True))
        pool=SequenceModel(False);torch.testing.assert_close(pool(a)[:,-1],pool(a.flip(1))[:,-1])

    def test_test_labels_do_not_select_hyperparameters(self):
        protocol=json.loads((Path(__file__).parent/'protocol.json').read_text());protocol['steps']=3;protocol['parameter_seeds']=[11]
        d=dataset(5);a,_=fit_candidates('tower',d,protocol)
        changed=copy.deepcopy(d);changed['tower_labels'][80:]=[0]*16;b,_=fit_candidates('tower',changed,protocol)
        self.assertEqual(a['grid'],b['grid']);self.assertEqual(a['selected_lr'],b['selected_lr'])
        self.assertEqual(len(a['trials']),2)

    def test_reranking_counterexample_and_capacity_certificate(self):
        items=json.loads((Path(__file__).parent/'reranking.json').read_text())['items']
        r=rerank(items,5);self.assertAlmostEqual(r['gap'],.04,places=12)
        short=rerank(items,6,cap=1);self.assertEqual(short['capacity'],4);self.assertEqual(len(short['greedy']),4)
        self.assertTrue(all(v<=1 for v in short['certificate']['publishers'].values()))
        self.assertEqual(rerank(items,3,min_rel=1)['capacity'],0)

    def test_ips_known_expectation_and_unsupported_policy(self):
        # 200 equally weighted population atoms: each context100; B exposed10/90 times.
        # Context0 B rewards8/10; context1 B rewards36/90. Remaining events A.
        logs=[]
        for p,matched,successes in [(.1,10,8),(.9,90,36)]:
            logs += [{'prob_b':p,'action':1,'reward':int(i<successes)} for i in range(matched)]
            logs += [{'prob_b':p,'action':0,'reward':0} for _ in range(100-matched)]
        self.assertAlmostEqual(ips_estimate(logs)['estimate'],.6)
        self.assertAlmostEqual(sum(r['reward'] for r in logs)/100,.44)
        self.assertIsNone(ips_estimate([{'prob_b':0,'action':0,'reward':1}])['estimate'])
        rare=[{'prob_b':.01,'action':int(i==0),'reward':int(i==0)} for i in range(100)]
        self.assertEqual(ips_estimate(rare)['estimate'],1);clipped=ips_estimate(rare,10);self.assertAlmostEqual(clipped['estimate'],.1);self.assertEqual(clipped['max_weight'],10.0)
        mixed=[{'prob_b':.01,'action':1,'reward':1},{'prob_b':.5,'action':1,'reward':1}]
        clipped_mixed=ips_estimate(mixed,10)
        self.assertEqual(clipped_mixed['max_weight'],10.0)
        self.assertAlmostEqual(clipped_mixed['ess'],12.0**2/(10.0**2+2.0**2))


if __name__=='__main__':unittest.main()
