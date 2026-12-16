"""New balanced intent-only inputs and a separate Q09 host replay."""
import argparse
import json
from collections import Counter
from pathlib import Path

from contracts import HERE, PROFILES, REQUESTS, digest, goal_key, parse, TASKS
from oracle import check
from runner import recommend, menu_for

# Freeze both the wording and targets before any generation.
CASES = {
    "personalized": [
        "Pick a pair of data lessons with diagrams and practical work. Level 2 or easier, up to 25 minutes each.",
        "Two data classes please. I learn visually and by doing. Limit each to level 2 and 25 minutes."],
    "cold": [
        "I have no likes on file. Give me the two most popular data lessons up to level 2, 25 minutes apiece at most.",
        "No preferences here, just rank data by popularity. Two lessons, level 2 or below, each within 25 minutes."],
    "nature": [
        "Find a couple of hands-on nature lessons, level 2 or lower and at most 18 minutes each.",
        "I'd like to do practical work in nature. Two classes please, capped at level 2 and 18 minutes per class."],
    "music": [
        "Suggest two music lessons with visuals and practice. Up to 25 minutes each, level 2 at most.",
        "Music please, with pictures and hands-on exercises. Two lessons under or equal to 25 minutes and level 2."]}


def current_ids(observations):
    catalog, = [r["output"] for r in observations if r["tool"] == "catalog"]
    if catalog["at"] != 40:
        raise ValueError("wrong catalog time")
    return {item["id"] for item in catalog["items"]
            if max(item["publishedAt"], item["knownAt"]) <= catalog["at"]}


def replay_q09(row):
    first = recommend(row)
    first["items"][0]["id"] = "LC-H"
    invalid = [r["id"] for r in first["items"] if r["id"] not in current_ids(row["observations"])]
    # A deployment-style check triggers one rebuild, before looking at either grade.
    menu = menu_for(row)
    assert menu == [{"action": "finish"}] and row["responses"][-1]["menu_size"] == 1
    final = recommend(row) if invalid else first
    assert final == row["result"]
    attempts = []
    for result in (first, final):
        attempts.append({"ids": [i["id"] for i in result["items"]],
                         "grade": check("Q09", result, row["observations"], row["ledger"])})
    return {"rejected": invalid, "menu": menu, "attempts": attempts}


def summarize(pairs):
    counts = Counter(pairs)
    matrix = {label: [counts[label, p] for p in PROFILES] for label in PROFILES}
    hits = [counts[label, label] for label in PROFILES]
    return dict(columns=list(PROFILES), matrix=matrix, correct=sum(hits), total=len(pairs),
                majority_baseline=sum(matrix["personalized"]),
                macro=sum(n / sum(row) for n, row in zip(hits, matrix.values())) / len(PROFILES))


def run(out):
    from model_controller import ModelController
    original = json.loads((HERE / "evidence/report.json").read_text())
    out.mkdir(parents=True, exist_ok=False)
    assert set(CASES) == set(PROFILES)
    texts = [text for group in CASES.values() for text in group]
    assert len(set(texts)) == 8 and not set(texts).intersection(REQUESTS.values())
    (out / "cases.json").write_text(json.dumps(CASES, indent=2))
    comparisons = []
    for rep in original["repetitions"]:
        pairs = [(goal_key(TASKS[r["task_id"]]), parse(r["responses"][0]["raw"])["goal"])
                 for r in rep["rows"]]
        comparisons.append(summarize(pairs))
    model = ModelController()
    menu = [{"goal": key} for key in PROFILES]
    rows = []
    for label, group in CASES.items():
        for text in group:
            record = model.choose({"stage": "intent", "request": text}, menu)
            rows.append(dict(request=text, expected=label, predicted=parse(record["raw"])["goal"],
                             prompt_hash=record["context_sha256"], raw=record["raw"]))
    q09, = [r for r in original["repetitions"][0]["rows"] if r["task_id"] == "Q09"]
    report = dict(cases_sha256=digest(CASES), revision=model.manifest["revision"], rows=rows,
                  new=summarize([(r["expected"], r["predicted"]) for r in rows]),
                  original=comparisons, host_replay=replay_q09(q09))
    (out / "report.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    run(parser.parse_args().out)
