import copy
import json
import math
from pathlib import Path
import tempfile
import unittest
from decisions import choice,score,noul,risk_coverage,freeze_threshold,calibration,compose,decide
from evaluate import load,freeze,evaluate


class DecisionTests(unittest.TestCase):
    def test_official_formula_examples(self):
        self.assertAlmostEqual(choice([.6,.3,.1])['confidence'],.4)
        self.assertAlmostEqual(choice([.6,.2,.2])['confidence'],.4)
        s=score([0,.57,.43]);self.assertAlmostEqual(s['score'],1.43);self.assertAlmostEqual(s['confidence'],.355)
        self.assertAlmostEqual(score([0,.5,.5])['confidence'],.25);self.assertEqual(score([.5,0,.5])['confidence'],0)
        self.assertEqual(noul(.2),{'type':'noul','noul':.2})
    def test_invalid_distributions_are_not_normalized_silently(self):
        for p in ([.6,.3,.2],[1],[-.1,1.1],[float('nan'),.5],[True,0]):
            with self.assertRaises(ValueError):choice(p)
        with self.assertRaises(ValueError):noul(2)
    def test_threshold_uses_validation_only_and_rejects_holdout_fit(self):
        rows,truth=load();v=[r for r in rows if r['split']=='validation'];policy=freeze_threshold(v,truth)
        self.assertEqual(policy['threshold'],.5)
        with self.assertRaises(ValueError):freeze_threshold(rows,truth)
        self.assertEqual(risk_coverage(v,truth,.5)['accepted'],4)
    def test_heldout_and_shift_keep_same_threshold_and_full_denominators(self):
        rows,truth=load()
        t=risk_coverage([r for r in rows if r['split']=='test'],truth,.5)
        s=risk_coverage([r for r in rows if r['split']=='shift'],truth,.5)
        self.assertEqual((t['total'],t['accepted'],t['errors']),(8,5,1))
        self.assertEqual((s['total'],s['accepted'],s['errors']),(8,5,3))
        self.assertEqual(t['risk'],.2);self.assertEqual(s['risk'],.6)
        empty=risk_coverage(rows,truth,1);self.assertEqual(empty['accepted'],0);self.assertIsNone(empty['risk'])
    def test_probability_calibration_uses_truth_not_confidence(self):
        rows,truth=load();v=[r for r in rows if r['split']=='test'];s=[r for r in rows if r['split']=='shift']
        self.assertAlmostEqual(calibration(v,truth)['binary_brier'],.013125)
        self.assertAlmostEqual(calibration(s,truth)['binary_brier'],.64)
        self.assertAlmostEqual(calibration(s,truth)['ece_three_fixed_bins'],.8)
    def test_interface_conversion_not_a_model_quality_claim(self):
        rows,_=load()
        for row in rows:self.assertEqual(decide(row,'json-fixture'),decide(row,'typed-fixture'))
        self.assertIsNone(decide(rows[0],'rule')['confidence'])
    def test_high_confidence_never_creates_permission(self):
        self.assertEqual(compose('catalog',0,1,[])['action'],'denied')
        self.assertEqual(compose('catalog',1,1,['catalog_query'])['action'],'manual_review')
        self.assertEqual(compose('manual',0,1,['catalog_query'])['action'],'manual_review')
        self.assertEqual(compose('manual',0,1,[])['action'],'manual_review')
        self.assertEqual(compose('summary',0,1,['catalog_query'])['action'],'denied')
        self.assertEqual(compose('catalog',0,.2,['catalog_query'])['action'],'abstain')
        with self.assertRaises(ValueError):compose('catalog',0,float('nan'),['catalog_query'])
    def test_freeze_artifact_is_bound_and_modified_threshold_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'policy.json';out=Path(d)/'report.json';freeze(p);r=evaluate(p,out)
            self.assertEqual(r['frozen_threshold'],.5);self.assertEqual(r['external_calls'],0)
            policy=json.loads(p.read_text());policy['threshold']=.75;p.write_text(json.dumps(policy))
            with self.assertRaisesRegex(ValueError,'frozen_policy_content_changed'):evaluate(p,Path(d)/'bad.json')


if __name__=='__main__':unittest.main(verbosity=2)
