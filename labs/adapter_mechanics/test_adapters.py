import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import torch
from labs.adapter_mechanics.run import PROTOCOL, adapt, base, dequantize, nf4_audit, quantize, train


class AdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):torch.set_num_threads(1)

    def test_independent_parameter_counts_and_freezing(self):
        # V*D twice + Q/K/V/O + three FFN matrices + three RMSNorms.
        count=2*13*16+(16*16+2*8*16+16*16)+3*32*16+3*16
        self.assertEqual(count,2768)
        expected={'full':count,'head':13*16,'qv':2*(16+16)+2*(8+16),'ffn':3*2*(16+32)}
        for method,n in expected.items():
            m=adapt(base(11),method)
            self.assertEqual(sum(p.numel() for p in m.parameters() if p.requires_grad),n)
            if method in ['qv','ffn']:
                self.assertTrue(all('lora_' in name for name,p in m.named_parameters() if p.requires_grad))

    def test_packed_nibbles_and_frozen_input_gradient(self):
        r=nf4_audit()
        self.assertEqual(r['payload'],[63,138,241,197])
        self.assertEqual((r['codes_bytes'],r['scale_bytes'],r['decoded_bytes']),(4,16,64))
        self.assertEqual(r['first_gradients']['a'],[[0.,0.,0.,0.]])
        self.assertTrue(any(x!=0 for x in r['first_gradients']['input'][0]))
        self.assertLess(r['merge_error'],1e-12)
        self.assertGreater(r['requantized_output_error'],.001)
        self.assertFalse(r['bitsandbytes_executed'])
        z=torch.zeros(2,4,dtype=torch.float64)
        p,s=quantize(z)
        torch.testing.assert_close(dequantize(p,s),z)

    def test_actual_adapter_roundtrip_and_wrong_base(self):
        with tempfile.TemporaryDirectory() as folder,patch.dict(PROTOCOL,updates=2,batch=3):
            r=train('qv',.01,19,Path(folder)/'adapter')
        self.assertEqual(r['updates'],2)
        self.assertEqual(r['target_reads'],2*3*8)
        self.assertEqual(r['frozen_sha256_before'],r['frozen_sha256_after'])
        self.assertEqual(r['reload_error'],0.)
        self.assertLess(r['merge_error'],1e-5)
        self.assertTrue(r['wrong_base_refused'])

    def test_evidence_complete_and_paired(self):
        r=json.loads((Path(__file__).parent/'evidence/report.json').read_text())
        self.assertTrue(r['complete'])
        self.assertEqual(len(r['trials']),24)
        for seed in [11,22,33]:
            rows=[x for x in r['trials'] if x['seed']==seed]
            for key in ['initial_base_sha256','batch_sha256']:
                self.assertEqual(len({x[key] for x in rows}),1)
        for t in r['trials']:
            self.assertEqual(t['target_reads'],1920)
            self.assertEqual(t['validation']['targets'],48)
            self.assertEqual(t['frozen_sha256_before'],t['frozen_sha256_after'])
            if t['method'] in ['qv','ffn']:
                self.assertTrue(all(v==0 for n,v in t['first_grad_norms'].items() if 'lora_A' in n))
                self.assertTrue(any(v>0 for n,v in t['first_grad_norms'].items() if 'lora_B' in n))


if __name__=='__main__':unittest.main()
