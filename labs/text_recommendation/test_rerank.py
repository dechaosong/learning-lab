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

    def test_actual_tokenizer_prefix_contract(self):
        rows,_=load_requests();tokenizer=AutoTokenizer.from_pretrained(DESTINATION,local_files_only=True,trust_remote_code=False)
        for request in rows:
            messages=render(request,True);prefix=tokenizer.apply_chat_template(messages,tokenize=True,add_generation_prompt=True)
            for item in request['input']['candidates']:
                label=item['id'];encoded=tokenizer.encode(label,add_special_tokens=False);self.assertEqual(len(encoded),1)
                whole=tokenizer.apply_chat_template(messages+[{'role':'assistant','content':label}],tokenize=True,add_generation_prompt=False)
                self.assertEqual(whole[:len(prefix)],prefix);self.assertEqual(whole[len(prefix)],encoded[0])

if __name__=='__main__':unittest.main()
