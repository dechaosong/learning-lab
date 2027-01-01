"""Generate one draft from an explicit mentor-evidence/v1 file with the offline E.16 model."""
import argparse
import json
import os
from pathlib import Path
import re

from labs.pretrained_adaptation.download import DESTINATION, MODEL, REVISION


def select(evidence, index):
    """Reject incomplete or inconsistent exports before the optional model is loaded."""
    if (not isinstance(evidence, dict) or evidence.get("schema") != "mentor-evidence/v1"
            or evidence.get("mode") != "answer" or not isinstance(evidence.get("results"), list)
            or not 1 <= index <= len(evidence["results"]) <= 4):
        raise ValueError("请导入按标题摘录的证据，并核对题号。")
    row = evidence["results"][index - 1]
    if (not isinstance(row, dict) or row.get("status") != "answer"
            or not isinstance(row.get("citations"), list) or len(row["citations"]) != 1):
        raise ValueError("这条没有唯一、通过核验的答案，请回网页检查资料和检索条件。")
    c = row["citations"][0]
    if not isinstance(c, dict) or any(not isinstance(c.get(k), str) or not c[k].strip()
                                      for k in ("key", "quote", "value", "id", "ref")):
        raise ValueError("缺少逐字引文或位置。")
    match = re.fullmatch(r"(D[1-9][0-9]?)@([0-9]{1,5})-([0-9]{1,5})", c["ref"])
    head, sep, tail = c["quote"].partition("=")
    if (not match or match[1] != c["id"] or row.get("key") != c["key"] or not sep
            or head.strip() != c["key"] or tail.strip() != c["value"] or "\n" in c["quote"]
            or type(c.get("start")) is not int or type(c.get("end")) is not int
            or not 0 <= int(match[2]) <= c["start"] < c["end"] <= int(match[3]) <= 40000
            or not 0 < int(match[3]) - int(match[2]) <= 160 or c["end"] - c["start"] != len(c["quote"])):
        raise ValueError("引文、标题、答案与位置不一致。")
    return {name: c[name] for name in ("key", "quote", "ref", "start", "end")}


def generate(card):
    os.environ["HF_HUB_OFFLINE"] = "1"
    import torch
    from transformers import AutoTokenizer
    from labs.pretrained_adaptation.engine import load_base, verify_snapshot

    torch.set_num_threads(1)
    verify_snapshot()
    tokenizer = AutoTokenizer.from_pretrained(DESTINATION, local_files_only=True, trust_remote_code=False)
    model = load_base().eval()
    messages = [
        {"role": "system", "content": "Copy only the text after the first = sign. Keep the original language and punctuation. Do not explain."},
        {"role": "user", "content": card["quote"]},
    ]
    prompt = tokenizer.apply_chat_template(messages, add_generation_prompt=True, tokenize=True)
    inputs = torch.tensor([prompt])
    with torch.inference_mode():
        output = model.generate(input_ids=inputs, attention_mask=torch.ones_like(inputs), max_new_tokens=96,
                                do_sample=False, pad_token_id=tokenizer.eos_token_id)
    response = tokenizer.decode(output[0, len(prompt):], skip_special_tokens=True)
    return {"schema": "mentor-draft/v1", "model": MODEL, "revision": REVISION,
            **card, "response": response}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("--item", type=int, default=1, help="从 1 开始的题号")
    args = parser.parse_args()
    try:
        if args.evidence.stat().st_size > 1024 * 1024:
            raise ValueError("请使用网页导出的证据文件。")
        card = select(json.loads(args.evidence.read_text(encoding="utf-8")), args.item)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    print(json.dumps(generate(card), ensure_ascii=False))


if __name__ == "__main__":
    main()
