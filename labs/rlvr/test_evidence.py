"""Independent rejection checks against the saved real rollout, with stdlib only."""
import copy
import json
from pathlib import Path
import unittest
from audit import audit_report

class EvidenceTests(unittest.TestCase):
    def setUp(self):self.report=json.loads((Path(__file__).parent/'evidence/rollout-log.json').read_text())
    def test_real_recorded_losses_and_zero_group(self):
        result=audit_report(self.report);self.assertTrue(result['passed']);self.assertLess(result['max_loss_error'],1e-6)
        zero=self.report['batches'][2];self.assertTrue(zero['zero_variance']);self.assertEqual([r['advantage'] for r in zero['rows']],[0]*4)
        self.assertGreater(self.report['update_records'][4]['parameter_delta_l2'],0)
    def test_truncated_response_and_nonfinite_are_rejected(self):
        mutations=[lambda d:d['update_records'][0]['current_logps_before'].pop(),
                   lambda d:d['update_records'][0]['current_logps_after'][0].__setitem__(0,float('nan')),
                   lambda d:d['batches'][0]['rows'][0]['response_mask'].__setitem__(0,0)]
        for mutate in mutations:
            bad=copy.deepcopy(self.report);mutate(bad)
            with self.assertRaises(ValueError):audit_report(bad)
    def test_wrong_loss_and_changed_old_do_not_pass(self):
        self.report['update_records'][0]['loss_before']+=.5
        self.assertFalse(audit_report(self.report)['passed'])
        self.report['update_records'][0]['old_adapter_sha256']='different'
        with self.assertRaises(ValueError):audit_report(self.report)

if __name__=='__main__':unittest.main()
