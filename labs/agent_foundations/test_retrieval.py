import copy
import math
import unittest
from retrieval import *

class RetrievalTests(unittest.TestCase):
    def test_chunk_identity_and_source_slice(self):
        for row in chunks(width=25,overlap=5):
            source=next(d for d in DOCS if d['id']==row['id'] and d['version']==row['version'])
            self.assertEqual(row['text'],source['text'][row['start']:row['end']])
            self.assertEqual(row['source_sha256'],digest(source))
        with self.assertRaises(ValueError):chunks(width=20,overlap=20)
    def test_bm25_hand_calculation(self):
        rows=[{'text':'a a','chunk_id':'a'},{'text':'b b','chunk_id':'b'}]
        self.assertAlmostEqual(rank(rows,'a','bm25')[0]['score'],math.log(2)*2*2.2/3.2)
    def test_dense_is_trained_and_oov_zero(self):
        m=train_embedding(epochs=8)
        self.assertLess(m['loss_last_epoch'],m['loss_first_epoch'])
        self.assertEqual(embed('unseenword',m),[0]*8)
        self.assertEqual(m['weights_sha256'],train_embedding(epochs=8)['weights_sha256'])
    def test_evidence_and_citation_independently_checked(self):
        context=[r for r in chunks() if r['id']=='shipping' and r['version']==2]
        answer=generate(context);self.assertTrue(oracle(context,answer)['answer_correct'])
        wrong=copy.deepcopy(answer);wrong['citation']['end']-=1
        self.assertFalse(oracle(context,wrong)['citation_verified'])
        old=[r for r in chunks() if not r['current']]
        self.assertEqual(generate(old)['status'],'refuse')
        self.assertFalse(oracle(old,answer)['evidence_recalled'])
    def test_same_offsets_do_not_make_versions_interchangeable(self):
        pair=rank(chunks(),QUERY,'bm25')[:2]
        self.assertEqual([r['version'] for r in pair],[1,2])
        answer=generate(pair)
        for key,value in [('chunk_id','shipping@1:0:57'),('source_sha256',pair[0]['source_sha256']),('start',False)]:
            wrong=copy.deepcopy(answer);wrong['citation'][key]=value
            audit=oracle(pair,wrong)
            self.assertTrue(audit['amount_correct'] and audit['evidence_recalled'])
            self.assertFalse(audit['citation_verified'] or audit['answer_correct'])
        for key,value in [('id','pickup'),('version',1),('text',pair[1]['text']+'!'),('source_sha256',''),('end',57)]:
            self.assertFalse(oracle([{**pair[1],key:value}],answer)['citation_verified'])
    def test_reranking_changes_which_single_chunk_is_read(self):
        report=experiment()
        for row in report['comparison']:
            cases=row['reading_comparison']
            self.assertTrue(cases['top1']['oracle']['refusal'])
            for mode,count in [('top2_all',2),('top2_rerank_read1',1)]:
                self.assertEqual(len(cases[mode]['read_chunks']),count)
                self.assertTrue(cases[mode]['oracle']['answer_correct'])
        swapped=next(r for r in report['failure_matrix'] if r['case']=='wrong_version')
        self.assertFalse(swapped['oracle']['citation_verified'])
    def test_short_chunks_conflict_and_fusion(self):
        self.assertEqual(generate(chunks(width=25,overlap=0))['status'],'refuse')
        altered={**DOCS[1],'text':DOCS[1]['text'].replace('8 yuan','9 yuan')}
        self.assertEqual(generate(chunks()+chunks([altered]))['status'],'refuse')
        a=[{'chunk_id':'x'},{'chunk_id':'y'}];b=list(reversed(a))
        fused=hybrid(a,b);self.assertAlmostEqual(fused[0]['score'],1/61+1/62)
    def test_serialized_index_rejects_source_drift(self):
        index={'schema':'foundation-index/v1','corpus_sha256':digest(DOCS),'tokenizer':'ascii-words-and-digits/v1',
               'chunk_chars':140,'overlap_chars':20,'chunks':chunks(),'embedding':train_embedding(epochs=1)}
        restored=json.loads(json.dumps(index));self.assertEqual(query_index(restored,DOCS,QUERY)[0]['id'],'shipping')
        with self.assertRaisesRegex(ValueError,'stale_index'):query_index(restored,DOCS[:-1],QUERY)
        restored['chunks'][0]['text']='tampered'
        with self.assertRaisesRegex(ValueError,'chunk_manifest'):query_index(restored,DOCS,QUERY)

if __name__=='__main__':unittest.main()
