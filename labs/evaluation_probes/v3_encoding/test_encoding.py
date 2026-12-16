import json
import hashlib
import math
from pathlib import Path
import tempfile
import unittest

from .protocol import VALUES, SCHEMES, PROTOCOL, fixtures, public_input, baseline, messages, sha
from .scoring import targets, candidate_ids, batch_layout, probabilities, audit, summary, paired
from .run import prepare, frozen, run


class EncodingContract(unittest.TestCase):
    def test_new_disjoint_data_and_fixed_sizes(self):
        from labs.evaluation_probes.v2_selective.protocol import fixtures as old_fixtures
        old_records = {line for row in old_fixtures() for line in row['records']}
        data = fixtures()
        self.assertEqual(len(data), 24)
        keys = []
        for split in PROTOCOL['splits']:
            rows = [r for r in data if r['split'] == split]
            self.assertEqual(len(rows), 12)
            self.assertEqual(sum(len(r['requested_keys']) for r in rows), 16)
            self.assertEqual({r['record_count'] for r in rows}, {10, 18})
            keys.append({k for r in rows for k in r['requested_keys']})
            for row in rows:
                self.assertEqual(len(row['records']), row['record_count'])
                self.assertFalse(set(row['records']) & old_records)
        self.assertFalse(keys[0] & keys[1])

    def test_rule_uses_records_only_and_handles_order_negation_exact_keys(self):
        public = {'requested_keys': ['X', 'NONE'], 'records': [
            'Receipt 18: cargo X has verified color BLUE.',
            'Receipt 9: cargo X has verified color RED.',
            'Receipt 99: cargo X-ARCHIVE has verified color YELLOW.',
            'Receipt 40: cargo X is not GREEN.',
            'Receipt 41: cargo NONE was inspected; color unmeasured.']}
        self.assertEqual(baseline(public, 'record_rule'), {'X': 'BLUE', 'NONE': 'UNKNOWN'})
        self.assertEqual(baseline(public, 'constant_unknown'), {'X': 'UNKNOWN', 'NONE': 'UNKNOWN'})
        for row in fixtures():
            self.assertEqual(set(public_input(row)), {'records', 'requested_keys'})
            self.assertEqual(baseline(public_input(row), 'record_rule'), row['expected'])
            changed = {**row, 'expected': {k: 'POISON' for k in row['requested_keys']}}
            self.assertEqual(baseline(public_input(row), 'record_rule'), baseline(public_input(changed), 'record_rule'))

    def test_mapping_alignment_and_prompt_semantic_order(self):
        row = fixtures()[0]
        for scheme, outputs in SCHEMES.items():
            self.assertEqual(len(set(outputs)), 5)
            prompt = messages(row, row['requested_keys'][0], scheme)
            self.assertEqual(len(prompt), 2)
            for value, output in zip(VALUES, outputs):
                self.assertIn(f'{value} => {output}', prompt[0]['content'])
            self.assertEqual(prompt[1], messages(row, row['requested_keys'][0], 'original')[1])
        self.assertEqual(dict(zip(SCHEMES['permuted'], VALUES))['C'], 'RED')

    def test_multitoken_shift_eos_and_right_padding(self):
        class Tokenizer:
            eos_token_id = 4
            def encode(self, text, add_special_tokens):
                return [1, 2] if text == 'RED' else [3]
        tok = Tokenizer()
        red, blue = candidate_ids(tok, 'RED'), candidate_ids(tok, 'BLUE')
        self.assertEqual(red, [1, 2, 4])
        self.assertEqual(blue, [3, 4])
        layout = batch_layout([0, 0], [red, blue], 4, 5)
        self.assertEqual(layout['input_ids'], [[0, 0, 1, 2, 4], [0, 0, 3, 4, 4]])
        self.assertEqual(layout['attention_mask'], [[1, 1, 1, 1, 1], [1, 1, 1, 1, 0]])
        self.assertEqual((layout['nonpadding_input_tokens'], layout['padded_input_slots']), (9, 10))
        self.assertEqual(targets(2, red), [(1, 1), (2, 2), (3, 4)])
        self.assertEqual(targets(2, blue), [(1, 3), (2, 4)])
        # Known normalized distributions: first target .5, second .25, EOS .8.
        distributions = [[.2] * 5, [.1, .5, .1, .2, .1], [.1, .1, .25, .15, .4], [.05, .05, .05, .05, .8], [.2] * 5]
        scored = math.fsum(math.log(distributions[position][token]) for position, token in targets(2, red))
        self.assertAlmostEqual(scored, math.log(.5 * .25 * .8))
        self.assertNotAlmostEqual(scored, math.log(.5 * .25))  # EOS is not optional.
        self.assertNotAlmostEqual(scored, math.log(.5 * .25 * .8) / 3)  # No mean length score.
        with self.assertRaises(ValueError):
            batch_layout([0, 0], [red, blue], 4, 4)

    def test_sequence_sum_can_rank_differently_from_mean(self):
        short, long = [-.4, -.4], [-.3, -.3, -.3]
        self.assertGreater(sum(short), sum(long))
        self.assertLess(sum(short) / len(short), sum(long) / len(long))
        p = probabilities([sum(short), sum(long), -4, -5, -6])
        self.assertGreater(p[0], p[1])
        shifted = probabilities([sum(short) + 20, sum(long) + 20, 16, 15, 14])
        for a, b in zip(p, shifted):
            self.assertAlmostEqual(a, b)

    def test_denominators_and_paired_differences(self):
        truth = {'a': 'RED', 'b': 'BLUE'}
        partial = audit(truth, {'a': 'RED'})
        self.assertEqual((partial['field_accuracy'], partial['emitted_precision'], partial['completeness']), (.5, 1, .5))
        self.assertFalse(partial['all_facts_correct'])
        self.assertTrue(partial['format_valid'])
        self.assertEqual(audit(truth, {})['field_accuracy'], 0)
        self.assertIsNone(audit(truth, {})['emitted_precision'])
        def row(answer):
            return {'id': 'one', 'expected': truth, 'answer': answer, 'audit': audit(truth, answer)}
        difference = paired([row(truth)], [row({'a': 'RED', 'b': 'GREEN'})])
        self.assertEqual(difference['cases']['left_only'], 1)
        self.assertEqual(difference['fields']['both_correct'], 1)
        self.assertEqual(difference['fields']['disagreements'], 1)

    def test_freeze_precedes_execution_and_refuses_reuse_or_changes(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / 'new'
            prepare(out)
            self.assertEqual(json.loads((out / 'locked-input.json').read_text()), frozen())
            self.assertFalse((out / 'execution-started.json').exists())
            with self.assertRaises(FileExistsError):
                prepare(out)
            lock = json.loads((out / 'locked-input.json').read_text())
            lock['protocol_sha256'] = 'altered'
            (out / 'locked-input.json').write_text(json.dumps(lock))
            with self.assertRaisesRegex(ValueError, 'changed after preparation'):
                run(out)
            self.assertFalse((out / 'execution-started.json').exists())

    def test_saved_evidence_independent_recalculation(self):
        path = Path(__file__).parent / 'evidence/report.json'
        if not path.exists():
            self.skipTest('no model inference has been run yet')
        report = json.loads(path.read_text())
        self.assertEqual(report['locked']['protocol'], PROTOCOL)
        self.assertEqual(report['locked']['dataset'], fixtures())
        for relative, digest in report['locked']['source_sha256'].items():
            snapshot = path.parent / 'frozen-sources' / relative
            self.assertEqual(hashlib.sha256(snapshot.read_bytes()).hexdigest(), digest)
        for name in ['protocol.py', 'scoring.py']:
            relative = 'labs/evaluation_probes/v3_encoding/' + name
            self.assertEqual(hashlib.sha256((Path(__file__).parent / name).read_bytes()).hexdigest(), report['locked']['source_sha256'][relative])
        executed_runner = (path.parent / 'frozen-sources/labs/evaluation_probes/v3_encoding/run.py').read_text()
        self.assertEqual(executed_runner.replace('transformers.__version()', 'transformers.__version__'), (Path(__file__).parent / 'run.py').read_text())
        self.assertTrue(report['recovery']['no_model_forwards'])
        self.assertIsNone(report['identity']['weights_sha256'])
        events = report['access_log']
        frozen_index = next(i for i, e in enumerate(events) if e['event'] == 'unchanged_methods_locked_before_test')
        test_starts = [i for i, e in enumerate(events) if e['event'] == 'begin_model_forwards' and e['split'] == 'test']
        self.assertEqual(len(test_starts), 3)
        self.assertTrue(all(i > frozen_index for i in test_starts))
        for split, methods in report['results'].items():
            for method, rows in methods.items():
                self.assertEqual(summary(rows), report['summary'][split][method])
                for row in rows:
                    self.assertEqual(audit(row['expected'], row['answer']), row['audit'])
                    for field in row.get('fields', []):
                        self.assertEqual(field['prompt_tokens'], len(field['prompt_ids']))
                        for candidate in field['candidates']:
                            self.assertEqual(candidate['token_ids'][-1], report['identity']['eos_token_id'])
                            self.assertEqual(sum(t['is_eos'] for t in candidate['tokens']), 1)
                            self.assertTrue(candidate['tokens'][-1]['is_eos'])
                            for i, token in enumerate(candidate['tokens']):
                                self.assertEqual(token['logit_position'], len(field['prompt_ids']) - 1 + i)
                                self.assertEqual(token['target_position'], token['logit_position'] + 1)
                                self.assertEqual(token['token_id'], candidate['token_ids'][i])
                                self.assertAlmostEqual(token['raw_target_logit'] - token['logsumexp'], token['logprob'], places=12)
                            self.assertAlmostEqual(math.fsum(t['logprob'] for t in candidate['tokens']), candidate['sequence_logprob'], places=12)
                        probs = probabilities([c['sequence_logprob'] for c in field['candidates']])
                        for a, b in zip(probs, field['conditional_probabilities']):
                            self.assertAlmostEqual(a, b, places=12)
                        self.assertEqual(field['value'], VALUES[max(range(5), key=lambda i: probs[i])])
            for a, b in PROTOCOL['comparisons']:
                self.assertEqual(paired(methods[a], methods[b]), report['paired'][split][a + '_vs_' + b])
        self.assertEqual(report['alignment']['extra_model_forwards'], 5)
        self.assertTrue(all(row['max_abs_logprob_error'] <= report['alignment']['absolute_logprob_tolerance'] for row in report['alignment']['records']))


if __name__ == '__main__':
    unittest.main()
