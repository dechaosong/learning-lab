import json
from pathlib import Path
import tempfile
import unittest
from demo import command, publications
from oracle import check


class LongWorkTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='long-work-test-');self.root = Path(self.tmp.name)/'work'
        self.assertEqual(command(self.root, 'init').returncode, 0)
    def tearDown(self):
        self.tmp.cleanup()
    def test_crash_after_ledger_new_process_reconstructs_missing_file(self):
        self.assertEqual(command(self.root,'run','--crash','after-ledger').returncode,75)
        self.assertFalse((self.root/'extract.json').exists());self.assertEqual(publications(self.root),1)
        p=command(self.root,'run');self.assertEqual(p.returncode,0,p.stdout)
        events=json.loads(p.stdout)['events'];self.assertTrue(any(e['event']=='materialized_from_ledger' for e in events))
        self.assertTrue(check(self.root)['passed']);self.assertEqual(publications(self.root),3)
    def test_handoff_survives_process_death_and_repeat_has_no_new_publication(self):
        self.assertEqual(command(self.root,'run','--crash','after-handoff').returncode,76)
        first=json.loads(command(self.root,'run').stdout);repeat=json.loads(command(self.root,'run').stdout)
        self.assertNotEqual(first['pid'],repeat['pid']);self.assertEqual(repeat['new_artifacts'],0);self.assertEqual(publications(self.root),3)
    def test_input_whitespace_changes_bytes_but_not_the_parsed_contract(self):
        self.assertEqual(command(self.root, 'run').returncode, 0)
        source = self.root / 'source.json'
        source.write_bytes(source.read_bytes() + b'\n')
        self.assertTrue(check(self.root)['passed'])
        result = command(self.root, 'run')
        self.assertEqual(result.returncode, 2)
        self.assertEqual(json.loads(result.stdout)['reason'], 'source_drift')
        self.assertEqual(publications(self.root), 3)

    def test_input_drift_stops_before_new_effect(self):
        command(self.root,'run','--limit','1');(self.root/'source.json').write_text('{}')
        result=command(self.root,'run');self.assertEqual(result.returncode,2);self.assertEqual(json.loads(result.stdout)['reason'],'source_drift');self.assertEqual(publications(self.root),1)
        self.assertIn('source_contract_drift',check(self.root)['reasons'])
    def test_artifact_drift_not_silently_repaired(self):
        command(self.root,'run','--limit','1');(self.root/'extract.json').write_text('{}')
        result=command(self.root,'run');self.assertEqual(result.returncode,2);self.assertIn('artifact_drift',json.loads(result.stdout)['reason']);self.assertEqual(publications(self.root),1)
    def test_complete_checklist_is_not_result_acceptance(self):
        command(self.root,'run','--limit','1');h=json.loads((self.root/'handoff.json').read_text());h['completed'].append({'name':'summary.json','sha256':'fake'});h['pending']=[];(self.root/'handoff.json').write_text(json.dumps(h))
        self.assertFalse(check(self.root)['passed']);self.assertEqual(command(self.root,'run').returncode,2)
    def test_wrong_source_and_output_can_never_pass_by_worker_status_alone(self):
        command(self.root,'run');self.assertTrue(check(self.root)['passed'])
        (self.root/'summary.json').write_text(json.dumps({'item_ids':['A','B','C'],'count':3,'total':999}))
        self.assertFalse(check(self.root)['passed'])
    def test_scope_rejects_symlink_and_initializer_will_not_overwrite(self):
        outside=Path(self.tmp.name)/'outside.json';outside.write_text('sentinel')
        (self.root/'source.json').unlink();(self.root/'source.json').symlink_to(outside)
        self.assertEqual(command(self.root,'run').returncode,2);self.assertEqual(outside.read_text(),'sentinel')
        self.assertNotEqual(command(self.root,'init').returncode,0)


if __name__=='__main__':unittest.main(verbosity=2)
