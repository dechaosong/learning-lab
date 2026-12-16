"""Run the predeclared rank comparison; outputs only to a new directory."""
import argparse
import json
import platform
from pathlib import Path
import torch
from .layer import LoRALinear, task, loss, identity


def run(output, steps=300):
    if not isinstance(steps, int) or not 1 <= steps <= 2000:
        raise ValueError("steps must be 1..2000")
    output = Path(output)
    output.mkdir(parents=True, exist_ok=False)
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    rows = []
    for kind in ("rank2", "rank6"):
        base, delta, data = task(kind)
        for seed in (11, 22, 33):
            for rank in (1, 2, 4):
                model = LoRALinear(base, rank, seed)
                optimizer = torch.optim.SGD([model.a, model.b], lr=.2)
                curve = [{"update": 0, "train_loss": loss(model, data["train"]).item()}]
                initial_a = model.a.detach().clone()
                for step in range(1, steps + 1):
                    optimizer.zero_grad(set_to_none=True)
                    value = loss(model, data["train"])
                    value.backward()
                    if not all(torch.isfinite(p.grad).all() for p in (model.a, model.b)):
                        raise RuntimeError("nonfinite gradient; experiment failed")
                    if step == 1:
                        first = {"a_gradient_norm": model.a.grad.norm().item(),
                                 "b_gradient_norm": model.b.grad.norm().item()}
                    optimizer.step()
                    if step in (1, 10, 100, steps):
                        curve.append({"update": step, "train_loss": loss(model, data["train"]).item()})
                assert torch.equal(model.weight, base) and model.weight.grad is None
                saved = output / f"{kind}-r{rank}-s{seed}.pt"
                torch.save(model.adapter(), saved)
                loaded = LoRALinear(base, rank, seed + 1)
                loaded.load_adapter(torch.load(saved, weights_only=True))
                x = torch.cat([part[0] for part in data.values()])
                with torch.no_grad():
                    merged_error = (model(x) - x @ model.merged_weight().T).abs().max().item()
                    reload_error = (model(x) - loaded(x)).abs().max().item()
                    metrics = {name: loss(model, pair).item() for name, pair in data.items()}
                if merged_error > 1e-12 or reload_error != 0:
                    raise RuntimeError("merge/reload acceptance failed")
                if not all(torch.isfinite(torch.tensor(v)) for v in metrics.values()):
                    raise RuntimeError("nonfinite final metric")
                rows.append({"task": kind, "seed": seed, "rank": rank, "alpha": rank,
                             "scale": 1, "trainable": model.a.numel() + model.b.numel(),
                             "frozen": base.numel(), "updates": steps, "sample_reads": 64 * steps,
                             "base_sha256": identity(base), "first_step": first,
                             "a_max_change": (model.a.detach() - initial_a).abs().max().item(),
                             "metrics": metrics, "curve": curve,
                             "merge_max_abs": merged_error, "reload_max_abs": reload_error,
                             "merge_atol": 1e-12, "reload_atol": 0,
                             "delta_singular_values": torch.linalg.svdvals(delta).tolist()})
    report = {"schema": "lora-paper-rank-v1", "environment": {"python": platform.python_version(),
              "torch": torch.__version__, "device": "cpu", "dtype": "float64", "threads": 1},
              "protocol": {"base_shape": [6, 8], "split_sizes": [64, 32, 32],
              "data": "fixed independent Gaussian rows; noiseless synthetic linear targets",
              "loss": "half squared error averaged over examples AND output coordinates",
              "optimizer": "SGD lr=0.2, no momentum/decay/clipping/dropout",
              "rank_comparison": "r=1/2/4; scale fixed at 1 by alpha=r; common-prefix A and zero B",
              "selection": "no validation selection or tuning; every predeclared run reported",
              "scope": "different update parameterizations of one real linear layer; not a pretrained LLM, SFT experiment, memory benchmark or paper reproduction"},
              "runs": rows}
    (output / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True)
    parser.add_argument("--steps", type=int, default=300)
    args = parser.parse_args()
    result = run(args.output, args.steps)
    print(json.dumps({"runs": len(result["runs"]),
          "max_merge_error": max(r["merge_max_abs"] for r in result["runs"]),
          "max_reload_error": max(r["reload_max_abs"] for r in result["runs"])}))
