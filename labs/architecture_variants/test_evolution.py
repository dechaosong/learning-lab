import unittest,torch
from .evolution import visibility,budget,run
class EvolutionTests(unittest.TestCase):
 def test_counts(self):
  self.assertEqual([int(visibility(8,k).sum()) for k in ('full','window','sparse')],[36,21,26])
  self.assertFalse(torch.triu(visibility(8,'sparse'),1).any())
 def test_budget(self):
  self.assertEqual(budget()['gqa'],512);self.assertEqual(budget(16)['gqa'],1024);self.assertEqual(budget(16)['recurrent_toy'],24)
 def test_independent_mask_and_factorization(self):
  r=run();self.assertEqual(r['visibility']['window']['last_output'],0);self.assertGreater(r['visibility']['full']['last_output'],0);self.assertLess(r['latent_factorization_error'],1e-12)
if __name__=='__main__':unittest.main()
