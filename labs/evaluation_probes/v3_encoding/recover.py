"""Recover the final report from complete archived outputs; imports no model runtime."""
import argparse
import hashlib
from importlib.metadata import version
import json
import math
from pathlib import Path
import platform

from .protocol import PROTOCOL, SCHEMES, VALUES, fixtures, baseline, public_input, sha
from .scoring import probabilities, audit, summary, paired

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).parent


def digest(path):
    with path.open('rb') as handle:
        return hashlib.file_digest(handle, 'sha256').hexdigest()


def read(path):
    return json.loads(path.read_text())


def write_new(path, value):
    with path.open('x') as handle:
        handle.write(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n')


def recover(archive, out, asset):
    parent = archive.parent
    manifest = read(parent / 'execution-manifest.json')
    actual = {str(p.relative_to(archive)): digest(p) for p in sorted(archive.rglob('*')) if p.is_file()}
    if actual != manifest['raw_output_sha256']:
        raise ValueError('archived original outputs changed')
    locked = read(archive / 'locked-input.json')
    assert locked['protocol'] == PROTOCOL and locked['dataset'] == fixtures()
    for relative, expected in locked['source_sha256'].items():
        assert digest(parent / 'frozen-sources' / relative) == expected, relative
    for name in ['protocol.py', 'scoring.py']:
        relative = 'labs/evaluation_probes/v3_encoding/' + name
        assert digest(HERE / name) == locked['source_sha256'][relative], 'scoring protocol changed'
    original_runner = (parent / 'frozen-sources/labs/evaluation_probes/v3_encoding/run.py').read_text()
    assert original_runner.replace('transformers.__version()', 'transformers.__version__') == (HERE / 'run.py').read_text()
    failure = read(archive / 'failure.json')
    assert failure['type'] == 'AttributeError' and failure['message'] == 'module transformers has no attribute __version'
    assert read(archive / 'execution-started.json')['locked_sha256'] == sha(locked)
    tokenization = read(archive / 'tokenization.json')
    results = {split: {} for split in PROTOCOL['splits']}
    fields_checked = 0
    for split in PROTOCOL['splits']:
        reference = [row for row in fixtures() if row['split'] == split]
        for method in [*PROTOCOL['baselines'], *SCHEMES]:
            rows = read(archive / f'{split}-{method}.json')
            assert len(rows) == 12 and sum(len(r['requested_keys']) for r in rows) == 16
            for row, expected_row in zip(rows, reference):
                assert all(row[k] == v for k, v in expected_row.items())
                assert row['audit'] == audit(row['expected'], row['answer'])
                if method in PROTOCOL['baselines']:
                    assert row['answer'] == baseline(public_input(row), method)
                    continue
                assert [f['key'] for f in row['fields']] == row['requested_keys']
                for i, field in enumerate(row['fields'], 1):
                    assert field == read(archive / f'{row["id"]}-{method}-{i}.json')
                    fields_checked += 1
                    assert len(field['prompt_ids']) == field['prompt_tokens']
                    assert len(field['candidates']) == 5
                    for index, candidate in enumerate(field['candidates']):
                        assert candidate['value'] == VALUES[index] and candidate['output'] == SCHEMES[method][index]
                        assert candidate['token_ids'] == tokenization['candidate_token_ids_including_eos'][method][index]
                        assert candidate['token_ids'][-1] == tokenization['eos_token_id']
                        assert len(candidate['tokens']) == len(candidate['token_ids'])
                        for offset, token in enumerate(candidate['tokens']):
                            assert token['token_id'] == candidate['token_ids'][offset]
                            assert token['logit_position'] == field['prompt_tokens'] - 1 + offset
                            assert token['target_position'] == token['logit_position'] + 1
                            assert token['is_eos'] == (offset == len(candidate['tokens']) - 1)
                            assert abs(token['raw_target_logit'] - token['logsumexp'] - token['logprob']) < 1e-12
                        assert abs(math.fsum(t['logprob'] for t in candidate['tokens']) - candidate['sequence_logprob']) < 1e-12
                    p = probabilities([c['sequence_logprob'] for c in field['candidates']])
                    assert all(abs(a - b) < 1e-12 for a, b in zip(p, field['conditional_probabilities']))
                    assert field['value'] == VALUES[max(range(5), key=lambda j: p[j])]
                    assert row['answer'][field['key']] == field['value']
                    assert field['nonpadding_input_tokens'] == field['prompt_tokens'] * 5 + sum(len(c['token_ids']) for c in field['candidates'])
                    assert field['padded_input_slots'] == 5 * (field['prompt_tokens'] + max(len(c['token_ids']) for c in field['candidates']))
                assert row['confidence'] == min(f['confidence'] for f in row['fields'])
            results[split][method] = rows
    assert fields_checked == 96
    seal = read(archive / 'decision-before-test.json')
    assert seal['locked_sha256'] == sha(locked) and seal['validation_sha256'] == sha(results['validation'])
    assert seal['threshold'] is None and seal['selected_winner'] is None and seal['test_runs_per_method'] == 1
    access = read(archive / 'access-after-test.json')
    before = read(archive / 'access-after-validation.json')
    assert access[:len(before)] == before
    assert before[-1]['event'] == 'unchanged_methods_locked_before_test'
    assert [(event['split'], event['scheme']) for event in access if event['event'] == 'begin_model_forwards'] == [(s, m) for s in PROTOCOL['splits'] for m in SCHEMES]
    alignment = [read(archive / f'alignment-{i}.json') for i in range(5)]
    batch = results['validation']['direct'][0]['fields'][0]
    for i, check in enumerate(alignment):
        delta = max(abs(a['logprob'] - b['logprob']) for a, b in zip(batch['candidates'][i]['tokens'], check['single_candidate']['tokens']))
        assert delta == check['max_abs_logprob_error'] and delta <= locked['batch_single_alignment']['absolute_logprob_tolerance']
    # Post-run identity observation only. Do not load the model or manufacture missing runtime digests.
    cached = read(ROOT / 'labs/pretrained_adaptation/evidence/model-manifest.json')
    cache = ROOT / '.cache/pretrained-models/smollm2-135m' / PROTOCOL['revision']
    assert cached['model'] == PROTOCOL['model'] and cached['revision'] == PROTOCOL['revision']
    for name, info in cached['files'].items():
        assert digest(cache / name) == info['sha256']
    summaries = {s: {m: summary(rows) for m, rows in methods.items()} for s, methods in results.items()}
    report = {'schema': 'evaluation-encoding-v3', 'locked': locked,
              'identity': {'model': PROTOCOL['model'], 'revision': PROTOCOL['revision'], 'files': cached['files'],
                           'cache_identity_observation': 'post-run recovery read and hash verification, not a newly recorded inference-time manifest',
                           'weights_sha256': None, 'weights_unchanged': None,
                           'weight_check_note': 'Traceback reached report construction after the frozen runner equality guard; before/after digest values were not persisted and are unavailable.',
                           'eos_token_id': tokenization['eos_token_id'],
                           'chat_template_sha256': hashlib.sha256(tokenization['chat_template'].encode()).hexdigest()},
              'runtime': {'observation': 'post-run recovery environment, not persisted inference-time version metadata',
                          'python': platform.python_version(), 'torch': version('torch'), 'transformers': version('transformers'),
                          'prescribed_threads': PROTOCOL['threads'], 'prescribed_device': 'cpu', 'prescribed_dtype': 'float32'},
              'results': results, 'summary': summaries,
              'paired': {s: {a + '_vs_' + b: paired(results[s][a], results[s][b]) for a, b in PROTOCOL['comparisons']} for s in PROTOCOL['splits']},
              'alignment': {'absolute_logprob_tolerance': locked['batch_single_alignment']['absolute_logprob_tolerance'],
                            'records': alignment, 'extra_model_forwards': 5, 'extra_candidate_sequences': 5,
                            'extra_nonpadding_input_tokens': sum(r['nonpadding_input_tokens'] for r in alignment),
                            'extra_padded_input_slots': sum(r['padded_input_slots'] for r in alignment),
                            'extra_seconds_single_pass': sum(r['seconds'] for r in alignment)},
              'access_log': access,
              'recovery': {'no_model_forwards': True, 'original_failure': failure, 'fields_verified': fields_checked,
                           'split_method_files_verified': 10, 'alignment_files_verified': 5,
                           'execution_manifest_sha256': digest(parent / 'execution-manifest.json'),
                           'executed_source_sha256': locked['source_sha256'],
                           'repaired_runner_sha256': digest(HERE / 'run.py'), 'recovery_script_sha256': digest(Path(__file__)),
                           'repair': 'Only the runtime transformers version attribute spelling was fixed. Report recomputed from all archived outputs; test never rerun.'},
              'limits': ['No threshold or winner selection; all methods always answer.',
                         'One fixed permutation describes this mapping sensitivity, not all label/order causes.',
                         'Complete sequence likelihood includes EOS and length effects; conditional scores are uncalibrated.',
                         'Exact-grammar rule baseline is not open-language understanding; host guarantees output keys and values.',
                         'Small public template-shared synthetic sets do not establish population generalization.',
                         'Single-pass timings exclude loading/tokenization/serialization; no performance benchmark.',
                         'Final metadata assembly failed after all forwards; report is an explicitly marked offline recovery with missing weight digests.']}
    out.mkdir(parents=True, exist_ok=True)
    write_new(out / 'locked-input.json', locked)
    write_new(out / 'decision-before-test.json', seal)
    write_new(out / 'report.json', report)
    with asset.open('x') as handle:
        handle.write('(function(root){const data=' + json.dumps(report, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + ';if(typeof module!=="undefined"&&module.exports)module.exports=data;root.EvaluationEncodingEvidence=data;})(typeof globalThis!=="undefined"?globalThis:this);\n')
    print(json.dumps({'recovery': report['recovery'], 'summary': summaries, 'paired': report['paired']}, indent=2), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--asset', type=Path, required=True)
    args = parser.parse_args()
    recover(args.archive, args.out, args.asset)
