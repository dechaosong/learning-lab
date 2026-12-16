import copy
import unittest
from inspect_config import load_snapshot,ledger,inspect,meta_model

class LedgerTests(unittest.TestCase):
    def test_official_reference(self):
        c,_=load_snapshot();r=ledger(c)
        self.assertEqual(r['unique_parameters'],494032768)
        self.assertEqual(r['layer_total'],14912384)
        self.assertEqual(r['kv_cache_bytes'],1572864)
    def test_tiny_hand_count_and_sharing(self):
        c,_=load_snapshot();c.update(hidden_size=4,num_attention_heads=2,num_key_value_heads=1,intermediate_size=8,num_hidden_layers=2,vocab_size=10)
        # By hand: embedding40; per block attention56+FFN96+two scales8=160; final4.
        self.assertEqual(ledger(c,tokens=3)['unique_parameters'],364)
        self.assertEqual(ledger(c,tokens=3)['kv_cache_bytes'],48)
        c['tie_word_embeddings']=False
        self.assertEqual(ledger(c)['unique_parameters'],404)
    def test_bad_config(self):
        c,_=load_snapshot();c['num_key_value_heads']=3
        with self.assertRaises(ValueError):ledger(c)
        c,_=load_snapshot()
        with self.assertRaises(ValueError):ledger(c,tokens=0)

class MetaTests(unittest.TestCase):
    def test_real_meta_shapes_and_unique_identity(self):
        c,_=load_snapshot();r=inspect(c,tokens=3,with_meta=True)
        self.assertEqual(r['meta']['unique_parameters'],494032768)
        self.assertEqual(r['meta']['logits_shape'],[1,3,151936])
        self.assertTrue(r['meta']['embedding_head_same_parameter'])
        self.assertEqual(r['meta']['tensor_shapes']['layers.0.k_proj.weight'],[128,896])
        self.assertEqual(r['meta']['tensor_shapes']['layers.0.gate_proj.weight'],[4864,896])
        self.assertEqual(r['meta']['named_entries_without_deduplication']-r['meta']['unique_parameters'],151936*896)
    def test_untied_adds_real_parameter_object(self):
        c,_=load_snapshot();c['tie_word_embeddings']=False
        m=meta_model(c)
        self.assertIsNot(m.embed_tokens.weight,m.lm_head.weight)
        self.assertEqual(sum(p.numel() for p in m.parameters()),630167424)
if __name__=='__main__':unittest.main()
