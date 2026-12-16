"""Fetch only four public immutable CPython files, with explicit local outputs."""
import argparse
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

REVISION = '0fb18b02c8ad56299d6a2910be0bab8ad601ef24'  # v3.12.0 commit, not tag object
FILES = ['LICENSE', 'Doc/tutorial/introduction.rst',
         'Doc/tutorial/controlflow.rst', 'Doc/tutorial/datastructures.rst']

def main():
    p = argparse.ArgumentParser(); p.add_argument('--out', required=True)
    out = Path(p.parse_args().out); out.mkdir(parents=True, exist_ok=True)
    rows = []
    for name in FILES:
        url = f'https://raw.githubusercontent.com/python/cpython/{REVISION}/{name}'
        with urlopen(url, timeout=30) as response:
            data = response.read(1_000_001)
        if len(data) > 1_000_000: raise ValueError('Unexpected source size')
        file = name.rsplit('/', 1)[-1]
        (out / file).write_bytes(data)
        rows.append({'file': file, 'repository_path': name, 'url': url,
                     'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
    (out / 'manifest.json').write_text(json.dumps({'repository': 'python/cpython',
        'revision': REVISION, 'release': '3.12.0', 'license_file': 'LICENSE',
        'license': 'Python Software Foundation License Version 2 and included historical notices',
        'retrieved_utc_date': '2026-10-29', 'files': rows}, indent=2) + '\n')

if __name__ == '__main__': main()
