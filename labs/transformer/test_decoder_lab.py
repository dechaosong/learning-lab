import copy
import math
from pathlib import Path
import tempfile
import unittest
import torch
from torch.nn import functional as F
from decoder_lab import Config, Decoder, Attention, dataset, batch, optimizer, update, evaluate, save, snapshot_after_step, resume_check, causal_cache_checks, baseline, paper_forward

class DecoderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        torch.set_num_threads(1)
        torch.use_deterministic_algorithms(True)

    def setUp(self):
        torch.manual_seed(23)

    def test_split_and_shift(self):
        d=dataset()
        self.assertEqual(len(d['train']),18)
        self.assertEqual(len(d['validation']),6)
        self.assertFalse({r['template'] for r in d['train']} & {r['template'] for r in d['validation']})
        x,y=batch([d['train'][0]])
        self.assertEqual(x.tolist(),[[0,10,2,3,4,5,6,7,8,9]])
        self.assertEqual(y.tolist(),[[10,2,3,4,5,6,7,8,9,1]])
        self.assertEqual(float(F.cross_entropy(torch.zeros(3,13,dtype=torch.float64),torch.tensor([0,1,2]))),math.log(13))

    def test_attention_independent_reference(self):
        # q=k=0 -> uniform allowed weights; v=input; identity output. Average is hand-computable.
        a=Attention(Config(width=2,heads=1)).double()
        with torch.no_grad():
            a.qkv.weight.zero_()
            a.qkv.weight[4:]=torch.eye(2,dtype=torch.float64)
            a.out.weight.copy_(torch.eye(2,dtype=torch.float64))
        x=torch.tensor([[[2.,0.],[0.,4.],[4.,2.]]],dtype=torch.float64)
        actual,_=a(x)
        torch.testing.assert_close(actual,torch.tensor([[[2.,0.],[1.,2.],[2.,2.]]],dtype=torch.float64),atol=1e-12,rtol=0)

    def test_parameter_formula_and_head_freezing(self):
        c=Config()
        model=Decoder(c)
        expected=2*c.vocab*c.width+c.context*c.width+c.layers*(4*c.width*c.width+2*c.width*c.ff+c.ff+c.width+4*c.width)+2*c.width
        self.assertEqual(sum(p.numel() for p in model.parameters()),expected)
        before=copy.deepcopy(model.state_dict())
        opt=optimizer(model,'head-only')
        r=update(model,opt,torch.Generator().manual_seed(42),0)
        self.assertEqual(set(r['gradients']),{'head.weight'})
        for n,p in model.state_dict().items():
            self.assertEqual(torch.equal(before[n],p),n!='head.weight')

    def test_causal_cache_and_fault(self):
        checks=causal_cache_checks(Decoder())
        self.assertEqual(checks['past_logits_change'],0.)
        self.assertGreater(checks['missing_mask_leak'],1e-8)

    def test_chunk_cache_offsets_and_context_limit(self):
        model=Decoder(Config(width=16,heads=2,layers=2,ff=32)).eval()
        x,_=batch(dataset()['train'][:2])
        with torch.no_grad():
            whole,_=model(x)
            a,cache=model(x[:,:3])
            b,cache=model(x[:,3:7],cache)
            c,cache=model(x[:,7:],cache)
        torch.testing.assert_close(torch.cat([a,b,c],1),whole,atol=2e-5,rtol=1e-6)
        self.assertEqual(cache[0][0].shape,(2,2,10,8))
        with self.assertRaises(ValueError):model(x,caches=[])
        with self.assertRaises(ValueError):model(x,cache)

    def test_all_parameters_get_gradients_and_single_batch_overfits(self):
        model=Decoder(Config(width=16,heads=2,layers=1,ff=32))
        opt=optimizer(model,'full')
        rng=torch.Generator().manual_seed(42)
        rows=dataset()['train'][:1]
        before=evaluate(model,rows)['nll']
        for step in range(180):
            r=update(model,opt,rng,step,rows)
        self.assertEqual(len(r['gradients']),len(list(model.parameters())))
        after=evaluate(model,rows)['nll']
        self.assertLess(after,.08)
        self.assertLess(after,before/10)

    def test_fresh_process_resume(self):
        model=Decoder(Config(width=16,heads=2,layers=1,ff=32))
        opt=optimizer(model,'full')
        rng=torch.Generator().manual_seed(42)
        update(model,opt,rng,0)
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'checkpoint.pt'
            save(path,model,opt,rng,1,'full')
            reference = snapshot_after_step(model,opt,rng,1)
            self.assertLessEqual(resume_check(path,Path(d),reference)['max_abs_difference'],1e-7)
            # Simulate loading weights and RNG but discarding AdamW history.
            broken = torch.load(path, weights_only=True)
            broken['optimizer']['state'].clear()
            torch.save(broken,path)
            with self.assertRaisesRegex(AssertionError,'Continuation mismatch'):
                resume_check(path,Path(d),reference)

    def test_paper_structure(self):
        report=paper_forward()
        self.assertEqual(report['norm'],'Post-Norm')
        self.assertEqual(report['logits'],[1,3,13])
        self.assertTrue(math.isfinite(report['loss']))
        self.assertLessEqual(report['source_padding_invariance'],1e-6)
        self.assertLessEqual(report['target_causal_invariance'],1e-6)

    def test_baseline_uses_only_training_counts(self):
        a=baseline([{'ids':[0,2,1]}],[{'ids':[0,2]}])
        # observed count=1 plus Laplace 1: P(2|0)=2/(13+1).
        self.assertAlmostEqual(a['nll'],-math.log(2/14),places=12)

if __name__=='__main__':
    unittest.main()
