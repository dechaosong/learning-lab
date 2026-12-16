import math
import unittest
from unittest.mock import patch
import torch
from . import run

class DataBudgetTests(unittest.TestCase):
    def test_quota_units_and_invalid(self):
        self.assertEqual(run.quota({'a': 3, 'b': 1}, 512), {'a': 384, 'b': 128})
        self.assertEqual(sum(run.quota({'a': 1, 'b': 1, 'c': 1}, 5).values()), 5)
        with self.assertRaises(ValueError): run.quota({'a': 0}, 5)
        with self.assertRaises(ValueError): run.quota({'a': 1}, -1)

    def test_payload_is_not_dedup_key(self):
        source = 'if True:\n    print(1)  \n'
        self.assertEqual(run.clean(source), 'if True:\n    print(1)')
        self.assertEqual(run.key(source), 'if True: print(1)')
        self.assertAlmostEqual(run.similar('a b c', 'a b d'), 1 / 3)

    def test_provenance_and_rejection(self):
        class ByteTokenizer:
            def encode(self, text, add_special_tokens=False): return list(text.encode())
        result = run.prepare(ByteTokenizer())
        decisions = {r['id']: r['reason'] for r in result['ledger']}
        self.assertEqual(decisions['injected:exact'], 'exact-duplicate')
        self.assertEqual(decisions['injected:near'], 'near-duplicate')
        self.assertEqual(decisions['injected:validation-copy'], 'known-validation-origin-or-near-match')
        self.assertEqual(len(result['exposures']), 512)
        self.assertTrue(all(x['source'] != 'datastructures.rst' for x in result['exposures']))

    def test_descriptive_fit_known_function(self):
        rows = [{'parameters': n, 'target_reads': d, 'nll': 2*n**-.5*d**-.25}
                for n in [2, 4, 8] for d in [10, 20, 40]]
        fit = run.log_fit(rows)
        self.assertAlmostEqual(fit['intercept'], math.log(2))
        self.assertAlmostEqual(fit['parameter_exponent'], -.5)
        self.assertAlmostEqual(fit['token_exponent'], -.25)
        self.assertLess(fit['max_abs_residual'], 1e-14)
        with self.assertRaises(ValueError): run.log_fit(rows[:1])

    def test_real_counts_follow_protocol(self):
        torch.set_num_threads(1)
        protocol = {**run.PROTOCOL, 'widths': [8, 12, 16], 'seeds': [7],
                    'updates': 3, 'checkpoints': [1, 2, 3], 'batch_size': 3}
        with patch.object(run, 'PROTOCOL', protocol): report = run.curves()
        self.assertEqual(len(report['trials']), 3)
        for trial in report['trials']:
            self.assertEqual([p['target_reads'] for p in trial['curve']], [30, 60, 90])
            self.assertEqual([len(p['indices']) for p in trial['updates']], [3, 3, 3])

    def test_retrieval_does_not_use_oracle_metadata(self):
        from .selection_probe import QUESTIONS, oracle, retrieve
        self.assertEqual(oracle(QUESTIONS[0])['id'], 'a-new')
        self.assertEqual(retrieve(QUESTIONS[0]['question'])['id'], 'a-old')
        self.assertEqual(oracle(QUESTIONS[-1])['id'], 'd')
        self.assertNotEqual(retrieve(QUESTIONS[-1]['question'])['id'], 'd')

if __name__ == '__main__': unittest.main()
