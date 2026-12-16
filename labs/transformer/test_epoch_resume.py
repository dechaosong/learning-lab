import tempfile
from pathlib import Path
import unittest
import torch
from epoch_resume import EpochSampler,check
from decoder_lab import Config,Decoder,optimizer,dataset,batch,loss

class EpochResumeTests(unittest.TestCase):
    def test_tail_kept_once_then_reshuffle(self):
        s=EpochSampler();batches=[s.next() for _ in range(3)]
        self.assertEqual([len(ids) for ids,_ in batches],[8,8,2])
        self.assertEqual(sorted(sum([ids for ids,_ in batches],[])),list(range(18)))
        first_order=s.order[:];_,epoch=s.next();self.assertEqual(epoch,1);self.assertNotEqual(s.order,first_order)
    def test_multistep_new_process(self):
        torch.set_num_threads(1)
        with tempfile.TemporaryDirectory() as d:self.assertLessEqual(check(Path(d))['max_abs_difference'],1e-7)
    def test_zero_gradient_row_is_legal_and_optimizer_membership_is_complete(self):
        torch.manual_seed(23);model=Decoder(Config(width=16,heads=2,layers=1,ff=32));opt=optimizer(model,'full')
        self.assertEqual({id(p) for p in model.parameters() if p.requires_grad},{id(p) for group in opt.param_groups for p in group['params']})
        x,y=batch(dataset()['train'][:1]);loss(model,x,y).backward()
        # EOS is a target but not an INPUT embedding row. Untied head permits exact zero here.
        self.assertTrue(torch.equal(model.embedding.weight.grad[1],torch.zeros_like(model.embedding.weight.grad[1])))
        self.assertGreater(float(model.head.weight.grad[1].abs().sum()),0.)
        # Padding is a separate explicit framework contract, not a pretend feature of this equal-length model.
        embedding=torch.nn.Embedding(4,3,padding_idx=0);embedding(torch.tensor([0,2])).sum().backward()
        self.assertTrue(torch.equal(embedding.weight.grad[0],torch.zeros(3)))
        self.assertTrue(torch.equal(embedding.weight.grad[2],torch.ones(3)))
if __name__=='__main__':unittest.main()
