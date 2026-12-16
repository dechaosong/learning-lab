import unittest
import copy
import evaluation as e
import collaboration as c

class EvaluationCollaborationTests(unittest.TestCase):
    def test_all_trials_tasks_and_failures_kept(self):
        r=e.experiment();self.assertEqual(len(r['trials']),72)
        self.assertEqual(r['summary']['rule']['n'],18);self.assertEqual(len(r['task_summary']),6)
        self.assertEqual(r['summary']['rule']['passed'],15);self.assertEqual(r['summary']['fixed']['passed'],6)
        self.assertEqual(r['summary']['no_retry']['passed'],15);self.assertEqual(r['summary']['no_fallback']['passed'],9)
        self.assertEqual(sum(x['run']['stop']=='tool_budget_exhausted' for x in r['trials']),12)
        self.assertTrue(r['grader_disagreement_queue'])
        task=e.TASKS[0];trial=e.run('normal','rule');trial['task_pass']=False
        self.assertTrue(e.grade(task,trial))
        trial['task_pass']=True;trial['answer']['total_fen']=0
        self.assertFalse(e.grade(task,trial))
        trial=e.run('normal','rule');trial['receipts']=[]
        self.assertFalse(e.grade(task,trial))
    def test_task_resampling_not_independent_repeats(self):
        r=e.paired_interval([0,1,1,1,0,0]);self.assertEqual(r['mean_delta'],.5)
        self.assertEqual(r,e.paired_interval([0,1,1,1,0,0]))
        self.assertEqual(e.quantile([1,2,3,4],.95),4)
    def test_independent_processes_and_fair_baselines(self):
        isolated=c.run('isolated_roles');single=c.run()
        self.assertEqual(isolated['tool_calls'],single['tool_calls']);self.assertEqual(isolated['slots'],single['slots'])
        self.assertEqual(isolated['independent_worker_processes'],3);self.assertTrue(isolated['task_pass'])
        for receipt in isolated['receipts']:self.assertEqual(receipt['visible_context']['allowed_fields'],[receipt['field']])
    def test_omission_stale_and_guard_ablation_fail(self):
        for fault in ['omitted','stale','duplicate']:self.assertFalse(c.run(fault=fault)['task_pass'])
        row=c.run(fault='stale',guard=False);self.assertEqual(row['result']['total_fen'],6100);self.assertFalse(row['task_pass'])
        receipts=copy.deepcopy(c.run()['receipts']);receipts[0]['value']=2850;receipts[2]['value']=500
        self.assertFalse(c.oracle({'status':'answer','total_fen':6200},receipts))
        with self.assertRaisesRegex(ValueError,'budget'):c.run(tool_budget=2)
        failed=c.run('isolated_roles','worker_error');self.assertFalse(failed['task_pass'])
        self.assertIn('worker_failed:stock',failed['result']['errors'])
        self.assertEqual(next(r for r in failed['receipts'] if r['field']=='stock')['exit_code'],2)
        self.assertEqual(failed['tool_calls'],2)

if __name__=='__main__':unittest.main()
