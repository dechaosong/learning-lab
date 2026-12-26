"""Paired longer completions against the exact archived F.10 prompts and seeds."""
import argparse
import json
from pathlib import Path

from .rerank import (HERE, PROTOCOL, REVISION, DESTINATION, AutoTokenizer, torch,
                     audit_minutes, dump, load_base, load_requests, render, verify_snapshot)


def example(items):
    minutes = {item["id"]: item["minutes"] for item in items}
    ranking = list("CDBEGH")
    claims = [dict(item_id=i, field="minutes", value=minutes[i], preference_id="p-time")
              for i in ranking[:2]]
    return json.dumps(dict(ranking=ranking, claims=claims), separators=(",", ":"))


def run(out):
    archive = json.loads((HERE / "evidence/rerank-report.json").read_text())
    assert archive["revision"] == REVISION and archive["protocol"] == PROTOCOL
    identity = verify_snapshot()
    assert archive["weight_sha256"] == identity["files"]["model.safetensors"]["sha256"]
    torch.set_num_threads(PROTOCOL["threads"])
    tok = AutoTokenizer.from_pretrained(DESTINATION, local_files_only=True, trust_remote_code=False)
    model = load_base().eval()
    requests, _ = load_requests(archive=True)
    items = requests[0]["input"]["candidates"]
    raw = example(items)
    audit = audit_minutes(raw, items)
    assert audit["valid"] and audit["top_k_covered"] == 2
    limit = 192
    out.mkdir(parents=True, exist_ok=False)
    report = dict(revision=REVISION, weight_sha256=archive["weight_sha256"], example=raw,
                  example_tokens=len(tok.encode(raw, add_special_tokens=False)),
                  max_new_tokens=limit, runs=[])
    dump(out / "protocol.json", report)
    for request in requests:
        prompt = tok.apply_chat_template(render(request), tokenize=True, add_generation_prompt=True,
                                         return_tensors="pt")
        for seed in PROTOCOL["seeds"]:
            old, = [r for r in archive["free"] if r["request_id"] == request["request_id"]
                    and r["seed"] == seed]
            assert old["prompt_ids"] == prompt[0].tolist()
            torch.manual_seed(seed)
            with torch.inference_mode():
                tokens = model.generate(input_ids=prompt, attention_mask=torch.ones_like(prompt),
                                        max_new_tokens=limit, do_sample=True, use_cache=True,
                                        temperature=PROTOCOL["temperature"], top_k=PROTOCOL["top_k"],
                                        top_p=PROTOCOL["top_p"], pad_token_id=tok.eos_token_id)
            ids = tokens[0, prompt.shape[1]:].tolist()
            text = tok.decode(ids, skip_special_tokens=True).strip()
            report["runs"].append(dict(request_id=request["request_id"], seed=seed,
                prefix_tokens=len(old["output_ids"]), same_prefix=ids[:len(old["output_ids"])] == old["output_ids"],
                stop="eos" if ids[-1] == tok.eos_token_id else "length",
                tokens=len(ids), raw_output=text, audit=audit_minutes(text, request["input"]["candidates"])))
    dump(out / "report.json", report)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, type=Path)
    run(parser.parse_args().out)
