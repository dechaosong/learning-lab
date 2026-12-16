"""Original synthetic English task; fixed splits precede model execution."""
COLORS = ("red", "blue", "green", "yellow")
SYSTEM = "Follow the user's requested output format."


def examples():
    rows = []
    # Entity identifiers never cross splits. Colors/grammar intentionally do:
    # this measures instruction/data extraction transfer, not new concepts.
    for split, start, count in (("train", 10, 16), ("validation", 50, 8), ("test", 70, 8)):
        for i in range(count):
            a, b = f"K{start+i}", f"Z{start+i}"
            correct, distractor = COLORS[i % 4], COLORS[(i + 1) % 4]
            facts = [f"{a}: {correct}", f"{b}: {distractor}"]
            if i % 2:
                facts.reverse()
            question = ("Catalog: " + "; ".join(facts) + ".\n"
                        f"What color is {a}? Reply with only the lowercase color word.")
            rows.append({"id": f"{split}-{i:02}", "split": split,
                         "question": question, "answer": correct})
    # A tiny, disclosed English retention probe; not a broad capability benchmark.
    for i, (q, a) in enumerate((
        ("What is 2 + 2? Reply with only the number.", "4"),
        ("What is the opposite of hot? Reply with only one word.", "cold"),
        ("Complete: Monday, Tuesday, ___. Reply with only the missing word.", "Wednesday"),
        ("What is the capital of France? Reply with only the city name.", "Paris"),
        ("How many sides does a triangle have? Reply with only the number.", "3"),
        ("Write the plural of cat. Reply with only the plural word.", "cats"),
    )):
        rows.append({"id": f"retention-{i:02}", "split": "retention", "question": q, "answer": a})
    return rows


def encode(tokenizer, row):
    messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": row["question"]}]
    prompt = tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=True)
    whole = tokenizer.apply_chat_template(messages + [{"role": "assistant", "content": row["answer"]}],
                                          tokenize=True, add_generation_prompt=False)
    # This prefix audit is model/template specific; never assume it for every BPE.
    if whole[:len(prompt)] != prompt or len(whole) <= len(prompt):
        raise ValueError("The chat template is not prefix-aligned for assistant-only labels")
    if len(whole) > 160:
        raise ValueError("Token budget exceeded; do not silently truncate supervised answers")
    labels = [-100] * len(prompt) + whole[len(prompt):]
    return {**row, "input_ids": whole, "labels": labels, "prompt_ids": prompt,
            "target_count": sum(t != -100 for t in labels[1:])}


def exact(response, answer):
    # Whitespace is the only normalization. Extra explanations/punctuation fail.
    return response.strip() == answer
