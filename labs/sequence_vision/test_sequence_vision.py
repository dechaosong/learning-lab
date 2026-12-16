import importlib.util
from pathlib import Path
import tempfile
import unittest
import torch
from torch import nn
spec=importlib.util.spec_from_file_location('sequence_vision_run',Path(__file__).with_name('run.py'));lab=importlib.util.module_from_spec(spec);spec.loader.exec_module(lab)

class Checks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):lab.setup()
    def test_conv2d_known_cross_correlation_and_parameters(self):
        x=torch.tensor([[0,0,1,0,0]]*5,dtype=torch.float64)[None,None]
        k=torch.tensor([[1,0,-1]]*3,dtype=torch.float64)[None,None]
        result=nn.functional.conv2d(x,k)
        torch.testing.assert_close(result,torch.tensor([[[-3,0,3]]*3],dtype=torch.float64).unsqueeze(0),rtol=0,atol=0)
        torch.testing.assert_close(nn.functional.conv2d(x,k.flip((-1,-2))),-result,rtol=0,atol=0)
        self.assertEqual(sum(p.numel() for p in lab.model('vision','cnn').parameters()),198)
        self.assertEqual(sum(p.numel() for p in lab.model('vision','mlp').parameters()),1074)
    def test_packed_padding_invariance_and_state_reset(self):
        for kind in ('rnn','lstm'):
            torch.manual_seed(11);net=lab.model('memory',kind)
            sample=lab.data('memory')['test'];x=sample['x'][:5].clone();length=sample['lengths'][:5]
            baseline=net(x,length)
            changed=x.clone()
            for i,n in enumerate(length):changed[i,n:]=999
            torch.testing.assert_close(net(changed,length),baseline,rtol=0,atol=0)
            net(sample['x'][-5:],sample['lengths'][-5:])
            torch.testing.assert_close(net(x,length),baseline,rtol=0,atol=0)
            individual=torch.cat([net(x[i:i+1],length[i:i+1]) for i in range(len(x))])
            torch.testing.assert_close(individual,baseline,rtol=1e-12,atol=1e-12)
    def test_rnn_bptt_matches_independent_scalar_product(self):
        cell=nn.RNNCell(1,1,bias=False).double()
        with torch.no_grad():cell.weight_ih.fill_(.5);cell.weight_hh.fill_(.8)
        h0=torch.tensor([[.1]],dtype=torch.float64,requires_grad=True);h=h0;product=1.
        for x in (1.,0.,-.5,0.):
            h=cell(torch.tensor([[x]],dtype=torch.float64),h);product*=.8*(1-float(h.detach())**2)
        gradient=torch.autograd.grad(h,h0)[0]
        self.assertAlmostEqual(float(gradient),product,places=12)
    def test_scalar_lstm_gru_gate_conventions_match_framework(self):
        x=torch.tensor([[.5]],dtype=torch.float64);h=torch.tensor([[.2]],dtype=torch.float64);c=torch.tensor([[-.1]],dtype=torch.float64)
        cell=nn.LSTMCell(1,1).double()
        with torch.no_grad():
            cell.weight_ih.copy_(torch.tensor([[.6],[.4],[.7],[.5]],dtype=torch.float64))
            cell.weight_hh.copy_(torch.tensor([[-.3],[.5],[.2],[.2]],dtype=torch.float64))
            cell.bias_ih.copy_(torch.tensor([0.,1.,0.,0.],dtype=torch.float64));cell.bias_hh.zero_()
        actual_h,actual_c=cell(x,(h,c))
        expected_c=torch.sigmoid(torch.tensor(1.3,dtype=torch.float64))*(-.1)+torch.sigmoid(torch.tensor(.24,dtype=torch.float64))*torch.tanh(torch.tensor(.39,dtype=torch.float64))
        expected_h=torch.sigmoid(torch.tensor(.29,dtype=torch.float64))*torch.tanh(expected_c)
        self.assertAlmostEqual(float(actual_c.detach()),float(expected_c),places=12)
        self.assertAlmostEqual(float(actual_h.detach()),float(expected_h),places=12)
        gru=nn.GRUCell(1,1).double()
        with torch.no_grad():
            gru.weight_ih.copy_(torch.tensor([[.4],[.2],[.6]],dtype=torch.float64));gru.weight_hh.copy_(torch.tensor([[.3],[.5],[.8]],dtype=torch.float64))
            gru.bias_ih.zero_();gru.bias_hh.copy_(torch.tensor([0.,0.,.1],dtype=torch.float64))
        reset=torch.sigmoid(torch.tensor(.26,dtype=torch.float64));keep=torch.sigmoid(torch.tensor(.2,dtype=torch.float64))
        expected=(1-keep)*torch.tanh(.3+reset*.26)+keep*.2
        self.assertAlmostEqual(float(gru(x,h).detach()),float(expected),places=12)
        self.assertEqual(sum(p.numel() for p in lab.model('memory','rnn').parameters()),114)
        self.assertEqual(sum(p.numel() for p in lab.model('memory','lstm').parameters()),402)

    def test_data_splits_and_memory_targets(self):
        for task in ('vision','memory'):
            d=lab.data(task);sets=[set(v['ids'].tolist()) for v in d.values()]
            self.assertEqual(sum(map(len,sets)),len(set.union(*sets)))
            if task=='memory':
                for split in d.values():
                    self.assertTrue(torch.equal((split['x'][:,0,0]>0).long(),split['y']))
                    self.assertEqual(set(split['lengths'].tolist()),{4,8,16})
    def test_small_real_training_is_finite_and_keeps_paired_batch_order(self):
        for task,kinds in [('vision',('cnn','mlp')),('memory',('rnn','lstm'))]:
            rows=[]
            for kind in kinds:
                _,row=lab.train_one(task,kind,11,.01,8,lab.data(task));rows.append(row)
                self.assertEqual(row['status'],'ok');self.assertEqual(row['completed_updates'],8)
                self.assertTrue(all(torch.isfinite(torch.tensor(s['loss'])) for s in row['trace']))
            self.assertEqual([x['ids'] for x in rows[0]['trace']],[x['ids'] for x in rows[1]['trace']])

if __name__=='__main__':unittest.main()
