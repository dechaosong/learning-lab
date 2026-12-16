"""Independent contract checks; no pretrained weights or network required."""
import unittest

import torch
from transformers import LlamaConfig, LlamaForCausalLM
from peft import LoraConfig, get_peft_model

from .data import encode, exact, examples
from .engine import token_loss


class TokenizerFixture:
    def apply_chat_template(self, messages, tokenize, add_generation_prompt):
        # One fixed prompt, a distinct answer token and an end marker.
        return [3, 4, 5] if add_generation_prompt else [3, 4, 5, 6, 7]


class LogitFixture(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.logits = torch.nn.Parameter(torch.tensor([[[0., 0.], [0., 0.], [0., 0.], [0., 0.]]], dtype=torch.float64))

    def forward(self, **kwargs):
        return type('Output', (), {'logits': self.logits})()


class AdaptationTests(unittest.TestCase):
    def test_template_boundary_and_no_silent_truncation(self):
        row = encode(TokenizerFixture(), {'question': 'q', 'answer': 'a'})
        self.assertEqual(row['labels'], [-100, -100, -100, 6, 7])
        self.assertEqual(row['target_count'], 2)
        class Broken(TokenizerFixture):
            def apply_chat_template(self, messages, tokenize, add_generation_prompt):
                return [3, 4, 5] if add_generation_prompt else [3, 4, 99, 6, 7]
        with self.assertRaises(ValueError):
            encode(Broken(), {'question': 'q', 'answer': 'a'})

    def test_shifted_labels_and_prompt_gradient_exclusion(self):
        model = LogitFixture()
        row = {'input_ids': [0, 0, 1, 0], 'labels': [-100, -100, 1, 0], 'target_count': 2}
        loss, n = token_loss(model, row)
        self.assertAlmostEqual(loss.item(), 2 * torch.log(torch.tensor(2., dtype=torch.float64)).item())
        self.assertEqual(n, 2)
        (loss/n).backward()
        # Only positions 1 and 2 predict supervised targets. Position 3 is
        # shifted out; position 0 predicts a masked prompt token.
        expected = torch.tensor([[[0., 0.], [.25, -.25], [-.25, .25], [0., 0.]]], dtype=torch.float64)
        torch.testing.assert_close(model.logits.grad, expected, atol=0, rtol=0)

    def test_internal_projection_adapters_and_frozen_base(self):
        cfg = LlamaConfig(vocab_size=16, hidden_size=12, intermediate_size=24,
                          num_hidden_layers=2, num_attention_heads=3, num_key_value_heads=1,
                          tie_word_embeddings=True)
        model = get_peft_model(LlamaForCausalLM(cfg), LoraConfig(
            task_type='CAUSAL_LM', r=2, lora_alpha=4, lora_dropout=0,
            target_modules=['q_proj', 'v_proj'], bias='none'))
        trainable = [(n, p) for n, p in model.named_parameters() if p.requires_grad]
        # Per layer q: 2*(12+12)=48, v: 2*(12+4)=32; two layers=160.
        self.assertEqual(sum(p.numel() for _, p in trainable), 160)
        self.assertTrue(all('.self_attn.' in n and '.lora_' in n for n, _ in trainable))
        self.assertFalse(model.get_input_embeddings().weight.requires_grad)
        loss = model(torch.tensor([[1, 2, 3]]), labels=torch.tensor([[-100, 2, 3]])).loss
        loss.backward()
        self.assertTrue(any(p.grad is not None and p.grad.abs().sum() > 0 for _, p in trainable))
        self.assertTrue(all(p.grad is None for p in model.parameters() if not p.requires_grad))

    def test_split_identity_and_strict_output_contract(self):
        rows = examples()
        self.assertEqual(len(set(r['id'] for r in rows)), len(rows))
        self.assertEqual([sum(r['split'] == s for r in rows) for s in ['train', 'validation', 'test', 'retention']], [16, 8, 8, 6])
        self.assertTrue(exact(' red\n', 'red'))
        self.assertFalse(exact('red.', 'red'))
        self.assertFalse(exact('Red', 'red'))
        self.assertFalse(exact('The color is red', 'red'))


if __name__ == '__main__':
    torch.set_num_threads(2)
    unittest.main()
