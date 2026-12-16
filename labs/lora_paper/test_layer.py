import unittest
import torch
from .layer import LoRALinear, task, loss


class LayerTests(unittest.TestCase):
    def test_independent_first_step_and_input_gradient(self):
        base = torch.tensor([[1., -1.]], dtype=torch.float64)
        model = LoRALinear(base, 1)
        with torch.no_grad():
            model.a.copy_(torch.tensor([[1., 2.]], dtype=torch.float64))
        x = torch.tensor([[3., 4.]], dtype=torch.float64, requires_grad=True)
        value = (model(x) - 2).square().sum() / 2
        self.assertEqual(value.item(), 4.5)
        value.backward()
        torch.testing.assert_close(model.a.grad, torch.zeros_like(model.a))
        torch.testing.assert_close(model.b.grad, torch.tensor([[-33.]], dtype=torch.float64))
        torch.testing.assert_close(x.grad, torch.tensor([[-3., 3.]], dtype=torch.float64))
        self.assertIsNone(model.weight.grad)
        torch.optim.SGD([model.a, model.b], lr=.001).step()
        self.assertAlmostEqual(model(x).item(), -.637)
        torch.testing.assert_close(model.weight, base, rtol=0, atol=0)

    def test_gradcheck_independent_finite_difference(self):
        g = torch.Generator().manual_seed(8)
        x, a, b = [torch.randn(*s, dtype=torch.float64, generator=g).requires_grad_()
                   for s in ((3, 4), (2, 4), (5, 2))]
        weight = torch.randn(5, 4, generator=g, dtype=torch.float64)
        self.assertTrue(torch.autograd.gradcheck(lambda xx, aa, bb:
            xx @ weight.T + .7 * (xx @ aa.T) @ bb.T, (x, a, b)))

    def test_zero_factors_stall_and_merge_is_not_double_applied(self):
        base, _, data = task()
        model = LoRALinear(base, 2)
        with torch.no_grad():
            model.a.zero_()
        loss(model, data["train"]).backward()
        for p in (model.a, model.b):
            torch.testing.assert_close(p.grad, torch.zeros_like(p))
        with torch.no_grad():
            model.a.fill_(.2); model.b.fill_(.3)
        x = data["test"][0]
        torch.testing.assert_close(model(x), x @ model.merged_weight().T, rtol=1e-12, atol=1e-12)
        duplicate = x @ model.merged_weight().T + (x @ model.a.T) @ model.b.T
        self.assertGreater((duplicate - model(x)).abs().max().item(), .1)

    def test_adapter_identity_validation_is_atomic(self):
        base, _, _ = task()
        model = LoRALinear(base, 2)
        data = model.adapter()
        data["a"].fill_(1)
        data["b"][0, 0] = float("nan")
        before = model.a.detach().clone()
        with self.assertRaises(ValueError):
            model.load_adapter(data)
        torch.testing.assert_close(model.a, before, rtol=0, atol=0)
        wrong = LoRALinear(base + .001, 2)
        with self.assertRaises(ValueError):
            wrong.load_adapter(model.adapter())

    def test_shape_parameter_counts_and_common_initial_function(self):
        base, delta, data = task()
        self.assertEqual(torch.linalg.matrix_rank(delta).item(), 2)
        models = [LoRALinear(base, rank) for rank in (1, 2, 4)]
        self.assertEqual([m.a.numel()+m.b.numel() for m in models], [14, 28, 56])
        for model in models:
            torch.testing.assert_close(model(data["train"][0]), data["train"][0] @ base.T)
            torch.testing.assert_close(model.a[0], models[0].a[0])
        self.assertGreater(56, base.numel())


if __name__ == "__main__":
    unittest.main()
