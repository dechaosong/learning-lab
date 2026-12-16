import copy
import math
from pathlib import Path
import json
import unittest
import torch
from torch import nn
from common import digest
from data import split_check,RM_ROWS,DPO_ROWS
from oracle import bt,dpo,strict_correct
from rm import RewardModel,pair_loss
from dpo import batch_logps,validate_cache,objective

class PreferenceTests(unittest.TestCase):
    def test_scalar_targets_and_beta_derivative(self):
        self.assertAlmostEqual(bt(math.log(3),0)['probability'],.75)
        result=dpo([math.log(.4)],[math.log(.2)],[math.log(.25)],[math.log(.25)])
        self.assertAlmostEqual(result['delta'],math.log(2));self.assertAlmostEqual(result['loss'],.6590902676111635)
        x=torch.tensor([[math.log(.4),math.log(.2)]],dtype=torch.float64,requires_grad=True);ref=torch.tensor([[math.log(.25),math.log(.25)]],dtype=torch.float64)
        loss=objective(x,ref,.1);loss.backward();expected=-.1/(1+math.exp(.1*math.log(2)))
        self.assertAlmostEqual(float(x.grad[0,0]),expected);self.assertAlmostEqual(float(x.grad[0,1]),-expected)
    def test_neural_reward_gradient_independent_finite_difference(self):
        torch.manual_seed(41);model=RewardModel().double();row=RM_ROWS[0];loss=pair_loss(model,row);loss.backward();p=model.head[0].weight;analytic=float(p.grad[0,0]);initial=float(p[0,0].detach());eps=1e-5
        with torch.no_grad():
            p[0,0]=initial+eps;plus=float(pair_loss(model,row));p[0,0]=initial-eps;minus=float(pair_loss(model,row));p[0,0]=initial
        self.assertAlmostEqual(analytic,(plus-minus)/(2*eps),places=8)
    def test_true_batch_mask_excludes_prompt_padding_includes_eos(self):
        class LM(nn.Module):
            def forward(self,input_ids,attention_mask,use_cache):
                logits=torch.arange(6,dtype=torch.float64).repeat(*input_ids.shape,1)
                return type('Output',(),{'logits':logits})()
        encoded=[{'chosen':{'full_ids':[0,1,2,5],'response_mask':[0,0,1,1]},'rejected':{'full_ids':[0,1,4,3,5],'response_mask':[0,0,1,1,1]}}]
        sums,logs,masks=batch_logps(LM(),encoded,5);denom=sum(math.exp(x) for x in range(6))
        self.assertAlmostEqual(float(sums[0,0]),2+5-2*math.log(denom));self.assertEqual([len(x) for x in logs],[2,3]);self.assertEqual(masks['padding_tokens'],1);self.assertEqual(masks['effective_response_tokens'],5)
    def test_cache_identity_and_corruption_refuse(self):
        binding={'template':'A','response':'EOS'};logs={'x':[1,2]};cache={'binding':binding,'binding_sha256':digest(binding),'token_logps':logs,'values_sha256':digest(logs)}
        validate_cache(cache,binding)
        with self.assertRaises(ValueError):validate_cache(cache,{'template':'B','response':'EOS'})
        cache['token_logps']['x'][0]=3
        with self.assertRaises(ValueError):validate_cache(cache,binding)
    def test_split_leak_and_strict_oracle(self):
        split_check(RM_ROWS);split_check(DPO_ROWS);bad=copy.deepcopy(RM_ROWS);bad.append({**bad[0],'split':'test'})
        with self.assertRaises(ValueError):split_check(bad)
        self.assertFalse(strict_correct('DH1','1 + 2 = 3'));self.assertTrue(strict_correct('DH1','3'))

if __name__=='__main__':unittest.main()
