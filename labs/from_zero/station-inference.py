"""Score the station's twelve IDs with the optional F.10 snapshot, entirely offline.

From the repository root run .venv/bin/python -m labs.from_zero.station-inference
to reproduce the six classroom forwards. Supply --request "..." for one new pair.
Only the compact record goes to stdout. No weights or output files are written.
"""
import argparse
import json
import os

os.environ["HF_HUB_OFFLINE"] = "1"

import torch
from transformers import AutoTokenizer

from labs.pretrained_adaptation.download import DESTINATION, MODEL, REVISION
from labs.pretrained_adaptation.engine import load_base, verify_snapshot


SYSTEM = "Choose the radio episode that best fits the listener's request. Reply only with its ID."
# Manual English summaries of station.js sample(). No clicks, test labels or profile in the prompt.
CAPTIONS = [
    "Sunlight takes about eight minutes to reach Earth.",
    "The first train arrives at a station in the morning.",
    "Fish and hermit crabs in a tide pool.",
    "Footprints on the Moon and tiny impacts.",
    "A watchmaker listens to repaired watches.",
    "Moss and seedlings grow on a fallen tree in a forest.",
    "Sunlight bends in raindrops to make a rainbow.",
    "The last ferry leaves the city pier at night.",
    "Migrating birds stop to feed and rest in spring.",
    "Why thunder comes after lightning.",
    "A musician hears echoes under a bridge.",
    "Dandelion seeds travel on the wind.",
]
REQUESTS = [
    "I want to hear about plants growing or spreading in nature.",
    "Tell me a story about public transport in the city.",
    "How does sunlight travel or change direction?",
]
IDS = "ABCDEFGHIJKL"


def forward(model, tokenizer, request, order):
    rows = [f"{key}. {CAPTIONS[IDS.index(key)]}" for key in order]
    messages = [{"role": "system", "content": SYSTEM},
                {"role": "user", "content": "\n".join([request, *rows, "Episode ID:"])}]
    prompt = tokenizer.apply_chat_template(messages, add_generation_prompt=True, tokenize=True)
    if len(prompt) > 512:
        raise ValueError("Please shorten the request (512 tokens including the catalog).")
    labels = []
    for key in IDS:
        answer = tokenizer.apply_chat_template(messages + [{"role": "assistant", "content": key}],
                                               add_generation_prompt=False, tokenize=True)
        token = tokenizer.encode(key, add_special_tokens=False)
        if len(token) != 1 or answer[:len(prompt) + 1] != prompt + token:
            raise ValueError(f"{key} must be a single token at this response position")
        labels.append(token[0])
    if len(set(labels)) != len(IDS):
        raise ValueError("Episode IDs must have distinct token IDs")
    inputs = torch.tensor([prompt])
    with torch.inference_mode():
        logits = model(input_ids=inputs, attention_mask=torch.ones_like(inputs), use_cache=False).logits
        logps = logits[0, -1].double().log_softmax(-1)[labels]
    return {"order": order, "tokens": len(prompt), "labelTokens": labels, "logps": logps.tolist()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--request", help="A short, preferably English, listening request")
    args = parser.parse_args()
    if args.request is not None and not args.request.strip():
        parser.error("Provide a nonempty request")
    requests = [args.request.strip()] if args.request is not None else REQUESTS
    torch.set_num_threads(1)
    snapshot = verify_snapshot()
    tokenizer = AutoTokenizer.from_pretrained(DESTINATION, local_files_only=True, trust_remote_code=False)
    model = load_base().eval()
    report = {"model": MODEL, "revision": REVISION, "weights": snapshot["files"]["model.safetensors"]["sha256"],
              "system": SYSTEM, "captions": CAPTIONS, "runs": []}
    for request in requests:
        pair = [forward(model, tokenizer, request, order) for order in (IDS, IDS[::-1])]
        report["runs"].append({"request": request, "pair": pair})
    print(json.dumps(report, allow_nan=False, ensure_ascii=False))


if __name__ == "__main__":
    main()
