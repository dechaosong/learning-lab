"""Print D.13's eight-token replay. No model files are retained."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from .common import dataset, teacher
from .generation import run


def replay(model):
    expected = {r['template']: r['ids'][3:] for r in dataset()['validation'][:3]}
    short = run(model)
    long = run(model, budget=8)
    rows = []
    for a, b in zip(short['trials'], long['trials'], strict=True):
        assert a['events'] == b['events'][:short['budget']]
        rows.append({key: b[key] for key in ('template', 'mode', 'seed', 'outputs')})
    return {'model_digest': long['model_digest'], 'expected': expected, 'trials': rows}


if __name__ == '__main__':
    with TemporaryDirectory() as folder:
        data = replay(teacher(Path(folder)))
    print('const generationBudgetData = ' + json.dumps(data, indent=2) + ';')
    print("if (typeof module !== 'undefined') module.exports = generationBudgetData;")
