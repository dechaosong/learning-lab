import unittest
from unittest.mock import patch
import tempfile
from pathlib import Path
import torch
from labs.llm_optimizers.run import CONFIG, PROTOCOL, Decoder, data, diagnostics, optimizers, plan, schedule, trial, validate_protocol


class OptimizerContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        torch.set_num_threads(1)

    def test_factor_hand_marginals_and_approximation(self):
        d = diagnostics()
        a = d['adafactor']
        torch.testing.assert_close(torch.tensor(a['row']), torch.tensor([5/3, 10/3]))
        torch.testing.assert_close(torch.tensor(a['col']), torch.tensor([.5, 2.5, 4.5]))
        torch.testing.assert_close(torch.tensor(a['estimate']), torch.tensor([[1/3, 5/3, 3.], [2/3, 10/3, 6.]]))
        self.assertLess(a['official_max_error'], 1e-12)
        self.assertLess(d['uneven_accumulation_max_error'], 1e-6)
        self.assertGreater(d['muon']['max_difference_from_polar'], .01)

    def test_parameter_ownership_is_total_and_excludes_embeddings(self):
        m = Decoder(CONFIG)
        rows = plan(m, 'muon')
        self.assertEqual(len(rows), len(list(m.parameters())))
        muon = {r['name'] for r in rows if r['owner']=='muon'}
        self.assertEqual(muon, {'blocks.0.attn.qkv.weight', 'blocks.0.attn.out.weight',
                               'blocks.0.ff.0.weight', 'blocks.0.ff.2.weight'})
        self.assertTrue(all(r['decay']==0 for r in rows if len(r['shape'])==1))
        opts, _ = optimizers(m, 'muon', .02)
        actual = [id(p) for o in opts for g in o.param_groups for p in g['params']]
        self.assertEqual(len(actual), len(set(actual)))
        self.assertEqual(set(actual), {id(p) for p in m.parameters()})
        m.head.weight = m.embedding.weight
        with self.assertRaisesRegex(ValueError, 'Shared parameters'):
            plan(m, 'muon')

    def test_splits_and_target_budget(self):
        d = data()
        groups = {s: {r['id'] for r in rows} for s, rows in d.items()}
        self.assertFalse(groups['train'] & groups['validation'])
        self.assertFalse(groups['train'] & groups['test'])
        self.assertFalse(groups['validation'] & groups['test'])
        self.assertEqual([len(d[s]) for s in ('train','validation','test')], [12,6,6])
        self.assertTrue(all(len(r['ids'])-1==10 for rows in d.values() for r in rows))
        self.assertEqual(100*8*10, 8000)

    def test_schedule_is_per_update_and_finite(self):
        self.assertEqual(schedule(1), .1)
        self.assertEqual(schedule(10), 1.)
        self.assertAlmostEqual(schedule(55), .55)
        self.assertEqual(schedule(100), .1)
        with self.assertRaises(ValueError):
            schedule(101)

    def test_grad_none_and_zero_are_different_in_adamw(self):
        a = torch.nn.Parameter(torch.tensor([2.]))
        b = torch.nn.Parameter(torch.tensor([2.]))
        o = torch.optim.AdamW([a,b], lr=.1, weight_decay=.2)
        a.grad = torch.zeros_like(a)
        o.step()
        self.assertAlmostEqual(a.item(), 1.96, places=6)
        self.assertEqual(b.item(), 2.)
        self.assertNotIn(b, o.state)

    def test_changed_protocol_drives_actual_execution_and_counts(self):
        with patch.dict(PROTOCOL, updates=3, warmup_updates=1, final_lr_fraction=.25,
                        batch_size=5, microbatches=2, clip_norm=.5,
                        matrix_weight_decay=.02, muon_aux_adamw_lr_ratio=.2):
            validate_protocol()
            with tempfile.TemporaryDirectory() as folder:
                r = trial('muon', .02, 11, Path(folder))
            self.assertEqual(r['effective_updates'], 3)
            self.assertEqual(r['sample_reads'], 15)
            self.assertEqual(r['target_reads'], 150)
            self.assertEqual(r['history'][-1]['targets_read'], 150)
            self.assertEqual(schedule(3), .25)
            self.assertEqual(set(r['history'][-1]['lr_groups']), {.001, .005})
            self.assertEqual({x['decay'] for x in r['parameter_groups']}, {0., .02})


if __name__ == '__main__':
    unittest.main()
