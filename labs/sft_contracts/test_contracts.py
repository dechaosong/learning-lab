import unittest
import torch
from labs.sft_contracts.run import audit, collate, validate_messages


class SFTContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        torch.set_num_threads(1)
        cls.result = audit()

    def test_real_template_boundary_and_unsupported_fields(self):
        r = self.result
        self.assertTrue(r['retokenize_ids_equal'])
        self.assertFalse(r['add_special_tokens_changes_ids'])
        self.assertFalse(r['tool_call_id_survived'])
        self.assertFalse(r['tool_name_survived'])
        self.assertEqual([x['target_count'] for x in r['rows']], [3, 10])
        self.assertEqual(r['last_only']['target_count'], 5)
        for row in r['rows']:
            allowed = {j for s in row['spans'] for j in range(s['start'], s['end'])}
            for i, (token, label) in enumerate(zip(row['input_ids'], row['labels'])):
                self.assertEqual(label, token if i in allowed else -100)
        with self.assertRaisesRegex(ValueError, 'Empty'):
            validate_messages([{'role':'user','content':'Hi'}, {'role':'assistant','content':''}])

    def test_padding_is_positional_even_if_id_matches_eos(self):
        rows = [{'input_ids':[1,2,2], 'labels':[-100,2,2]},
                {'input_ids':[1,2], 'labels':[-100,2]}]
        b = collate(rows, 2)
        self.assertEqual(b['labels'].tolist(), [[-100,2,2],[-100,2,-100]])
        self.assertEqual(b['attention_mask'].tolist(), [[1,1,1],[1,1,0]])

    def test_unequal_lengths_change_gradient_weights(self):
        x = torch.tensor([1.,3.,3.,3.], requires_grad=True)
        x.mean().backward()
        torch.testing.assert_close(x.grad, torch.tensor([.25,.25,.25,.25]))
        x.grad = None
        ((x[0]+x[1:].mean())/2).backward()
        torch.testing.assert_close(x.grad, torch.tensor([.5,1/6,1/6,1/6]))
        self.assertEqual(x.detach().mean().item(), 2.5)

    def test_internal_shift_and_prompt_gradient_path(self):
        r = self.result
        self.assertLessEqual(r['random_model_loss']['official_manual_error'], 2e-6)
        self.assertEqual(sum(r['random_model_loss']['targets_per_sample']), 13)
        self.assertEqual(r['prompt_probe']['direct_logit_gradient'], 0.)
        self.assertGreater(r['prompt_probe']['embedding_activation_gradient_norm'], 0.)
        self.assertNotEqual(r['random_model_loss']['double_shift'], r['random_model_loss']['official'])


if __name__ == '__main__': unittest.main()
