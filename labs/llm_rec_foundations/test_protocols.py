import copy
import json
import math
from pathlib import Path
import unittest
from unittest.mock import patch
import numpy as np
from run import fit_tfidf,encode,cosine,mix,metrics,timed_audit,representations,semantic_experiment,pairwise_cycle,rule_output,audit_output,prompt,digest
from evaluate_responses import evaluate
ROOT=Path(__file__).parent


class ProtocolChecks(unittest.TestCase):
    def setUp(self):self.data=json.loads((ROOT/'fixtures.json').read_text())

    def test_tfidf_scalar_reference_and_undefined_cosine(self):
        fit=fit_tfidf(['a b','a a']);self.assertEqual(fit['vocabulary'],['a','b'])
        self.assertAlmostEqual(fit['idf'][0],1);self.assertAlmostEqual(fit['idf'][1],1+math.log(3/2))
        np.testing.assert_allclose(encode('a a b',fit),[2,1+math.log(3/2)])
        self.assertIsNone(cosine([0,0],[1,2]));self.assertAlmostEqual(cosine([1,0],[1,1]),1/math.sqrt(2))
        self.assertAlmostEqual(mix(None,.6,.7),.6);self.assertIsNone(mix(None,.6,1));self.assertEqual(mix(0,.6,.5),.3)

    def test_asof_uses_both_clocks_and_fit_only_train(self):
        rows=timed_audit([{'event':29,'known':31},{'event':31,'known':29},{'event':29,'known':30}],30)
        self.assertEqual([r['accepted'] for r in rows],[False,False,True])
        data=self.data['semantic'];before=representations(data,30)[0]
        changed=copy.deepcopy(data);next(i for i in changed['items'] if i['id']=='H')['text']='futureonly word'
        self.assertEqual(representations(changed,30)[0],before)

    def test_complete_positive_denominator_survives_missing_item(self):
        r=metrics(['C','B'],['C','D'],2)
        self.assertEqual(r['recall'],.5);self.assertAlmostEqual(r['ndcg'],1/(1+1/math.log2(3)))
        self.assertIsNone(metrics(['C'],[],2)['ndcg'])

    def test_ranking_and_explanation_are_independent(self):
        items=self.data['reranking']['items'];ids=[i['id'] for i in items];base=rule_output(ids,items)
        a=audit_output(json.dumps(base),items);self.assertTrue(a['valid']);self.assertEqual(a['ranking_score'],1)
        base['claims']=[{'item_id':'C','field':'minutes','value':5,'preference_id':'p-time'}]
        b=audit_output(json.dumps(base),items);self.assertEqual(b['ranking_score'],1);self.assertEqual(b['fact_rate'],0)
        base['ranking'][0]='X';c=audit_output(json.dumps(base),items);self.assertFalse(c['valid']);self.assertEqual(c['ranking_score'],0)
        self.assertIn('unknown_id',c['errors']);self.assertIn('missing_id',c['errors'])

    def test_illegal_ranking_has_no_coverage_even_for_true_claims(self):
        items=self.data['reranking']['items']
        row=rule_output([i['id'] for i in items],items)
        row['ranking']=['C']*6
        result=audit_output(json.dumps(row),items)
        self.assertIn('duplicate_id',result['errors'])
        self.assertEqual(result['ranking_score'],0)
        self.assertIsNone(result['top_k_covered'])
        self.assertEqual({c['item_id'] for c in result['claims'] if c['relevant']},{'C'})
        self.assertIsNone(audit_output('bad',items)['top_k_covered'])

    def test_rebuilt_request_schema_hashes_and_holdout(self):
        rows=[json.loads(x) for x in (ROOT/'evidence-v2/requests.jsonl').read_text().splitlines()]
        self.assertEqual(len(rows),720)
        self.assertEqual(len({r['input_sha'] for r in rows}),720)
        for r in rows:
            q=r['input']
            self.assertEqual(q,prompt([i['id'] for i in q['candidates']],self.data['reranking']['items']))
            self.assertEqual(r['input_sha'],digest(q))
            self.assertEqual(q['top_k'],2)
            self.assertEqual(q['schema']['claim_fields']['preference_id'],['p-topic','p-level','p-time','none'])
            self.assertEqual(q['request']['p-time'],{'field':'minutes','max':60})
        report=semantic_experiment(self.data['semantic'],json.loads((ROOT/'protocol.json').read_text()))
        probe=report['novel_history']
        self.assertNotIn(probe['query']['history'],[r['query']['history'] for r in report['tests']])
        self.assertEqual(probe['ranking'][:2],['A','E'])
        self.assertEqual(probe['metrics']['recall'],.5)
        self.assertAlmostEqual(probe['metrics']['ndcg'],1/(1+math.log2(3)))

    def test_presentation_permutation_and_pairwise_cycle(self):
        items=self.data['reranking']['items'];ids=[i['id'] for i in items]
        self.assertEqual(rule_output(ids,items),rule_output(ids[::-1],items))
        self.assertNotEqual(rule_output(ids,items,'position')['ranking'],rule_output(ids[::-1],items,'position')['ranking'])
        self.assertTrue(pairwise_cycle([['A','B'],['B','C'],['C','A']]))
        self.assertFalse(pairwise_cycle([['A','B'],['B','C']]))

    def test_test_labels_cannot_change_validation_selection(self):
        from run import queries
        protocol=json.loads((ROOT/'protocol.json').read_text());data=self.data['semantic']
        before=semantic_experiment(data,protocol);changed=queries()
        for q in changed:
            if q['split']=='test':q['positives']=['B']
        with patch('run.queries',return_value=changed):after=semantic_experiment(data,protocol)
        self.assertEqual(before['validation'],after['validation']);self.assertEqual(before['frozen_before_test'],after['frozen_before_test'])

    def test_response_evaluator_retains_missing_and_identity_failures(self):
        items=self.data['reranking']['items'];ids=[i['id'] for i in items];q=prompt(ids,items)
        requests=[{'request_id':str(n),'input':q,'input_sha':digest(q)} for n in range(3)]
        good=json.dumps(rule_output(ids,items));responses=[{'request_id':'0','input_sha':digest(q),'raw_output':good},{'request_id':'1','input_sha':'wrong','raw_output':good}]
        manifest={k:'test-only-not-a-real-model' for k in ['model_id','revision','tokenizer_revision','prompt_version','dtype','device','generation_config']}
        r=evaluate(requests,responses,manifest);self.assertEqual(r['requests_total'],3);self.assertEqual(r['invalid_requests'],2);self.assertAlmostEqual(r['ndcg_all_requests'],1/3)
        self.assertEqual(r['results'][2]['errors'],['missing_response'])
    def test_frozen_request_content_is_verified_before_scoring(self):
        req=json.loads((ROOT/'evidence/requests.jsonl').read_text().splitlines()[0])
        items=req['input']['candidates'];raw=json.dumps(rule_output([i['id'] for i in items],items))
        response={'request_id':req['request_id'],'input_sha':req['input_sha'],'raw_output':raw}
        manifest={k:'test-only-not-a-real-model' for k in ['model_id','revision','tokenizer_revision','prompt_version','dtype','device','generation_config']}
        baseline=evaluate([req],[response],manifest)
        self.assertTrue(baseline['results'][0]['valid'])
        changed=copy.deepcopy(req);changed['input']['candidates'][0]['minutes']=999
        self.assertNotEqual(digest(changed['input']),changed['input_sha'])
        with self.assertRaisesRegex(ValueError,'request_input_identity_mismatch'):
            evaluate([changed],[response],manifest)
        # Corrupt frozen input must be rejected even when its model response is missing.
        with self.assertRaisesRegex(ValueError,'request_input_identity_mismatch'):
            evaluate([changed],[],manifest)
        changed['input_sha']=digest(changed['input'])
        rebound=evaluate([changed],[response],manifest)
        self.assertEqual(rebound['results'][0]['errors'],['input_identity_mismatch'])
        self.assertEqual(rebound['ndcg_all_requests'],0)

if __name__=='__main__':unittest.main()
