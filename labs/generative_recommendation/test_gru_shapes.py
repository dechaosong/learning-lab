"""F.05 shape/conditioning checks on TinyGenerator; no training or evidence writes."""
import json
from pathlib import Path
import unittest

import torch
from torch.nn import functional as F

from core import TinyGenerator, batch_logps


class GRUShapeChecks(unittest.TestCase):
    def setUp(self):
        torch.manual_seed(19)
        torch.set_num_threads(1)
        self.model = TinyGenerator(['0', '1', 'EOS']).double().eval()
        self.fixture = json.loads((Path(__file__).parent / 'fixtures.json').read_text())
        self.mapping = {row['id']: row['code'] for row in self.fixture['items']}

    def test_real_forward_preserves_batch_time_and_state_axes(self):
        m = self.model
        for gru in (m.history_gru, m.decoder):
            self.assertTrue(gru.batch_first)
            self.assertEqual(gru.num_layers, 1)
            self.assertFalse(gru.bidirectional)
            self.assertEqual((gru.input_size, gru.hidden_size), (12, 12))
        self.assertEqual(tuple(m.history_embedding.weight.shape), (5, 12))
        self.assertEqual(tuple(m.token_embedding.weight.shape), (4, 12))
        histories = torch.tensor([[0, 1], [2, 0], [3, 4]])
        inputs = torch.tensor([[3, 1, 1, 0]] * 3)
        recorded = {}

        def capture_history(module, args, result):
            recorded['history_input'] = args[0]
            recorded['history_result'] = result

        def capture_decoder(module, args, result):
            recorded['decoder_input'] = args[0]
            recorded['decoder_state'] = args[1]
            recorded['decoder_result'] = result

        hooks = [m.history_gru.register_forward_hook(capture_history),
                 m.decoder.register_forward_hook(capture_decoder)]
        try:
            with torch.no_grad():
                logits = m(histories, inputs)
        finally:
            for hook in hooks:
                hook.remove()
        output, state = recorded['history_result']
        self.assertEqual(tuple(recorded['history_input'].shape), (3, 2, 12))
        self.assertEqual(tuple(output.shape), (3, 2, 12))
        self.assertEqual(tuple(state.shape), (1, 3, 12))
        torch.testing.assert_close(output[:, -1], state[0])
        torch.testing.assert_close(recorded['decoder_state'], state)
        self.assertEqual(tuple(recorded['decoder_input'].shape), (3, 4, 12))
        self.assertEqual(tuple(recorded['decoder_result'][0].shape), (3, 4, 12))
        self.assertEqual(tuple(recorded['decoder_result'][1].shape), (1, 3, 12))
        self.assertEqual(tuple(logits.shape), (3, 4, 3))
        with torch.no_grad():
            separate = torch.cat([m(histories[i:i+1], inputs[i:i+1]) for i in range(3)])
        torch.testing.assert_close(logits, separate)

    def test_teacher_forcing_matches_prefix_recomputation_and_carried_state(self):
        m = self.model
        histories = torch.tensor([[0, 1]])
        tokens = [m.bos, 1, 1, 0]
        with torch.no_grad():
            logits = m(histories, torch.tensor([tokens]))
            _, state = m.history_gru(m.history_embedding(histories))
            for t, token in enumerate(tokens):
                # Independent one-token decoder calls carry state, unlike log_probs.
                out, state = m.decoder(m.token_embedding(torch.tensor([[token]])), state)
                torch.testing.assert_close(m.head(out)[0, 0], logits[0, t])
                prefix = ['1', '1', '0'][:t]
                actual = m.log_probs(['A', 'B'], prefix)
                self.assertEqual(tuple(actual.shape), (3,))
                torch.testing.assert_close(actual, F.log_softmax(logits[0, t], dim=-1))
            changed_future = torch.tensor([[m.bos, 1, 0, 1]])
            changed_logits = m(histories, changed_future)
            torch.testing.assert_close(changed_logits[:, :2], logits[:, :2])

    def test_full_training_batch_masks_padding_and_preserves_valid_outputs(self):
        m = self.model
        rows = self.fixture['train']
        with torch.no_grad():
            lp, mask, labels, inputs = batch_logps(m, rows, self.mapping)
            histories = torch.tensor([[ord(item) - 65 for item in row['history']] for row in rows])
            logits = m(histories, inputs)
            self.assertEqual(tuple(logits.shape), (24, 4, 3))
            for tensor in (lp, mask, labels, inputs):
                self.assertEqual(tuple(tensor.shape), (24, 4))
            self.assertEqual(int(mask.sum()), 78)
            self.assertEqual(int((~mask).sum()), 18)
            self.assertTrue(torch.all(labels[~mask] == -100))
            self.assertTrue(torch.all(inputs[~mask] == m.bos))
            self.assertTrue(torch.all(lp[~mask] == 0))
            for i, row in enumerate(rows):
                target = self.mapping[row['target']] + ['EOS']
                target_ids = [m.vocabulary.index(token) for token in target]
                expected_inputs = [m.bos] + target_ids[:-1]
                self.assertEqual(labels[i, :len(target)].tolist(), target_ids)
                self.assertEqual(inputs[i, :len(target)].tolist(), expected_inputs)
                unpadded = m(histories[i:i+1], torch.tensor([expected_inputs]))
                torch.testing.assert_close(logits[i, :len(target)], unpadded[0])


if __name__ == '__main__':
    unittest.main()
