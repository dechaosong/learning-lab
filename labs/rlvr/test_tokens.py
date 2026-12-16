import unittest
import torch
from types import SimpleNamespace
from model import token_logps
from oracle import objective

class TokenTests(unittest.TestCase):
    def test_first_response_uses_last_prompt_logit(self):
        class Toy(torch.nn.Module):
            def forward(self,input_ids,**kwargs):
                table=torch.tensor([[9.,0.,0.,0.],[0.,2.,0.,0.],[0.,0.,3.,0.],[0.,0.,0.,9.]])
                return SimpleNamespace(logits=table.unsqueeze(0))
        values=token_logps(Toy(),[0,0],[1,2])
        self.assertEqual(len(values),2)
        self.assertAlmostEqual(float(values[0]),float(torch.log_softmax(torch.tensor([0.,2.,0.,0.]),0)[1]))
        self.assertAlmostEqual(float(values[1]),float(torch.log_softmax(torch.tensor([0.,0.,3.,0.]),0)[2]))
    def test_loss_gradient_matches_independent_finite_difference(self):
        current=torch.tensor([-.8,-.9],requires_grad=True);old=torch.tensor([-1.,-1.]);ref=torch.tensor([-1.1,-1.2]);a=.5
        ratio=torch.exp(current-old);delta=ref-current
        loss=(-torch.minimum(ratio*a,ratio.clamp(.8,1.2)*a)+.02*(torch.exp(delta)-delta-1)).mean();loss.backward()
        row={'old_logps':old.tolist(),'reference_logps':ref.tolist(),'response_mask':[1,1],'advantage':a}
        x=current.detach().tolist();epsilon=1e-5
        for i in range(2):
            plus=x[:];minus=x[:];plus[i]+=epsilon;minus[i]-=epsilon
            estimate=(objective([row],[plus])['loss']-objective([row],[minus])['loss'])/(2*epsilon)
            self.assertAlmostEqual(float(current.grad[i]),estimate,places=5)
if __name__=='__main__':unittest.main()
