"""Score four action labels locally. Only the observed state crosses the process boundary."""
import importlib.util
import json
from pathlib import Path
import sys

import torch

spec = importlib.util.spec_from_file_location("pinned", Path(__file__).resolve().parents[1] / "rlvr/model.py")
pinned = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pinned)


def predict(model, tokenizer, state):
    if len(state) != 5 or state[0] != 1 or any(v not in (0, 1) for v in state):
        raise ValueError("invalid policy state")
    # Every label competes at every turn. No reply is substituted if the model makes a mistake.
    def describe(x):
        if '--bits' in sys.argv:
            return ''.join(map(str, x[1:]))
        if not x[1]:
            return 'topic missing'
        if not x[2]:
            return 'topic known'
        if not x[3]:
            return 'catalog empty'
        return 'durations verified' if x[4] else 'catalog found'

    # A deliberately tiny in-context learning experiment. All reachable states are demonstrated.
    examples = [[1,0,0,0,0], [1,1,0,0,0], [1,1,1,0,0], [1,1,1,1,0], [1,1,1,1,1]]
    demo = ''.join(describe(x) + ' -> ' + y + '\n' for x, y in zip(examples, 'ABDCD'))
    prompt = demo * 2 + describe(state) + ' ->'
    ids = tokenizer.encode(prompt, add_special_tokens=False)
    labels = [tokenizer.encode(' '+letter, add_special_tokens=False) for letter in 'ABCD']
    if not all(len(row) == 1 for row in labels):
        raise ValueError("expected single-token action labels")
    with torch.no_grad():
        logits = model(input_ids=torch.tensor([ids])).logits[0, -1]
        scores = torch.softmax(logits[[row[0] for row in labels]], 0).tolist()
    actions = ['ask', 'search', 'read', 'finish']
    return {'raw': json.dumps({'action': actions[scores.index(max(scores))]}),
            'scores': dict(zip(actions, scores))}


if __name__ == '__main__':
    model, tokenizer, _ = pinned.load()
    for line in sys.stdin:
        print(json.dumps(predict(model, tokenizer, json.loads(line))), flush=True)
