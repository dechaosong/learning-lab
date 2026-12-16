import json
from pathlib import Path
import tempfile
import unittest
from text_corpus import load_corpus

class CorpusTests(unittest.TestCase):
    def test_document_split_train_only_vocab_and_target_coverage(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            (p/'train.txt').write_text('甲'*70)
            (p/'val.txt').write_text('乙甲')
            (p/'manifest.json').write_text(json.dumps({'version':'test','documents':[{'file':'train.txt','split':'train','source':'original','license':'CC0'},{'file':'val.txt','split':'validation','source':'original','license':'CC0'}]}))
            rows,m=load_corpus(p/'manifest.json')
            self.assertNotIn('乙',m['tokenizer'])
            self.assertEqual(rows['validation'][0]['ids'],[0,2,3,1])
            self.assertEqual(sum(len(r['ids'])-1 for r in rows['train']),71)
            self.assertTrue(all(r['template']=='train.txt' for r in rows['train']))

    def test_duplicate_text_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            for name in ['a','b']:(p/(name+'.txt')).write_text('same')
            (p/'manifest.json').write_text(json.dumps({'version':'test','documents':[{'file':'a.txt','split':'train','source':'original','license':'CC0'},{'file':'b.txt','split':'validation','source':'original','license':'CC0'}]}))
            with self.assertRaises(ValueError):load_corpus(p/'manifest.json')

if __name__=='__main__':unittest.main()
