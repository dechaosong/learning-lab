"""Compare an uninterrupted 161st CPU update with the existing E.15 workers."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

import torch

SOURCE = Path(__file__).resolve().parents[1] / "transformer"
sys.path.insert(0, str(SOURCE))
import decoder_lab as decoder
import text_corpus as text


def compare(kind, mode, directory):
    is_text = kind == "text"
    manifest = SOURCE / "corpus/manifest.json"
    rows, identity = text.load_corpus(manifest) if is_text else (decoder.dataset(), decoder.manifest())
    torch.manual_seed(23)
    model = (decoder.Decoder(decoder.Config(vocab=len(identity["tokenizer"]), width=32,
                                            heads=4, layers=1, ff=64, context=32))
             if is_text else decoder.Decoder())
    opt = decoder.optimizer(model, mode)
    rng = torch.Generator().manual_seed(42)
    for step in range(160):
        if is_text:
            text.step_one(model, opt, rng, step, rows["train"])
        else:
            decoder.update(model, opt, rng, step)
    prefix = directory / (kind + "-" + mode)
    path = prefix.with_suffix(".pt")
    child = prefix.with_suffix(".next.pt")
    decoder.save(path, model, opt, rng, 160, mode, identity)
    # Keep the actual in-memory objects. Neither branch shares the other's loader.
    if is_text:
        live = text.snapshot(model, opt, rng, 160, rows["train"])
        args = [SOURCE / "text_corpus.py", "--manifest", manifest, "--worker-checkpoint", path]
    else:
        live = decoder.snapshot_after_step(model, opt, rng, 160)
        args = [SOURCE / "decoder_lab.py", "resume-worker", "--checkpoint", path]
    torch.save(live, prefix.with_suffix(".live.pt"))
    subprocess.run([sys.executable, *args, "--output", child], check=True, timeout=120)
    restored = torch.load(child, weights_only=True)
    decoder.maximum_difference(live, restored)
    deltas = {}
    for key in live:
        if key == "record":
            for field in live[key]:
                deltas[field] = decoder.maximum_difference(live[key][field], restored[key][field])
        else:
            deltas[key] = decoder.maximum_difference(live[key], restored[key])
    if not all(value <= 1e-7 for value in deltas.values()):
        raise AssertionError(deltas)
    result = {"kind": kind, "mode": mode, "step": 161, "max_abs": deltas,
              "update": {k: v for k, v in live["record"].items() if k != "gradients"}}
    if kind == "synthetic" and mode == "full":
        wrong, _, sampler, state = decoder.restore(path)
        reset = decoder.snapshot_after_step(wrong, decoder.optimizer(wrong, mode), sampler, state["step"])
        assert reset["record"]["batch"] == live["record"]["batch"]
        delta = decoder.maximum_difference(reset["parameters"], live["parameters"])
        assert delta > 1e-7
        result["reset_adamw_parameter_max_abs"] = delta
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, type=Path)
    out = parser.parse_args().out
    out.mkdir(parents=True, exist_ok=False)
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    results = [compare(kind, mode, out) for kind in ("synthetic", "text")
               for mode in ("head-only", "full")]
    (out / "report.json").write_text(json.dumps({"environment": decoder.environment(),
        "runs": results}, indent=2, allow_nan=False) + "\n")
