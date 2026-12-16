import copy
import unittest
import torch
from profile_step import storage_bytes,memory_state,forward_loss,Decoder,Config,optimizer,dataset,batch
from ddp_token_weights import sampler_audit

class TrainingSystemsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):torch.set_num_threads(1)
    def test_storage_deduplicates_alias_views(self):
        x=torch.zeros(10,dtype=torch.float32)
        self.assertEqual(storage_bytes([x,x[:2],x]),40)
    def test_adamw_tensor_bytes_include_scalar_steps(self):
        m=Decoder(Config(width=8,heads=2,layers=1,ff=16));op=optimizer(m,'full')
        before=memory_state(m,op);self.assertEqual(before['gradient_bytes'],0);self.assertEqual(before['optimizer_tensor_bytes'],0)
        x,y=batch(dataset()['train'][:2]);forward_loss(m,x,y).backward();op.step();after=memory_state(m,op)
        p=sum(x.numel() for x in m.parameters());n=len(list(m.parameters()))
        self.assertEqual(after['parameter_bytes'],4*p);self.assertEqual(after['gradient_bytes'],4*p);self.assertEqual(after['optimizer_tensor_bytes'],8*p+4*n)
    def test_recompute_preserves_gradients(self):
        torch.manual_seed(31);a=Decoder(Config(width=8,heads=2,layers=1,ff=16));b=copy.deepcopy(a);x,y=batch(dataset()['train'][:2])
        forward_loss(a,x,y,False).backward();forward_loss(b,x,y,True).backward()
        for p,q in zip(a.parameters(),b.parameters()):torch.testing.assert_close(p.grad,q.grad,atol=1e-6,rtol=1e-6)
    def test_sampler_tail_and_epoch_contract(self):
        r=sampler_audit();pad=r['drop_last_false'];drop=r['drop_last_true']
        self.assertEqual(pad[0]['observed_count'],6);self.assertEqual(pad[0]['unique_count'],5);self.assertEqual(len(pad[0]['duplicates']),1)
        self.assertEqual(drop[0]['observed_count'],4);self.assertEqual(len(drop[0]['omitted']),1)
        self.assertNotEqual(pad[0]['rank_ids'],pad[1]['rank_ids'])
    def test_unequal_rank_means_are_not_global_mean(self):
        # Independent scalar squared-error example: w=0, targets1 and3/5/7.
        local=[-2.,-10.];self.assertEqual(sum(local)/2,-6.);self.assertEqual((local[0]*1+local[1]*3)/4,-8.)
if __name__=='__main__':unittest.main()
