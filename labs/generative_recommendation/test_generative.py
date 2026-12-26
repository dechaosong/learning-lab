import copy
import json
import math
from pathlib import Path
import unittest
import numpy as np
import torch
from core import TinyGenerator,batch_logps,path_logp,full_paths,residual_quantize,stable_mapping,version_guard,preference_loss
from run import count_paths,enumerate_unconstrained,validate_protocol
ROOT=Path(__file__).parent


class GenerativeChecks(unittest.TestCase):
    def setUp(self):
        torch.set_default_dtype(torch.float64);torch.set_num_threads(1);torch.manual_seed(7)
        self.fixture=json.loads((ROOT/'fixtures.json').read_text());self.mapping={i['id']:i['code'] for i in self.fixture['items']}

    def test_count_model_matches_existing_independent_js_reference(self):
        computed=count_paths(self.fixture)
        for context in ['S','N']:
            reference={r['id']:r['probability'] for r in self.fixture['count_reference'][context]}
            for row in computed[context]:self.assertAlmostEqual(row['probability'],reference[row['item']],places=14)

    def test_probe_splits_do_not_change_holdout_or_parameters(self):
        from run import history_probes
        from core import state_digest
        m=TinyGenerator(['0','1','EOS'])
        before=state_digest(m);fixture=copy.deepcopy(self.fixture)
        result=history_probes(m,fixture,self.mapping)
        self.assertEqual(before,state_digest(m));self.assertEqual(fixture,self.fixture)
        self.assertEqual([r['n'] for r in result.values()],[1,4])
        for group in result.values():
            positions=[order.index(q['target']) for q,order in zip(group['requests'],group['orders'])]
            self.assertEqual(group['hits'],sum(i<2 for i in positions))
            self.assertAlmostEqual(group['macro_ndcg_at_2'],sum(1/math.log2(i+2) for i in positions if i<2)/len(positions))
            self.assertTrue(all(q['time']>50 for q in group['requests']))

    def test_response_supervision_and_chain_rule(self):
        m=TinyGenerator(['0','1','EOS']);lp,mask,labels,inputs=batch_logps(m,self.fixture['train'],self.mapping)
        self.assertEqual(int(mask.sum()),24*3+6);self.assertEqual(inputs[0,0],m.bos);self.assertEqual(labels[0].tolist(),[0,0,2,-100])
        row=self.fixture['train'][0];path=path_logp(m,row['history'],self.mapping[row['target']]+['EOS'])
        self.assertAlmostEqual(float(lp[0].sum().detach()),path['logp'],places=12)
        self.assertAlmostEqual(path['probability'],math.prod(math.exp(r['raw_logp']) for r in path['steps']),places=12)
        self.assertNotAlmostEqual(path['logp'],path['logp']/3)

    def test_raw_mass_partition_and_trie_renormalization_change_objective(self):
        m=TinyGenerator(['0','1','EOS']);r=enumerate_unconstrained(m,['A','B'],self.mapping)
        self.assertAlmostEqual(r['mass_total'],1,places=12);self.assertAlmostEqual(r['valid_mass']+r['invalid_ended_mass']+r['unfinished_mass'],1,places=12)
        class Fixed:
            vocabulary=['0','1','EOS']
            def log_probs(self,history,prefix):
                p={():[.4,.5,.1],('0',):[.05,.05,.9],('1',):[.1,.8,.1],('1','0'):[.05,.05,.9]}[tuple(prefix)]
                return torch.tensor(p).log()
        mapping={'A':['0'],'B':['1','0']};raw=full_paths(Fixed(),[],mapping);renorm=full_paths(Fixed(),[],mapping,'renormalized')
        self.assertEqual(raw[0]['item'],'A');self.assertEqual(renorm[0]['item'],'B')
        self.assertAlmostEqual(raw[0]['probability'],.36);self.assertAlmostEqual(raw[1]['probability'],.045);self.assertAlmostEqual(sum(r['probability'] for r in renorm),1)

    def test_rq_hand_geometry_and_frozen_training_boundary(self):
        x=np.array([[0,0],[0,2],[8,0],[8,2],[5,1.]],float)
        r=residual_quantize(x,train_count=4)
        np.testing.assert_allclose(r['books'][0],[[0,1],[8,1]])
        np.testing.assert_allclose(r['reconstruction'][:4],x[:4]);np.testing.assert_allclose(r['reconstruction'][4],[8,0])
        changed=x.copy();changed[4]=[100,100];r2=residual_quantize(changed,train_count=4)
        self.assertEqual(r['books'],r2['books'])

    def test_stable_collision_suffix_and_version_rejection(self):
        m,registry=stable_mapping(['B','D'],[[0,0],[0,0]])
        newer,_=stable_mapping(['A','B','D'],[[0,0]]*3,registry)
        self.assertEqual(newer['B'],m['B']);self.assertEqual(newer['D'],m['D']);self.assertEqual(newer['A'],['0','0','s2'])
        base={k:'v1' for k in ['model_sha','vocab_sha','codebook_sha','mapping_sha','catalog_sha']}
        for k in base:
            with self.assertRaises(ValueError):version_guard(base,{**base,k:'v2'})

    def test_dpo_frozen_reference_and_parameter_gradient(self):
        m=TinyGenerator(['0','1','EOS']);ref=copy.deepcopy(m).requires_grad_(False)
        pairs=[{'history':['A','B'],'chosen':'C','rejected':'E'}]
        loss=preference_loss(m,ref,pairs,self.mapping,'dpo',.2);self.assertAlmostEqual(float(loss.detach()),math.log(2),places=12);loss.backward()
        self.assertTrue(all(p.grad is None for p in ref.parameters()))
        actual=float(m.head.bias.grad[0]);old=float(m.head.bias.data[0]);eps=1e-5
        with torch.no_grad():
            m.head.bias[0]=old+eps;plus=float(preference_loss(m,ref,pairs,self.mapping,'dpo',.2));m.head.bias[0]=old-eps;minus=float(preference_loss(m,ref,pairs,self.mapping,'dpo',.2));m.head.bias[0]=old
        self.assertAlmostEqual(actual,(plus-minus)/(2*eps),places=8)
        m.zero_grad();preference_loss(m,ref,pairs,self.mapping,'dpo',0).backward()
        self.assertEqual(sum(float(p.grad.abs().sum()) for p in m.parameters()),0.)

    def test_protocol_rejects_unsupported_reductions(self):
        p=json.loads((ROOT/'protocol.json').read_text());validate_protocol(p)
        with self.assertRaises(ValueError):validate_protocol({**p,'loss_reduction':'mean sequence score'})
        with self.assertRaises(ValueError):validate_protocol({**p,'steps':0})

if __name__=='__main__':unittest.main()
