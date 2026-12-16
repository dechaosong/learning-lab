"""Check local HTML references, unique IDs and declared asset hashes.

This does not prove teaching quality or numerical correctness. No network calls.
"""
from collections import Counter
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit, parse_qs

ROOT = Path(__file__).resolve().parents[1]


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids = []
        self.refs = []
        self.feed(path.read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        for key in ("src", "href"):
            if attrs.get(key):
                self.refs.append(attrs[key])


def check():
    pages = {p: Page(p) for p in ROOT.glob("*.html")}
    errors = []
    references = hashes = anchors = 0
    # These anchors are materialized by the local catalog script at runtime.
    dynamic_index_ids = {"module-" + name for name in (
        "ml", "dl", "rec", "llm", "training", "inference", "architecture",
        "llmrec", "agent", "mathematics", "projects")}
    for path, page in sorted(pages.items()):
        for ident, count in Counter(page.ids).items():
            if count > 1:
                errors.append(f"{path.name}: duplicate id {ident}")
        for ref in page.refs:
            url = urlsplit(ref)
            if url.scheme or url.netloc:
                continue
            target = (path.parent / unquote(url.path)).resolve() if url.path else path
            references += 1
            if not target.exists():
                errors.append(f"{path.name}: missing local reference {ref}")
                continue
            version = parse_qs(url.query).get("v", [""])[0]
            if version and re.fullmatch(r"[a-f0-9]{12}", version):
                hashes += 1
                if sha256(target.read_bytes()).hexdigest()[:12] != version:
                    errors.append(f"{path.name}: stale content hash {ref}")
            if url.fragment and target in pages:
                anchors += 1
                valid = set(pages[target].ids)
                if target.name == "index.html":
                    valid |= dynamic_index_ids
                if unquote(url.fragment) not in valid:
                    errors.append(f"{path.name}: missing anchor {ref}")
    return {"schema": "course-source-check-v1", "pages": len(pages),
            "localReferences": references, "contentHashes": hashes,
            "localAnchors": anchors, "errors": errors}


if __name__ == "__main__":
    result = check()
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(bool(result["errors"]))
