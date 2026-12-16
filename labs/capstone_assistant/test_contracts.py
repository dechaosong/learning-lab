import copy
import json
from pathlib import Path
import tempfile
import unittest
from contracts import TASKS,parse,validate,canonical,digest
from runner import run,service
from oracle import check
from replay import Replay
from mechanism_checks import HostFixture

class CatalogFirst:
    name='explicit-rule-test-fixture-not-model'
    def choose(self,context,menu):
        if context['stage']=='intent':result={'goal':'personalized'}
        else:result=next(x for name in ['catalog','details','policy','finish'] for x in menu if x['action']==name)
        return {'raw':canonical(result),'context_sha256':digest(context),'menu_sha256':digest(menu)}

class Contracts(unittest.TestCase):
    def test_duplicate_schema_types_and_scope(self):
        with self.assertRaises(ValueError):parse('{"tool":"policy","tool":"catalog"}')
        for a in [{'tool':'delete','args':{'at':40}},{'tool':'catalog','args':{'topic':'nature','at':40}},
                  {'tool':'details','args':{'ids':['LC-Z'],'at':40}},{'tool':'policy','args':{'scope':'recommendation','at':True}}]:
            with self.assertRaises(ValueError):validate(a,TASKS['Q01'])
    def test_order_different_from_legacy_policy_first_passes_business_oracle(self):
        with tempfile.TemporaryDirectory() as tmp:
            report=run(Path(tmp)/'run','Q01',CatalogFirst());self.assertTrue(report['grade']['correct'])
            self.assertEqual([r['tool'] for r in report['observations']],['catalog','details','policy'])
            forged=copy.deepcopy(report['observations']);forged[0]['output']['items'][0]['popularity']=99
            self.assertFalse(check('Q01',report['result'],forged,report['ledger'])['correct'])
            changed=copy.deepcopy(report['result']);changed['items'][0]['id']='LC-H';self.assertFalse(check('Q01',changed,report['observations'],report['ledger'])['correct'])
    def test_same_operation_does_not_repeat_and_changed_identity_rejects(self):
        with tempfile.TemporaryDirectory() as tmp:
            db=Path(tmp)/'service.sqlite';body={'key':'Q01:call-1','task':'Q01','action':{'tool':'policy','args':{'scope':'recommendation','at':40}}}
            a=service(db,'execute',body);self.assertEqual(a,service(db,'execute',body));self.assertEqual(len(service(db,'ledger')),1)
            body['action']={'tool':'catalog','args':{'topic':'data','at':40}}
            with self.assertRaises(ValueError):service(db,'execute',body)
            self.assertEqual(len(service(db,'ledger')),1)
    def test_replay_context_mismatch_rejects_without_sampling(self):
        saved={'raw':'{"goal":"personalized"}','context_sha256':digest({'stage':'intent'}),'menu_sha256':digest([{'goal':'personalized'}])}
        with self.assertRaises(ValueError):Replay([saved]).choose({'stage':'changed'},[{'goal':'personalized'}])
    def test_empty_catalog_finishes_without_empty_details_call(self):
        with tempfile.TemporaryDirectory() as tmp:
            report=run(Path(tmp)/'run','Q11',HostFixture());self.assertTrue(report['grade']['correct']);self.assertEqual(report['result']['kind'],'no_feasible')
            self.assertEqual([o['tool'] for o in report['observations']],['catalog','policy'])

if __name__=='__main__':unittest.main()
