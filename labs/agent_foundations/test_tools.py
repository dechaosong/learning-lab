import copy
import unittest
from tools import Host,ReadOnlyService,experiment

class ToolTests(unittest.TestCase):
    def test_actual_parallel_results_bind_by_id(self):
        r=experiment();self.assertEqual(r['received_order'],['quote-B','quote-A'])
        self.assertTrue(r['oracle']['binding_correct']);self.assertEqual(r['execution_count'],3)
        self.assertTrue(all(x['execution_delta']==0 and x['error'] for x in r['invalid_requests']))
    def test_pending_request_not_proof_and_tamper_rejected(self):
        s=ReadOnlyService();h=Host(s);h.register({'id':'a','tool':'quote','args':{'book_id':'A','quantity':1}})
        self.assertEqual(len(s.ledger),0)
        with self.assertRaises(ValueError):h.receive({'id':'a','result':{'ok':True}})
        receipt=h.execute('a');bad=copy.deepcopy(receipt);bad['args_sha256']='wrong'
        with self.assertRaises(ValueError):h.receive(bad)
        for field,value in [('quantity',True),('quantity',1.0),('available',1),('total_fen',3800.0)]:
            bad=copy.deepcopy(receipt);bad['result'][field]=value
            with self.assertRaisesRegex(ValueError,'receipt_identity_mismatch'):h.receive(bad)
        self.assertEqual(len(s.ledger),1)
        self.assertEqual(h.receive(receipt)['total_fen'],3800)
        with self.assertRaises(ValueError):h.receive(receipt)
        with self.assertRaises(ValueError):h.execute('a')
    def test_budget_invalid_bool_and_timeout_count(self):
        s=ReadOnlyService('timeout');h=Host(s,budget=1)
        with self.assertRaises(ValueError):h.register({'id':'bad','tool':'quote','args':{'book_id':'A','quantity':True}})
        result=h.invoke('quote',{'book_id':'A','quantity':1});self.assertEqual(result['error'],'read_timeout')
        with self.assertRaisesRegex(ValueError,'budget'):h.invoke('quote',{'book_id':'A','quantity':1})
        self.assertEqual(len(s.ledger),1)

if __name__=='__main__':unittest.main()
