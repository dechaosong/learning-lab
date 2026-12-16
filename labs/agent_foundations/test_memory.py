import unittest
from memory import *

class MemoryTests(unittest.TestCase):
    def test_actual_token_ids_roundtrip_and_count(self):
        t=ByteBPE(['aaaa'],steps=2);self.assertEqual(t.encode('aaaa'),[257]);self.assertEqual(t.decode([257]),'aaaa')
        mixed=ByteBPE(['hello']);self.assertEqual(mixed.decode(mixed.encode('中文🙂 hello')),'中文🙂 hello')
    def test_same_budget_and_real_assembly(self):
        t=ByteBPE([m['content'] for m in MESSAGES])
        for mode in ['recent','retrieval','summary']:
            r=pack(MESSAGES,t,mode);self.assertLessEqual(len(r['token_ids']),260)
            self.assertEqual(t.decode(r['token_ids']),r['wire'])
        self.assertEqual(pack(MESSAGES,t,'recent',budget=2)['selected'],[])
        for strategy in ['recent','retrieval','summary']:
            with self.assertRaisesRegex(ValueError,'empty_message_cost'):pack(MESSAGES,t,strategy,budget=1)
            self.assertLessEqual(len(pack(MESSAGES,t,strategy,budget=2)['token_ids']),2)
        recent=pack(MESSAGES,t,'recent')['selected']
        self.assertEqual(recent,MESSAGES[-len(recent):])
    def test_sourced_summary_cannot_hide_missing_or_stale_constraints(self):
        r=experiment();self.assertTrue(next(row for row in r['rows'] if row['strategy']=='summary')['oracle']['answer_correct'])
        self.assertTrue(all(not row['release_allowed'] for row in r['failure_matrix']))
        omitted=r['failure_matrix'][0];self.assertEqual(omitted['provenance_errors'],[])
        self.assertFalse(omitted['oracle']['constraints_retained'])
        self.assertIn('superseded_budget',r['failure_matrix'][1]['provenance_errors'])
        self.assertIn('expired_source',r['failure_matrix'][2]['provenance_errors'])
        self.assertIn('source_mismatch',r['failure_matrix'][3]['provenance_errors'])
        summary=source_summary(MESSAGES);summary['content']+='; shipping_fen=0'
        self.assertIn('unattributed_summary_text',validate_summary(summary,MESSAGES))

if __name__=='__main__':unittest.main()
