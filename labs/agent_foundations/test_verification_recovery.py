import unittest
import verification as v
import recovery as r

class VerificationRecoveryTests(unittest.TestCase):
    def test_same_drafts_and_regressions_preserved(self):
        report=v.experiment();self.assertEqual(report['routes']['direct']['success'],2)
        self.assertEqual(report['routes']['external_current']['success'],6)
        self.assertEqual(report['routes']['self']['matrix']['correct_to_wrong'],1)
        self.assertEqual(sum(report['routes']['self']['matrix'].values()),6)
        self.assertEqual([x['draft'] for x in report['routes']['self']['rows']],[x['draft'] for x in report['routes']['direct']['rows']])
    def test_checker_false_accept_and_staleness_visible(self):
        calibration=v.experiment()['checker_calibration']
        self.assertEqual(calibration['schema-current']['false_accept'],4)
        self.assertGreater(calibration['full-stale']['false_reject'],0)
        self.assertEqual(calibration['full-current']['false_accept'],0)
    def test_external_recomputes_from_materials_then_rechecks(self):
        report=v.experiment()
        for mode in ['external_current','external_stale']:
            route=report['routes'][mode]
            self.assertEqual(route['checker_calls'],12)
            for row in route['rows']:
                feedback=row['visible_feedback']
                self.assertNotIn('replacement',feedback)
                self.assertEqual(set(feedback['materials']),{'book_id','unit_fen','fee_fen','free_at_fen'})
                self.assertTrue(row['recheck']['pass'])
        first=report['routes']['external_current']['rows'][0]
        feedback=first['visible_feedback']
        feedback['materials']['fee_fen']=600
        self.assertEqual(v.revise_with_feedback(first['draft'],('A',2),feedback),('A',2,3200,600,7000))
        with self.assertRaisesRegex(ValueError,'feedback_task_mismatch'):
            v.revise_with_feedback(first['draft'],('B',2),feedback)
        for key,expected in [('checker_calibration',(1,2)),('after_revision_calibration',(5,0))]:
            counts=report[key]['full-stale']
            self.assertEqual((counts['false_accept'],counts['false_reject']),expected)
    def test_unknown_and_effects_are_separate(self):
        for fault in ['commit_drop','commit_503']:
            self.assertEqual(r.run('blind',fault)['effects'],2)
            self.assertEqual(r.run('same_key',fault)['effects'],1)
            self.assertEqual(r.run('lookup',fault)['write_attempts'],1)
        for row in [r.run(budget=1),r.run(cancel=True)]:
            self.assertEqual(row['status'],'unknown');self.assertEqual(row['effects'],1)
            self.assertEqual(row['unresolved_keys'],[row['original_key']])
    def test_blind_new_key_success_cannot_resolve_original_unknown(self):
        for fault in ['commit_drop','commit_503']:
            with self.subTest(fault=fault):
                row=r.run('blind',fault,budget=5);first,second=row['events']
                self.assertEqual(row['attempts'],2);self.assertEqual(row['effects'],2)
                self.assertEqual(first['used_key'],row['original_key'])
                self.assertNotEqual(second['used_key'],first['used_key'])
                self.assertEqual(second['attempt_status'],'succeeded')
                self.assertEqual(second['client_status'],'unknown')
                self.assertEqual(row['status'],'unknown')
                self.assertEqual(row['stop_reason'],'unresolved_original_operation')
                self.assertEqual(row['unresolved_keys'],[row['original_key']])
                self.assertEqual(row['key_states'],{first['used_key']:'unknown',second['used_key']:'succeeded'})
    def test_only_matching_key_receipts_resolve_the_original(self):
        for strategy in ['same_key','lookup']:
            for fault in ['commit_drop','commit_503']:
                with self.subTest(strategy=strategy,fault=fault):
                    row=r.run(strategy,fault)
                    self.assertEqual(row['status'],'succeeded');self.assertEqual(row['effects'],1)
                    self.assertEqual(row['unresolved_keys'],[])
                    self.assertEqual({e['used_key'] for e in row['events']},{row['original_key']})
                    self.assertEqual(row['key_states'],{row['original_key']:'succeeded'})
    def test_proof_not_http_code_and_confirmation(self):
        self.assertEqual(r.classify(503),'unknown');self.assertEqual(r.classify(400),'unknown')
        self.assertEqual(r.classify(400,proven_precommit_rejection=True),'failed')
        self.assertFalse(r.run()['confirmation_matches_changed_quantity'])
        report=r.experiment();self.assertEqual(report['key_conflict']['http'],409);self.assertEqual(report['conflict_effects'],1)

if __name__=='__main__':unittest.main()
