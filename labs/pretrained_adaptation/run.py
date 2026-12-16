"""Execute the declared CPU experiment, preserving every trial and failure."""
from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time

from .download import ROOT


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    out = args.output.resolve()
    if not out.is_relative_to(ROOT / "lab-runs") or out.exists():
        raise ValueError("Use a new output directory in lab-runs/")
    out.mkdir(parents=True)
    source = Path(__file__).parent
    protocol = json.loads((source / "protocol.json").read_text())
    report = {"protocol": protocol, "protocol_sha256": digest(source / "protocol.json"),
              "source_sha256": {str(p.relative_to(ROOT)): digest(p) for p in sorted(source.glob('*.py'))},
              "processes": [], "trials": [], "selected": {}, "evaluations": {}}

    def save():
        (out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")

    def call(name, action, extra=()):
        command = [sys.executable, "-m", "labs.pretrained_adaptation.engine", action,
                   "--output", str(out / name), *map(str, extra)]
        started = time.perf_counter()
        with (out / (name + ".log")).open('w') as log:
            try:
                process = subprocess.run(command, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT,
                                         timeout=protocol["limits"]["per_process_timeout_seconds"])
                status = process.returncode
            except subprocess.TimeoutExpired:
                status = "timeout"
        row = {"name": name, "exit_code": status, "seconds": time.perf_counter() - started,
               "log_sha256": digest(out / (name + ".log"))}
        report["processes"].append(row)
        save()
        print(json.dumps(row), flush=True)
        if status != 0:
            raise RuntimeError(f"Experiment stopped at {name}; failure and log preserved")

    save()
    call("audit", "audit")
    call("baseline", "baseline")
    report["evaluations"]["frozen"] = json.loads((out / "baseline/evaluation.json").read_text())
    for mode in ("full", "lora"):
        candidates = []
        for i, lr in enumerate(protocol[mode + "_learning_rates"]):
            name = f"{mode}-{i}"
            call(name, "train", ("--mode", mode, "--lr", lr, "--steps", protocol['steps_per_trial']))
            trial = json.loads((out / name / "train-report.json").read_text())
            trial["directory"] = name
            report["trials"].append(trial)
            candidates.append(trial)
            save()
        selected = min(candidates, key=lambda t: (t['validation']['nll_per_target_token'], t['lr']))
        report["selected"][mode] = {"directory": selected["directory"], "lr": selected["lr"],
                                    "criterion": selected['validation']['nll_per_target_token']}
        save()
    # Select BOTH methods before viewing either final test/retention result.
    for mode, selection in report["selected"].items():
        name = mode + "-evaluation"
        call(name, "evaluate", ("--source", out / selection["directory"]))
        report["evaluations"][mode] = json.loads((out / name / "evaluation.json").read_text())
        save()
    report["complete"] = True
    save()


if __name__ == "__main__":
    main()
