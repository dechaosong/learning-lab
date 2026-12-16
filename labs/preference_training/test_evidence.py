import copy
import json
from pathlib import Path
import unittest
from audit import audit,arithmetic_content
from memory_bridge import bridge

class RecordedEvidence(unittest.TestCase):
    def setUp(self):
        here=Path(__file__).parent/'evidence';self.rm=json.loads((here/'rm/report.json').read_text());self.dpo=json.loads((here/'dpo/report.json').read_text())
    def test_real_records_and_exact_memory_bridge(self):
        r=audit(self.rm,self.dpo);self.assertTrue(r['passed']);self.assertLess(r['dpo_training_loss_max_abs'],1e-6)
        m=bridge();self.assertTrue(all(s['matches'] for s in m['stages']));self.assertEqual(m['parameters'],69248)
    def test_wrong_mask_and_missing_candidate_refused(self):
        bad=copy.deepcopy(self.dpo);bad['trials'][0]['history'][0]['batch_masks']['response_mask'][0][0]=1
        with self.assertRaises(ValueError):audit(self.rm,bad)
        bad=copy.deepcopy(self.dpo);bad['trials'].pop()
        with self.assertRaises(ValueError):audit(self.rm,bad)
    def test_independent_content_diagnostic_does_not_relax_wrong_equations(self):
        self.assertTrue(arithmetic_content('DH1','1 + 2 = 3'));self.assertTrue(arithmetic_content('DH1','3'))
        for s in ['1 + 2 = 4','2 + 1 = 3','3 or 4','The answer might be 3.']:self.assertFalse(arithmetic_content('DH1',s))

if __name__=='__main__':unittest.main()
