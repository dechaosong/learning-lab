"""Optional CPU exercise. Use only the pre-existing P.03 cache and model contract."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "capstone_assistant"))
from contracts import PROFILES, REQUESTS, parse
from model_controller import ModelController


def main():
    request = parse(sys.stdin.read())
    model = ModelController()
    intent = model.choose(
        {"stage": "intent", "request": REQUESTS["personalized"]},
        [{"goal": name} for name in PROFILES],
    )
    profile = parse(intent["raw"])["goal"]
    goal = parse(request["messages"][1]["content"])
    if goal != dict(PROFILES[profile], total=None):
        raise ValueError("Q01 意图与冻结目标不符，停止执行")
    choice = model.choose(
        {"stage": "tool", "goal": PROFILES[profile], "accepted_tools": [],
         "last_errors": [], "remaining_calls": 4},
        [{"action": name} for name in request["menu"]],
    )
    print(json.dumps({"profile": profile, "raw": choice["raw"]}))


if __name__ == "__main__":
    main()
