"""Local-only, assistant-token SFT and internal q/v LoRA on a pinned real model."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import platform
import resource
import time

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_IMPLICIT_TOKEN"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import LoraConfig, PeftModel, get_peft_model

from .data import encode, exact, examples
from .download import DESTINATION, MODEL, REVISION, ROOT, sha256

SEED = 23
MERGE_ATOL = 2e-4  # CPU FP32 reassociation; fixed before any model run.


def dump(path, value):
    Path(path).write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def verify_snapshot():
    manifest = json.loads((Path(__file__).parent / "evidence/model-manifest.json").read_text())
    if manifest["model"] != MODEL or manifest["revision"] != REVISION:
        raise ValueError("Unexpected snapshot manifest")
    for name, info in manifest["files"].items():
        if name not in {"README.md", "config.json", "generation_config.json", "tokenizer.json",
                        "tokenizer_config.json", "special_tokens_map.json", "model.safetensors"}:
            raise ValueError("Unexpected snapshot file")
        if sha256(DESTINATION / name) != info["sha256"]:
            raise ValueError(f"Snapshot content mismatch: {name}")
    return manifest


def tokenizer_and_data():
    tokenizer = AutoTokenizer.from_pretrained(DESTINATION, local_files_only=True, trust_remote_code=False)
    rows = [encode(tokenizer, row) for row in examples()]
    return tokenizer, rows


def load_base():
    return AutoModelForCausalLM.from_pretrained(
        DESTINATION, local_files_only=True, trust_remote_code=False,
        use_safetensors=True, torch_dtype=torch.float32, attn_implementation="eager",
    )


def tensors(row):
    ids = torch.tensor([row["input_ids"]], dtype=torch.long)
    labels = torch.tensor([row["labels"]], dtype=torch.long)
    return ids, labels


def token_loss(model, row):
    ids, labels = tensors(row)
    logits = model(input_ids=ids, attention_mask=torch.ones_like(ids), use_cache=False).logits
    # The assistant token at t is predicted by logit at t-1, including the first
    # answer token and the chat-template terminators. No prompt/padding labels.
    summed = torch.nn.functional.cross_entropy(logits[:, :-1].flatten(0, 1), labels[:, 1:].flatten(),
                                               ignore_index=-100, reduction="sum")
    return summed, row["target_count"]


def weight_digest(model, frozen_only=False):
    result = hashlib.sha256()
    for name, p in model.named_parameters():
        if frozen_only and p.requires_grad:
            continue
        result.update(name.encode())
        result.update(str(tuple(p.shape)).encode())
        result.update(p.detach().cpu().contiguous().numpy().tobytes())
    return result.hexdigest()


def score(model, rows):
    model.eval()
    with torch.inference_mode():
        records = []
        for row in rows:
            total, n = token_loss(model, row)
            records.append({"id": row["id"], "target_tokens": n, "nll_sum": total.item()})
    count = sum(r["target_tokens"] for r in records)
    return {"records": records, "target_tokens": count,
            "nll_per_target_token": sum(r["nll_sum"] for r in records) / count}


def evaluate(model, tokenizer, rows):
    result = {}
    for split in ("validation", "test", "retention"):
        selected = [r for r in rows if r["split"] == split]
        measured = score(model, selected)
        records = []
        with torch.inference_mode():
            for row in selected:
                prompt = torch.tensor([row["prompt_ids"]], dtype=torch.long)
                start = time.perf_counter()
                output = model.generate(input_ids=prompt, attention_mask=torch.ones_like(prompt),
                                        max_new_tokens=8, do_sample=False, use_cache=True,
                                        pad_token_id=tokenizer.eos_token_id)
                elapsed = time.perf_counter() - start
                suffix = output[0, prompt.shape[1]:].tolist()
                text = tokenizer.decode(suffix, skip_special_tokens=True)
                records.append({"id": row["id"], "prompt_tokens": len(row["prompt_ids"]),
                                "generated_ids": suffix, "response": text, "answer": row["answer"],
                                "exact": exact(text, row["answer"]), "elapsed_seconds": elapsed,
                                "stopped_with_eos": bool(suffix and suffix[-1] == tokenizer.eos_token_id)})
        measured.update({"generation": records, "correct": sum(r["exact"] for r in records),
                         "total": len(selected), "generated_tokens": sum(len(r["generated_ids"]) for r in records)})
        result[split] = measured
    return result


def train(mode, lr, output, steps):
    torch.manual_seed(SEED)
    manifest = verify_snapshot()
    tokenizer, rows = tokenizer_and_data()
    model = load_base()
    base_parameters = sum(p.numel() for p in model.parameters())
    if mode == "lora":
        model = get_peft_model(model, LoraConfig(
            task_type="CAUSAL_LM", r=4, lora_alpha=8, lora_dropout=0.0,
            target_modules=["q_proj", "v_proj"], bias="none", revision=REVISION,
        ))
    frozen_before = weight_digest(model, frozen_only=True)
    initial_all = weight_digest(model)
    trainable = [(n, p) for n, p in model.named_parameters() if p.requires_grad]
    groups = [{"params": [p for _, p in trainable], "weight_decay": 0.0}]
    optimizer = torch.optim.AdamW(groups, lr=lr, betas=(0.9, 0.999), eps=1e-8, foreach=False)
    # No warmup/schedule/mixed precision/checkpointing in this bounded baseline.
    # Equal update/read budgets, not equal elapsed time or equal optimizer state.
    model.train()
    training = [r for r in rows if r["split"] == "train"]
    trace, target_reads = [], 0
    start = time.perf_counter()
    for step in range(steps):
        row = training[step % len(training)]
        optimizer.zero_grad(set_to_none=True)
        total, count = token_loss(model, row)
        loss = total / count
        if not torch.isfinite(loss):
            raise FloatingPointError("Non-finite loss; this run is a failure")
        loss.backward()
        norm = torch.nn.utils.clip_grad_norm_([p for _, p in trainable], 1.0, error_if_nonfinite=True)
        optimizer.step()
        target_reads += count
        trace.append({"update": step + 1, "example_id": row["id"], "target_tokens": count,
                      "nll_before_update": loss.item(), "gradient_norm_before_clip": norm.item()})
        print(json.dumps({"mode": mode, "lr": lr, "update": step+1, "loss": loss.item()}), flush=True)
    elapsed = time.perf_counter() - start
    frozen_after = weight_digest(model, frozen_only=True)
    if frozen_before != frozen_after:
        raise AssertionError("A frozen parameter changed")
    if weight_digest(model) == initial_all:
        raise AssertionError("Training did not change parameters")
    if mode == "lora" and any(p.grad is not None for p in model.parameters() if not p.requires_grad):
        raise AssertionError("Frozen base unexpectedly accumulated gradients")
    state_bytes = sum(v.numel()*v.element_size() for s in optimizer.state.values()
                      for v in s.values() if isinstance(v, torch.Tensor))
    validation = score(model, [r for r in rows if r["split"] == "validation"])
    checkpoint = output / "checkpoint"
    model.save_pretrained(checkpoint, safe_serialization=True)
    tokenizer.save_pretrained(checkpoint)
    binding = {"model": MODEL, "revision": REVISION,
               "snapshot_sha256": manifest["files"]["model.safetensors"]["sha256"],
               "tokenizer_sha256": manifest["files"]["tokenizer.json"]["sha256"],
               "template_sha256": hashlib.sha256(tokenizer.chat_template.encode()).hexdigest(),
               "mode": mode, "checkpoint_role": "inference reload; optimizer/RNG not saved"}
    dump(output / "binding.json", binding)
    probe_ids = torch.tensor([rows[0]["prompt_ids"]])
    model.eval()
    with torch.inference_mode():
        reference = model(input_ids=probe_ids, use_cache=False).logits[:, -1].clone()
    # This is a local generated tensor-only file, never downloaded executable data.
    torch.save({"ids": probe_ids, "logits": reference}, output / "reload-probe.pt")
    process_rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    if platform.system() != "Darwin":
        process_rss *= 1024
    report = {"mode": mode, "lr": lr, "seed": SEED, "steps": steps, "sample_reads": steps,
              "target_reads": target_reads, "base_parameters": base_parameters,
              "trainable_parameters": sum(p.numel() for _, p in trainable),
              "trainable_names": [n for n, _ in trainable], "optimizer_tensor_bytes": state_bytes,
              "training_seconds": elapsed, "peak_process_rss_bytes": process_rss,
              "rss_scope": "process high-water mark through loading/training/validation/save/probe; includes Python; not CUDA",
              "trace": trace, "validation": validation, "frozen_unchanged": frozen_before == frozen_after,
              "frozen_parameters": sum(p.numel() for p in model.parameters() if not p.requires_grad),
              "binding": binding, "checkpoint_bytes": sum(p.stat().st_size for p in checkpoint.rglob('*') if p.is_file())}
    dump(output / "train-report.json", report)


def reload_and_evaluate(source, output):
    manifest = verify_snapshot()
    binding = json.loads((source / "binding.json").read_text())
    if (binding["model"] != MODEL or binding["revision"] != REVISION or
        binding["snapshot_sha256"] != manifest["files"]["model.safetensors"]["sha256"]):
        raise ValueError("Adapter/full-model binding mismatch")
    tokenizer, rows = tokenizer_and_data()
    if binding["tokenizer_sha256"] != manifest["files"]["tokenizer.json"]["sha256"] or (
        binding["template_sha256"] != hashlib.sha256(tokenizer.chat_template.encode()).hexdigest()):
        raise ValueError("Tokenizer/template binding mismatch")
    if binding["mode"] == "lora":
        model = PeftModel.from_pretrained(load_base(), source / "checkpoint", local_files_only=True)
    else:
        model = AutoModelForCausalLM.from_pretrained(source / "checkpoint", local_files_only=True,
                    trust_remote_code=False, use_safetensors=True, torch_dtype=torch.float32, attn_implementation="eager")
    model.eval()
    probe = torch.load(source / "reload-probe.pt", weights_only=True)
    with torch.inference_mode():
        reloaded = model(input_ids=probe["ids"], use_cache=False).logits[:, -1]
    reload_error = (reloaded - probe["logits"]).abs().max().item()
    if reload_error != 0:
        raise AssertionError("Identical CPU inference reload did not reproduce the probe")
    result = {"reload_max_abs": reload_error, "evaluation": evaluate(model, tokenizer, rows)}
    if binding["mode"] == "lora":
        model = model.merge_and_unload(safe_merge=True)
        with torch.inference_mode():
            merged = model(input_ids=probe["ids"], use_cache=False).logits[:, -1]
        error = (merged - probe["logits"]).abs().max().item()
        if error > MERGE_ATOL:
            raise AssertionError(f"Merge exceeds predeclared tolerance: {error}")
        result["merge_max_abs"] = error
        result["merge_atol"] = MERGE_ATOL
        # Saving a merged model is deliberately not required to understand or
        # validate merge. Keep the small adapter and original base separately.
    dump(output / "evaluation.json", result)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("audit", "baseline", "train", "evaluate"))
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--mode", choices=("full", "lora"))
    parser.add_argument("--lr", type=float)
    parser.add_argument("--steps", type=int, default=32)
    parser.add_argument("--source", type=Path)
    args = parser.parse_args()
    out = args.output.resolve()
    if not out.is_relative_to(ROOT / "lab-runs") or out.exists():
        raise ValueError("Use a new output directory below lab-runs/")
    if args.steps < 1 or args.steps > 64:
        raise ValueError("This CPU teaching experiment allows 1 to 64 updates")
    out.mkdir(parents=True)
    torch.set_num_threads(2)
    torch.manual_seed(SEED)
    if args.action == "audit":
        verify_snapshot()
        tokenizer, rows = tokenizer_and_data()
        dump(out / "audit.json", {"model": MODEL, "revision": REVISION, "rows": rows,
             "template": tokenizer.chat_template, "template_sha256": hashlib.sha256(tokenizer.chat_template.encode()).hexdigest(),
             "eos_token": tokenizer.eos_token, "eos_token_id": tokenizer.eos_token_id,
             "max_length": max(len(r["input_ids"]) for r in rows),
             "versions": {"python": platform.python_version(), "torch": torch.__version__}})
        print("Audited", len(rows), "examples; maximum sequence", max(len(r['input_ids']) for r in rows))
    elif args.action == "train":
        if args.mode is None or args.lr is None or not math.isfinite(args.lr) or args.lr <= 0:
            raise ValueError("Training requires an explicit positive learning rate and mode")
        train(args.mode, args.lr, out, args.steps)
    elif args.action == "baseline":
        verify_snapshot()
        tokenizer, rows = tokenizer_and_data()
        dump(out / "evaluation.json", {"evaluation": evaluate(load_base(), tokenizer, rows)})
    else:
        if args.source is None:
            raise ValueError("Evaluation requires a local completed training directory")
        reload_and_evaluate(args.source.resolve(), out)


if __name__ == "__main__":
    main()
