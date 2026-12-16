"""Record a frozen model's real token losses for a supervision audit, not training."""
import argparse
import json
from pathlib import Path

import torch
from .engine import load_base, tokenizer_and_data, verify_snapshot
from .download import ROOT, REVISION


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    output = args.output.resolve()
    if not output.is_relative_to(ROOT / 'lab-runs') or output.exists():
        raise ValueError('Use a new output directory under lab-runs/')
    output.mkdir(parents=True)
    torch.set_num_threads(2)
    verify_snapshot()
    tokenizer, data = tokenizer_and_data()
    row = data[0]
    ids = torch.tensor([row['input_ids']])
    model = load_base().eval()
    with torch.inference_mode():
        logits = model(input_ids=ids, attention_mask=torch.ones_like(ids), use_cache=False).logits
        normal = torch.nn.functional.cross_entropy(logits[:, :-1].flatten(0, 1), ids[:, 1:].flatten(), reduction='none')
        shifted_twice = torch.nn.functional.cross_entropy(logits[:, :-2].flatten(0, 1), ids[:, 2:].flatten(), reduction='none')
    tokens = []
    for i, token in enumerate(row['input_ids']):
        tokens.append({'position': i, 'id': token, 'piece': tokenizer.convert_ids_to_tokens(token),
                       'supervised': row['labels'][i] != -100,
                       'nll': None if i == 0 else normal[i-1].item(),
                       'wrong_shift_nll': None if i < 2 else shifted_twice[i-2].item()})
    report = {'scope': 'one frozen CPU forward; wrong objectives do not update weights', 'revision': REVISION,
              'question': row['question'], 'answer': row['answer'], 'prefix_length': len(row['prompt_ids']),
              'length': len(row['input_ids']), 'tokens': tokens}
    (output/'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
    print('Recorded', len(tokens), 'positions; real forward, no optimization')


if __name__ == '__main__':
    main()
