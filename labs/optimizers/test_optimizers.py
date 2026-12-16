"""Independent mathematical invariants and real-framework integration checks."""
import copy
import math
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import torch
import train

class OptimizerChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        train.setup()

    def test_three_steps_framework_state_matches_closed_history_sums(self):
        gradients = [(1., -2.), (.5, 1.), (-1., .5)]
        for method in ('sgd', 'momentum', 'adagrad', 'rmsprop', 'adam', 'adamw'):
            p = torch.nn.Parameter(torch.tensor([1., -1.], dtype=torch.float64))
            options = {'lr': .1, 'foreach': False}
            if method == 'sgd': opt = torch.optim.SGD([p], **options)
            elif method == 'momentum': opt = torch.optim.SGD([p], momentum=.5, **options)
            elif method == 'adagrad': opt = torch.optim.Adagrad([p], eps=1e-8, **options)
            elif method == 'rmsprop': opt = torch.optim.RMSprop([p], alpha=.9, eps=1e-8, **options)
            else:
                cls = torch.optim.AdamW if method == 'adamw' else torch.optim.Adam
                opt = cls([p], betas=(.9, .99), eps=1e-8, weight_decay=.2 if method == 'adamw' else 0., **options)
            expected = [1., -1.]
            for t, g in enumerate(gradients, 1):
                p.grad = torch.tensor(g, dtype=torch.float64)
                opt.step()
                state = opt.state[p]
                for j in range(2):
                    history = [x[j] for x in gradients[:t]]
                    if method == 'sgd': direction = g[j]
                    elif method == 'momentum':
                        direction = sum(.5 ** (t-i-1)*x for i,x in enumerate(history))
                        self.assertAlmostEqual(float(state['momentum_buffer'][j]), direction, places=12)
                    elif method == 'adagrad':
                        v = sum(x*x for x in history)
                        self.assertAlmostEqual(float(state['sum'][j]), v, places=12)
                        direction = g[j]/(math.sqrt(v)+1e-8)
                    elif method == 'rmsprop':
                        v = sum(.1*.9**(t-i-1)*x*x for i,x in enumerate(history))
                        self.assertAlmostEqual(float(state['square_avg'][j]), v, places=12)
                        direction = g[j]/(math.sqrt(v)+1e-8)
                    else:
                        m = sum(.1*.9**(t-i-1)*x for i,x in enumerate(history))
                        v = sum(.01*.99**(t-i-1)*x*x for i,x in enumerate(history))
                        self.assertAlmostEqual(float(state['exp_avg'][j]), m, places=12)
                        self.assertAlmostEqual(float(state['exp_avg_sq'][j]), v, places=12)
                        self.assertEqual(float(state['step']), t)
                        direction = (m/(1-.9**t))/(math.sqrt(v/(1-.99**t))+1e-8)
                    expected[j] = expected[j]*(.98 if method == 'adamw' else 1.)-.1*direction
                torch.testing.assert_close(p, torch.tensor(expected, dtype=torch.float64), rtol=1e-8, atol=1e-10)

    def test_nag_framework_coordinates_equal_explicit_lookahead(self):
        eta, mu = .05, .8
        theta = torch.tensor([-2., 2.], dtype=torch.float64)
        velocity = torch.zeros_like(theta)
        q = torch.nn.Parameter(theta.clone())
        opt = torch.optim.SGD([q], lr=eta, momentum=mu, nesterov=True, foreach=False)
        def gradient(x): return torch.stack((x[0]-1, 16*(x[1]+1)))
        for _ in range(12):
            lookahead = theta + mu*velocity
            torch.testing.assert_close(q, lookahead, rtol=1e-12, atol=1e-12)
            q.grad = gradient(q.detach())
            opt.step()
            velocity = mu*velocity-eta*gradient(lookahead)
            theta = theta+velocity
            torch.testing.assert_close(q, theta+mu*velocity, rtol=1e-12, atol=1e-12)
            torch.testing.assert_close(opt.state[q]['momentum_buffer'], -velocity/eta, rtol=1e-12, atol=1e-12)

    def test_adamw_explicit_zero_history_and_none(self):
        p = torch.nn.Parameter(torch.tensor([2.], dtype=torch.float64))
        opt = torch.optim.AdamW([p], lr=.1, weight_decay=.2, betas=(.9,.99), foreach=False)
        p.grad = torch.zeros_like(p)
        opt.step()
        self.assertAlmostEqual(float(p.detach()),1.96,places=12)
        p.grad = torch.ones_like(p)
        opt.step()
        before = float(p.detach())
        p.grad = torch.zeros_like(p)
        opt.step()
        self.assertLess(float(p.detach()), before*.98)  # Historical first moment still changes the value.
        state = copy.deepcopy(opt.state_dict()); before_tensor = p.detach().clone()
        p.grad = None
        opt.step()
        train.equal_state(state,opt.state_dict())
        torch.testing.assert_close(before_tensor,p,rtol=0,atol=0)

    def test_split_pairing_and_actual_tail_budget(self):
        data = train.dataset()
        sets = [set(v[2].tolist()) for v in data.values()]
        self.assertEqual([len(s) for s in sets],[97,48,48])
        self.assertEqual(len(set.union(*sets)),193)
        self.assertFalse(sets[0]&sets[1] or sets[1]&sets[2] or sets[0]&sets[2])
        starts=[]; streams=[]
        for method in train.METHODS:
            run=train.Run({'method':method,'lr':.01,'seed':11,'updates':7})
            starts.append(copy.deepcopy(run.model.state_dict()))
            run.advance()
            self.assertEqual(run.reads,97)
            self.assertEqual(run.trace[-1]['samples'],1)
            streams.append([r['row_ids'] for r in run.trace])
        train.equal_state(starts[0],starts[1]); train.equal_state(starts[1],starts[2])
        self.assertEqual(streams[0],streams[1]); self.assertEqual(streams[1],streams[2])

    def test_mlp_autograd_against_float64_central_difference(self):
        run=train.Run({'method':'adam','lr':.01,'seed':11,'updates':7})
        run.model.eval()  # Fixed deterministic function; dropout is disabled for gradient checking.
        x,y,_=run.data['train']; x=x[:5];y=y[:5]
        def loss():return torch.nn.functional.binary_cross_entropy_with_logits(run.model(x),y)
        loss().backward()
        for p in run.model.parameters():
            index=(0,)*p.ndim; original=float(p[index].detach()); h=1e-5
            with torch.no_grad():
                p[index]=original+h; hi=float(loss())
                p[index]=original-h; lo=float(loss())
                p[index]=original
            self.assertAlmostEqual((hi-lo)/(2*h),float(p.grad[index]),delta=1e-7)

    def test_failed_attempt_records_work_without_claiming_an_update(self):
        run=train.Run({'method':'adamw','lr':.01,'seed':11,'updates':7})
        with torch.no_grad():
            run.model[0].weight.fill_(float('nan'))
        with self.assertRaisesRegex(FloatingPointError,'before update 1'):
            run.advance()
        self.assertEqual(run.step,0)
        self.assertEqual(run.reads,0)
        self.assertEqual(run.attempts,1)
        self.assertEqual(run.attempted_reads,16)
        self.assertGreater(run.train_seconds,0)
        self.assertEqual(run.trace,[])

    def test_fresh_process_complete_restore_all_methods(self):
        with tempfile.TemporaryDirectory() as directory:
            results=train.verify_resume(directory)
            self.assertEqual(len(results),3)
            self.assertTrue(all(r['all_training_state_equal'] for r in results))

    def test_equal_search_budget_validation_before_any_test(self):
        calls=[]; original=train.Run.evaluate
        def observe(run,split):
            calls.append(split)
            if split=='test':self.assertEqual(calls.count('validation'),18)
            return original(run,split)
        with tempfile.TemporaryDirectory() as directory,patch.object(train.Run,'evaluate',observe):
            result=train.search(directory,updates=7)
        self.assertEqual(len(result['runs']),18)
        self.assertEqual(len(result['test']),9)
        self.assertTrue(all(r['completed_updates']==7 and r['samples_read']==97 for r in result['runs']))
        for method,selected in result['selected'].items():
            means={i:sum(r['validation']['loss'] for r in result['runs'] if r['config']['method']==method and r['candidate']==i)/3 for i in (0,1)}
            self.assertEqual(selected['candidate'],min(means,key=lambda i:(means[i],i)))

if __name__=='__main__': unittest.main()
