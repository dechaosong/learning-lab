import unittest
from workflow import run,experiment,choose

class WorkflowTests(unittest.TestCase):
    def test_frozen_denominator_and_actual_counts(self):
        r=experiment();self.assertEqual(r['summary']['fixed']['delivered'],1);self.assertEqual(r['summary']['rule']['delivered'],3)
        self.assertEqual(r['summary']['fixed']['n'],4)
        for row in r['rows']:
            self.assertEqual(row['tool_calls'],len(row['ledger']))
            self.assertEqual(row['tool_calls'],sum('observation' in e for e in row['trace']))
    def test_transfer_budget_and_repeat(self):
        self.assertEqual(run(budget_fen=3500)['answer']['book_id'],'B')
        limited=run(tool_budget=1);self.assertEqual(limited['stop'],'tool_budget_exhausted');self.assertEqual(limited['tool_calls'],1)
        alternate=run('repeat_timeout','rule')
        self.assertEqual((alternate['tool_calls'],alternate['answer']['book_id']),(4,'B'))
        repeated=run('repeat_timeout','repeat');self.assertEqual(repeated['stop'],'repeated_no_progress');self.assertEqual(repeated['tool_calls'],3)
    def test_only_visible_observation_changes_decision(self):
        view={'observations':[{'ok':True,'books':['A','B']},{'ok':True,'book_id':'A','quantity':1,'available':True,'total_fen':3800}],
              'attempted':['A'],'budget_fen':4000}
        self.assertIn('finish',choose(view,'rule'));view['observations'][-1]['available']=False
        self.assertEqual(choose(view,'rule')['args']['book_id'],'B')

if __name__=='__main__':unittest.main()
