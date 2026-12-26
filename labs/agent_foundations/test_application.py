import json
import unittest
from application import parse_text,propose,audit,experiment,CASES

class ApplicationTests(unittest.TestCase):
    def test_text_changes_reach_candidate(self):
        self.assertEqual(propose(parse_text('QH02 3本'))['total_fen'],13800)
        self.assertEqual(propose(parse_text('QH02 2本'))['total_fen'],9200)
        self.assertEqual(parse_text('AQH02 2本')['book_id'],'UNKNOWN')
    def test_ambiguity_refused(self):
        for text in ['QH01和QH02各2本','QH01 2本和3本']:
            with self.assertRaises(ValueError):parse_text(text)
    def test_quantity_token_is_not_truncated_or_coerced(self):
        for token in ['2.5','-1','1e3','1e+3','+2','- 1','1/2','1,000','0x2','２3','٣','2．5','－1','＋2','－ 1','2，5','2， 5','2, 5','2 . 5','2／5','2 5']:
            with self.subTest(token=token),self.assertRaisesRegex(ValueError,'invalid_quantity_lexeme'):
                propose(parse_text('请报价 QH02 '+token+' 本，只算书款。'))
        for token in ['0','11','1000000000000000000000000000000000000000']:
            with self.subTest(token=token),self.assertRaisesRegex(ValueError,'quantity_out_of_range'):
                parse_text('QH02 '+token+'本')
        for token,value in [('1',1),('10',10),('03',3)]:
            self.assertEqual(parse_text('请买'+token+'本 QH02')['quantity'],value)
        self.assertEqual(parse_text('QH02，3本')['quantity'],3)
        self.assertEqual(parse_text('QH02, 3本')['quantity'],3)
        for token in ['.5','．5','abc2']:
            self.assertEqual(propose(parse_text('QH02 '+token+'本'))['status'],'need_info')
    def test_unparsed_requirements_prevent_partial_quotes(self):
        for text in ['QH02 三本，另加 2 本', 'QH02 2本再加一册', 'QH02 2本含运费']:
            with self.subTest(text=text):
                self.assertIsNone(propose(parse_text(text))['total_fen'])

    def test_independent_layers(self):
        expected=CASES[0]['expected']
        self.assertEqual(audit('{',expected),{'syntax':False,'schema':None,'task':None})
        self.assertEqual(audit(json.dumps({**expected,'book_id':'  '}),expected),
                         {'syntax':True,'schema':False,'task':None})
        self.assertFalse(audit(json.dumps({**expected,'quantity':True}),expected)['schema'])
        self.assertFalse(audit(json.dumps({**expected,'total_fen':3900}),expected)['task'])
        self.assertFalse(audit('{"x":1,"x":2}',expected)['syntax'])
    def test_denominators_do_not_hide_transfer(self):
        report=experiment()
        self.assertEqual(report['summary']['task'],6)
        self.assertEqual(report['transfer_separate_denominator']['passed'],1)
        self.assertEqual(report['external_actions_executed'],0)

if __name__=='__main__':unittest.main()
