import json
import math
from pathlib import Path
import unittest

from .protocol import fixtures, PROTOCOL, VALUES
from .metrics import audit, restricted, selective, choose_threshold


class SelectiveContract(unittest.TestCase):
    def test_fact_completeness_and_format_are_distinct(self):
        expected = {'first': 'RED', 'second': 'BLUE'}
        partial = audit(expected, {'first': 'RED'})
        self.assertEqual((partial['field_accuracy'], partial['completeness']), (1, .5))
        self.assertTrue(partial['format_valid'])
        self.assertFalse(partial['all_facts_correct'])
        wrong = audit(expected, {'first': 'RED', 'second': 'GREEN'})
        self.assertEqual((wrong['field_accuracy'], wrong['completeness']), (.5, 1))
        self.assertTrue(wrong['format_valid'])
        self.assertFalse(audit(expected, {'first': 'red'})['format_valid'])
        self.assertIsNone(audit(expected, {})['field_accuracy'])

    def test_conditional_probability_is_not_full_vocabulary_mass(self):
        p = restricted([math.log(2), 0, 0, 0, 0])
        self.assertAlmostEqual(p[0], 1 / 3)
        self.assertEqual(p, restricted([math.log(2) + 10, 10, 10, 10, 10]))
        with self.assertRaises(ValueError):
            restricted([float('nan')] * 5)

    def test_operating_floor_does_not_claim_zero_errors(self):
        rows = [{'id': str(i), 'split': 'validation', 'confidence': confidence,
                 'audit': {'all_facts_correct': correct}}
                for i, (confidence, correct) in enumerate([(.9, True), (.8, False), (.4, False), (.2, True)])]
        decision = choose_threshold(rows)
        self.assertEqual(decision['threshold'], 0)  # Same .5 risk; coverage tie rule keeps all four.
        self.assertEqual(decision['validation']['risk'], .5)
        self.assertIsNone(selective(rows, 1.1)['risk'])
        with self.assertRaises(ValueError):
            choose_threshold([{**r, 'split': 'test'} for r in rows])

    def test_protocol_is_balanced_and_disjoint(self):
        data = fixtures()
        self.assertEqual(len(data), 36)
        key_sets = []
        for split in ['pilot', 'validation', 'test']:
            rows = [r for r in data if r['split'] == split]
            self.assertEqual(len(rows), 12)
            self.assertEqual(sum(len(r['requested_keys']) for r in rows), 16)
            self.assertEqual({r['record_count'] for r in rows}, {8, 24})
            key_sets.append(set(k for r in rows for k in r['requested_keys']))
        self.assertFalse(key_sets[0] & key_sets[1] or key_sets[1] & key_sets[2] or key_sets[0] & key_sets[2])

    def test_saved_evidence_recomputes_without_model(self):
        path = Path(__file__).parent / 'evidence' / 'report.json'
        if not path.exists():
            self.skipTest('v2 evidence has not yet been produced')
        report = json.loads(path.read_text())
        self.assertEqual(report['locked']['protocol'], PROTOCOL)
        self.assertEqual(report['locked']['dataset'], fixtures())
        for rows in [*report['pilot'].values(), report['validation'], report['test']]:
            self.assertEqual(len(rows), 12)
            for row in rows:
                expected_answer = {}
                for field in row['fields']:
                    probs = restricted(field['candidate_logits'])
                    for x, y in zip(probs, field['candidate_probabilities']):
                        self.assertAlmostEqual(x, y, places=12)
                    expected_answer[field['key']] = VALUES[max(range(5), key=lambda i: probs[i])]
                self.assertEqual(row['answer'], expected_answer)
                self.assertEqual(row['audit'], audit(row['expected'], expected_answer))
        self.assertEqual(choose_threshold(report['validation'])['threshold'], report['threshold_decision']['threshold'])
        for split in ['validation', 'test']:
            self.assertEqual(selective(report[split], report['threshold_decision']['threshold']), report['selective'][split])
        events = report['access_log']
        locked = next(i for i, e in enumerate(events) if e['event'] == 'threshold_locked')
        test = [i for i, e in enumerate(events) if e['phase'] == 'test']
        self.assertEqual(len(test), 1)
        self.assertGreater(test[0], locked)


if __name__ == '__main__':
    unittest.main()
