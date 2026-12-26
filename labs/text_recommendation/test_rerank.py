import json
import unittest
from transformers import AutoTokenizer
from .rerank import load_requests,render,DESTINATION,audit_output,rule_output

class RerankTests(unittest.TestCase):
    def test_four_orders_keep_the_same_candidate_facts(self):
        rows,_=load_requests();self.assertEqual(len(rows),4)
        first=sorted(rows[0]['input']['candidates'],key=lambda x:x['id'])
        for r in rows:self.assertEqual(sorted(r['input']['candidates'],key=lambda x:x['id']),first)
        self.assertEqual(len({tuple(x['id'] for x in r['input']['candidates']) for r in rows}),4)

    def test_ranking_and_evidence_are_separate(self):
        rows,_=load_requests();items=rows[0]['input']['candidates'];order=[x['id'] for x in items]
        valid=rule_output(order,items);good=audit_output(json.dumps(valid),items)
        self.assertEqual(good['ranking_score'],1.)
        empty=audit_output(json.dumps({**valid,'claims':[]}),items)
        self.assertTrue(empty['valid']);self.assertEqual(empty['ranking_score'],1.);self.assertIsNone(empty['fact_rate']);self.assertEqual(empty['top_k_covered'],0)
        duplicate=audit_output(json.dumps({**valid,'ranking':['C']*6}),items)
        self.assertFalse(duplicate['valid']);self.assertEqual(duplicate['ranking_score'],0.)
        unsupported=audit_output(json.dumps({**valid,'claims':[{'item_id':'C','field':'minutes','value':1,'preference_id':'p-time'}]}),items)
        self.assertEqual(unsupported['fact_rate'],0.)

    def test_report_grid_and_denominators(self):
        import tempfile
        from pathlib import Path
        from .rerank import HERE,verify_report,summarize
        path=HERE/'evidence/rerank-report.json'
        report=json.loads(path.read_text())
        rows=report['free']
        self.assertEqual([len(r['output_ids']) for r in rows].count(96),9)
        self.assertEqual([(r['request_id'],r['seed']) for r in rows if len(r['output_ids'])==12],
                         [('p143',22),('p359',22),('p719',22)])
        valid=verify_report(path)['free']
        self.assertEqual((valid['runs'],valid['input_tokens'],valid['generated_tokens'],valid['coverage_defined']),(12,2700,900,0))
        with tempfile.TemporaryDirectory() as tmp:
            copy=Path(tmp)/'copy.json'
            for changed in (rows[1:],rows[1:]+[rows[1]],[*rows[1:],dict(rows[0],seed=42)]):
                copy.write_text(json.dumps(dict(report,free=changed)))
                with self.assertRaisesRegex(ValueError,'grid'):verify_report(copy)
        with self.assertRaisesRegex(ValueError,'grid'):summarize(report['scored'][1:],sampled=False)
        bogus=[dict(r,audit=dict(r['audit'],top_k_covered=2)) for r in rows]
        self.assertEqual(summarize(bogus)['explanations_cover_top2'],0)

    def test_minutes_rule_and_legal_length_probe(self):
        from .rerank import minutes_rule,audit_minutes,summarize
        from .budget_probe import example
        tok=AutoTokenizer.from_pretrained(DESTINATION,local_files_only=True,trust_remote_code=False)
        runs=[]
        for r,legacy in zip(load_requests()[0],load_requests(archive=True)[0]):
            self.assertEqual(render(r),render(legacy))
            self.assertEqual(render(r,True),render(legacy,True))
            items=r['input']['candidates']
            raw=example(items)
            self.assertEqual(len(tok.encode(raw,add_special_tokens=False)),72)
            self.assertEqual(json.loads(raw)['ranking'],list('CDBEGH'))
            self.assertTrue(audit_minutes(raw,items)['valid'])
            self.assertEqual(audit_minutes(raw,items)['top_k_covered'],2)
            legacy_rule=rule_output([i['id'] for i in items],items)
            self.assertIn('minutes_only',audit_minutes(json.dumps(legacy_rule),items)['errors'])
            runs.append(dict(request_id=r['request_id'],audit=audit_minutes(minutes_rule(items),items)))
        result=summarize(runs,sampled=False)
        self.assertEqual([result[k] for k in ['valid','facts_supported','claims_checked','explanations_cover_top2','ndcg_at_2_all_runs']],[4,8,8,4,1.])

    def test_actual_tokenizer_prefix_contract(self):
        rows,_=load_requests();tokenizer=AutoTokenizer.from_pretrained(DESTINATION,local_files_only=True,trust_remote_code=False)
        for request in rows:
            messages=render(request,True);prefix=tokenizer.apply_chat_template(messages,tokenize=True,add_generation_prompt=True)
            for item in request['input']['candidates']:
                label=item['id'];encoded=tokenizer.encode(label,add_special_tokens=False);self.assertEqual(len(encoded),1)
                whole=tokenizer.apply_chat_template(messages+[{'role':'assistant','content':label}],tokenize=True,add_generation_prompt=False)
                self.assertEqual(whole[:len(prefix)],prefix);self.assertEqual(whole[len(prefix)],encoded[0])

if __name__=='__main__':unittest.main()
