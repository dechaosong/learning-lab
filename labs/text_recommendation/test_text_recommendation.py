import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import numpy as np
import torch
from . import run

class RecommendationTests(unittest.TestCase):
    def test_independent_complete_denominator(self):
        scores=np.array([[.1,.9,.8],[.3,.2,.1]])
        truth=np.array([[True,False,True],[False,False,False]])
        seen=np.zeros_like(truth)
        with patch.dict(run.PROTOCOL,k=2):r=run.evaluate(scores,truth,seen)
        self.assertEqual(r['positive_denominator'],2)
        self.assertEqual(r['queries_with_positives'],1)
        self.assertEqual(r['queries_without_positives'],1)
        self.assertEqual(r['macro_recall'],.5)
        self.assertAlmostEqual(r['macro_ndcg'],(1/np.log2(3))/(1+1/np.log2(3)))

    def test_seen_and_ties(self):
        scores=np.array([[5.,5.,5.]])
        seen=np.array([[True,False,False]])
        with patch.dict(run.PROTOCOL,k=2):self.assertEqual(run.ranking(scores,seen).tolist(),[[1,2]])
        self.assertEqual(run.percentile(scores).tolist(),[[.5,.5,.5]])
        self.assertEqual(run.percentile(np.array([[1.,2.,2.]])).tolist(),[[0.,.75,.75]])
        with patch.dict(run.PROTOCOL,k=2):
            with self.assertRaises(ValueError):run.ranking(np.array([[.2,.1,.9]]),np.array([[True,True,False]]))

    def test_only_finite_unseen_scores_can_fill_k(self):
        scores=np.ones((1,12))
        seen=np.zeros_like(scores,dtype=bool)
        seen[0,0]=True
        scores[0,:3]=-np.inf
        with self.assertRaisesRegex(ValueError,'Fewer than K'):run.ranking(scores,seen)
        scores[0,2]=.3
        for bad in (-np.inf,np.inf,np.nan):
            scores[0,1]=bad
            self.assertEqual(run.ranking(scores,seen).tolist(),[list(range(3,12))+[2]])

    def test_mean_pool_and_normalization(self):
        # PAD activation is intentionally huge; it must not affect valid mean.
        h=np.array([[[1.,0.],[0.,1.],[100.,100.]]]);mask=np.array([[[1],[1],[0]]])
        mean=(h*mask).sum(1)/mask.sum(1)
        np.testing.assert_allclose(run.normalize(mean),[[1/np.sqrt(2),1/np.sqrt(2)]])
        np.testing.assert_array_equal(run.normalize(np.zeros((1,2))),[[0.,0.]])

    def test_cache_identity_payload_and_nonfinite(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp);np.savez(path/'v.npz',vectors=np.ones((2,3)))
            expected={'model':'pinned','text_sha':'abc','pooling':'mean','payload_sha256':run.sha256(path/'v.npz')}
            run.dump(path/'binding.json',expected)
            self.assertEqual(run.bound_arrays(path,'v.npz','binding.json',expected)['vectors'].shape,(2,3))
            for key in ['model','text_sha','pooling']:
                with self.assertRaises(ValueError):run.bound_arrays(path,'v.npz','binding.json',{**expected,key:'changed'})
            np.savez(path/'v.npz',vectors=np.zeros((2,3)))
            with self.assertRaises(ValueError):run.bound_arrays(path,'v.npz','binding.json',expected)
            np.savez(path/'v.npz',vectors=np.array([[np.nan]]));expected['payload_sha256']=run.sha256(path/'v.npz');run.dump(path/'binding.json',expected)
            with self.assertRaises(ValueError):run.bound_arrays(path,'v.npz','binding.json',expected)

    def test_real_mf_updates_and_cold_item_override(self):
        torch.set_num_threads(1);train=np.array([[1,0,0],[0,1,0]],dtype=bool)
        with patch.dict(run.PROTOCOL,mf_updates=3,mf_batch=5,mf_rank=2):s,r,_,_=run.fit_mf(train,7,.01)
        self.assertEqual(r['positive_reads'],15);self.assertEqual(r['parameters'],10)
        self.assertTrue(np.isfinite(s[:,:2]).all());np.testing.assert_array_equal(s[:,2],[-np.inf,-np.inf])
        self.assertLess(r['loss'][-1],r['loss'][0])

if __name__=='__main__':unittest.main()
