"""Fetch MovieLens100K for local educational research; never export source rows."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen
import zipfile
from .download import ROOT

URL = 'https://files.grouplens.org/datasets/movielens/ml-100k.zip'
DIRECTORY = ROOT / '.cache/datasets/movielens100k'
MEMBERS = ['u.data', 'u.item', 'u.genre', 'README']  # No demographic file.

def digest(path):
    with path.open('rb') as f: return hashlib.file_digest(f, 'sha256').hexdigest()

def main():
    DIRECTORY.mkdir(parents=True, exist_ok=True)
    archive = DIRECTORY/'ml-100k.zip'
    if not archive.exists():
        temporary = DIRECTORY/'ml-100k.zip.partial'
        with urlopen(URL, timeout=60) as response, temporary.open('wb') as output:
            size = 0
            while data := response.read(1024*1024):
                size += len(data)
                if size > 8_000_000: raise ValueError('Dataset download budget exceeded')
                output.write(data)
        temporary.rename(archive)
    evidence = Path(__file__).parent/'evidence'; evidence.mkdir(exist_ok=True)
    manifest_path = evidence/'dataset-manifest.json'
    if manifest_path.exists() and digest(archive) != json.loads(manifest_path.read_text())['archive_sha256']:
        raise ValueError('Dataset changed from the pinned published archive')
    files = {}
    with zipfile.ZipFile(archive) as bundle:
        for name in MEMBERS:
            info = bundle.getinfo('ml-100k/'+name)
            if info.file_size > 3_000_000: raise ValueError('Unexpected member size')
            target = DIRECTORY/name
            target.write_bytes(bundle.read(info))
            files[name] = {'bytes': target.stat().st_size, 'sha256': digest(target)}
    manifest = {'dataset': 'MovieLens 100K', 'url': URL, 'archive_sha256': digest(archive), 'files': files,
        'license_url': 'https://files.grouplens.org/datasets/movielens/ml-100k-README.txt',
        'terms': 'Research use with acknowledgement; no source-data redistribution or commercial use without separate permission. Read cached README before reuse.',
        'citation': 'Harper and Konstan (2015), The MovieLens Datasets: History and Context, DOI 10.1145/2827872',
        'local_only': 'Raw ratings/item metadata stay in ignored .cache; no demographics extracted; committed report contains aggregate derived measures, not source rating rows.'}
    manifest_path.write_text(json.dumps(manifest, indent=2)+'\n')
    print(json.dumps({'verified': list(files), 'archive_sha256': manifest['archive_sha256'], 'terms': manifest['terms']}, indent=2))

if __name__ == '__main__': main()
