import unittest
import torch
from labs.flash_attention.attention import blocked,naive

torch.set_num_threads(1)
class AttentionTests(unittest.TestCase):
    def inputs(self,n=7,m=7,dtype=torch.float64):
        g=torch.Generator().manual_seed(81)
        return [torch.randn(*s,generator=g,dtype=dtype,requires_grad=True) for s in [(n,4),(m,4),(m,3)]]
    def test_uniform_attention_has_independent_prefix_means(self):
        q=torch.zeros(3,2,dtype=torch.float64); k=q.clone(); v=torch.tensor([[2.],[4.],[9.]],dtype=q.dtype)
        torch.testing.assert_close(blocked(q,k,v,2,True),torch.tensor([[2.],[3.],[5.]],dtype=q.dtype))
    def test_forward_backward_across_blocks_and_dtypes(self):
        for dtype,tol in [(torch.float64,1e-11),(torch.float32,3e-6)]:
            for causal,n,m in [(True,7,7),(False,5,8)]:
                for b in [1,3,16]:
                    q,k,v=self.inputs(n,m,dtype); upstream=torch.linspace(-1,1,n*3,dtype=dtype).reshape(n,3)
                    expected=naive(q,k,v,causal); actual=blocked(q,k,v,b,causal)
                    eg=torch.autograd.grad((expected*upstream).sum(),(q,k,v)); ag=torch.autograd.grad((actual*upstream).sum(),(q,k,v))
                    for a,e in zip([actual,*ag],[expected,*eg]):torch.testing.assert_close(a,e,atol=tol,rtol=tol)
    def test_independent_numerical_jacobian(self):
        self.assertTrue(torch.autograd.gradcheck(lambda q,k,v:blocked(q,k,v,2,True),tuple(self.inputs(3,3)),eps=1e-6,atol=2e-6,rtol=2e-5))
    def test_future_has_no_influence(self):
        q,k,v=self.inputs(); o=blocked(q,k,v,3,True); gradients=torch.autograd.grad(o[0].sum(),(q,k,v))
        self.assertEqual(float(gradients[1][1:].abs().max()),0); self.assertEqual(float(gradients[2][1:].abs().max()),0)
        changed=v.detach().clone();changed[1:]+=100
        torch.testing.assert_close(o[0],blocked(q,k,changed,3,True)[0])
    def test_shifted_logits_stability(self):
        q=torch.full((4,1),1000.,dtype=torch.float64); k=torch.tensor([[1.],[1.001],[1.002],[1.003]],dtype=q.dtype);v=torch.arange(4,dtype=q.dtype)[:,None]
        self.assertFalse(torch.isfinite(torch.exp(q@k.T)).all())
        torch.testing.assert_close(blocked(q,k,v,2),naive(q,k,v),atol=1e-12,rtol=1e-12)
    def test_equal_scores_under_large_shifts(self):
        # With d=1 and both keys 1, dS=[-1/2,1/2] for upstream 1.
        for dtype in (torch.float32, torch.float64):
            for shift in (0., 1e4, 1e8, -1e8):
                for block in (1, 2, 3):
                    with self.subTest(dtype=dtype, shift=shift, block=block):
                        q,k,v = [torch.tensor(x, dtype=dtype, requires_grad=True)
                                 for x in ([[shift]], [[1.],[1.]], [[0.],[2.]])]
                        expected = ([[1.]], [[0.]], [[-shift/2],[shift/2]], [[.5],[.5]])
                        for y in (naive(q,k,v), blocked(q,k,v,block)):
                            actual = (y, *torch.autograd.grad(y.sum(), (q,k,v)))
                            for a,e in zip(actual,expected):
                                torch.testing.assert_close(a, torch.tensor(e,dtype=dtype), atol=0, rtol=0)

    def test_contract_and_saved_state(self):
        q,k,v=self.inputs();saved=[]
        with torch.autograd.graph.saved_tensors_hooks(lambda x:(saved.append(tuple(x.shape)) or x),lambda x:x):blocked(q,k,v,3,True).sum().backward()
        self.assertEqual(saved,[(7,4),(7,4),(7,3),(7,3),(7,),(7,)])
        with self.assertRaises(ValueError):blocked(q,k,v,0)
        with self.assertRaises(ValueError):blocked(q[:2],k,v,2,True)
        with self.assertRaises(ValueError):blocked(q*float('nan'),k,v)
if __name__=='__main__':unittest.main()
