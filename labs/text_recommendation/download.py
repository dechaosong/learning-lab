"""Download only the fixed public, non-executable MiniLM snapshot used in F.09."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import urllib.request

MODEL = "sentence-transformers/all-MiniLM-L6-v2"
REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
ROOT = Path(__file__).resolve().parents[2]
DESTINATION = ROOT / ".cache/pretrained-models/all-minilm-l6-v2" / REVISION
FILES = ("config.json", "tokenizer.json", "tokenizer_config.json", "special_tokens_map.json",
         "vocab.txt", "model.safetensors", "README.md", "1_Pooling/config.json", "modules.json", "sentence_bert_config.json")
LIMIT = 100_000_000


def sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main() -> None:
    # urllib sends no Hugging Face token and does not read the user's Hub cache.
    with urllib.request.urlopen(
        f"https://huggingface.co/api/models/{MODEL}/revision/{REVISION}?blobs=true",
        timeout=60,
    ) as response:
        metadata = json.load(response)
    if metadata["sha"] != REVISION or metadata["cardData"]["license"] != "apache-2.0":
        raise ValueError("Unexpected model identity or license")
    available = {item["rfilename"]: item for item in metadata["siblings"]}
    if sum(available[name]["size"] for name in FILES) > LIMIT:
        raise ValueError("Fixed download exceeds the resource budget")
    DESTINATION.mkdir(parents=True, exist_ok=True)
    manifest = {"model": MODEL, "revision": REVISION, "license": "apache-2.0", "files": {}}
    for name in FILES:
        item = available[name]
        target = DESTINATION / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            temporary = target.with_name(target.name + ".partial")
            size = temporary.stat().st_size if temporary.exists() else 0
            if size > item["size"]:
                raise ValueError("Interrupted file is larger than the fixed object")
            # Bounded ranges survive short-lived download connections. Only
            # this fixed object's partial file is resumed; final hash is mandatory.
            while size < item["size"]:
                end = min(size + 16 * 1024 * 1024, item["size"]) - 1
                request = urllib.request.Request(
                    f"https://huggingface.co/{MODEL}/resolve/{REVISION}/{name}",
                    headers={"Range": f"bytes={size}-{end}"},
                )
                with urllib.request.urlopen(request, timeout=90) as response:
                    expected = f"bytes {size}-{end}/{item['size']}"
                    complete_small_file = (size == 0 and end + 1 == item["size"] and response.status == 200
                                           and int(response.headers.get("Content-Length", -1)) == item["size"])
                    if not complete_small_file and (response.status != 206 or response.headers.get("Content-Range") != expected):
                        raise ValueError("Server did not honor the exact requested byte range")
                    with temporary.open("ab") as output:
                        while chunk := response.read(min(1024 * 1024, end + 1 - size)):
                            size += len(chunk)
                            output.write(chunk)
                if size != end + 1:
                    raise ValueError("Incomplete range; rerun to resume the verified fixed object")
                if name == "model.safetensors":
                    print(f"Downloaded model bytes: {size}/{item['size']}", flush=True)
            temporary.rename(target)
        if target.stat().st_size != item["size"]:
            raise ValueError(f"Wrong file size: {name}")
        digest = sha256(target)
        if item.get("lfs") and digest != item["lfs"]["sha256"]:
            raise ValueError(f"Wrong LFS content hash: {name}")
        # Small files are Git blobs: verify their canonical Git object identity.
        if not item.get("lfs"):
            data = target.read_bytes()
            git_hash = hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
            if git_hash != item["blobId"]:
                raise ValueError(f"Wrong Git blob identity: {name}")
        manifest["files"][name] = {"bytes": target.stat().st_size, "sha256": digest}
        print(f"Verified {name}: {target.stat().st_size} bytes", flush=True)
    evidence = Path(__file__).parent / "evidence"
    evidence.mkdir(exist_ok=True)
    (evidence / "model-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print("Public snapshot verified; subsequent model execution is local-only.")


if __name__ == "__main__":
    main()
